import { db, json } from '../lib/db.ts'
import { notify } from '../lib/notify.ts'
import { enqueue } from '../lib/queue.ts'
import { nearness, publicWhere } from './listings.ts'
/* Everyone hears about whatever is new: in the bell, and on the phone when they have the app. Every way something can go live (approval, staff, a bulk upload) ends in “publishedAt”, so that is what is looked at.
   Things that went live since the last look are told together: one by name, several as a number. Jobs are told apart from the rest, so that members can switch off the one and keep the other. */
type Mark = { at: string; to?: string; ids?: string[]; after?: string }
type Item = { id: string; locationId?: string | null; title: string; link: string; ownerId: string | null; staff: boolean; what: string; line: string }
type Feed = { key: string; type: 'NEW_JOB' | 'NEW_POST'; find: (w: { from: Date; to: Date } | { ids: string[] }) => Promise<Item[]>; many: (n: number) => string }
const WHAT: Record<string, string> = { JOB: 'New job', EVENT: 'New event', PROPERTY_RENT: 'New for rent', PROPERTY_SALE: 'New for sale', SERVICE: 'New service', BUSINESS: 'New business', CANDIDATE: 'New job seeker', CLASSIFIED: 'New listing' }
const when = (w: { from: Date; to: Date } | { ids: string[] }) => ('ids' in w ? { id: { in: w.ids } } : { publishedAt: { gt: w.from, lte: w.to } })
const listings = async (w: Parameters<Feed['find']>[0], module: object): Promise<Item[]> => (await db.listing.findMany({ where: { AND: [publicWhere(), when(w), module] }, orderBy: { publishedAt: 'desc' }, take: 200, select: { id: true, title: true, slug: true, locationId: true, module: true, ownerId: true, owner: { select: { adminRoleId: true } }, job: { select: { company: true } }, location: { select: { name: true } } } })).map((l) => ({ id: l.id, locationId: l.locationId, title: l.title, link: `/listing/${l.slug}/`, ownerId: l.ownerId, staff: !!l.owner.adminRoleId, what: WHAT[l.module] ?? 'New listing', line: [l.job?.company, l.location?.name].filter(Boolean).map((x) => `${x}. `).join('') + (l.module === 'JOB' ? 'Tap to see it and apply.' : 'Tap to see it.') }))
const diaries = async (w: Parameters<Feed['find']>[0]): Promise<Item[]> => (await db.diaryPost.findMany({ where: { published: true, deletedAt: null, ...when(w) }, orderBy: { publishedAt: 'desc' }, take: 50, select: { id: true, title: true, slug: true } })).map((p) => ({ id: p.id, title: p.title, link: `/diaries/${p.slug}/`, ownerId: null, staff: true, what: 'Diaries', line: 'A new post. Tap to see it.' }))
const FEEDS: Feed[] = [
  { key: 'runtime:jobs-told', type: 'NEW_JOB', find: (w) => listings(w, { module: 'JOB' }), many: (n) => `${n} new jobs in Kakinada` },
  { key: 'runtime:posts-told', type: 'NEW_POST', find: async (w) => [...(await listings(w, { module: { not: 'JOB' } })), ...(await diaries(w))], many: (n) => `${n} new on Hello Kakinada` },
]
export async function announce(now = new Date()) { let n = 0; for (const f of FEEDS) n += await tell(f, now); return n }
async function tell({ key, type, find, many }: Feed, now: Date) {
  const row = await db.setting.findUnique({ where: { key } }), mark = (value: Mark) => db.setting.update({ where: { key }, data: { value } })
  /* The first run only marks the moment: what was there before is not news. */
  if (!row) { await db.setting.createMany({ data: [{ key, value: { at: now.toISOString() } }], skipDuplicates: true }); return 0 }
  let m = json<Mark>(row.value, { at: now.toISOString() })
  if (!m.to) {
    const items = await find({ from: new Date(m.at), to: now }); if (!items.length) return 0
    /* What was renewed or taken down and put back was told before. */
    const told = new Set((await db.notification.findMany({ where: { type, link: { in: items.map((i) => i.link) } }, distinct: ['link'], select: { link: true } })).map((x) => x.link))
    m = { at: m.at, to: now.toISOString(), ids: items.filter((i) => !told.has(i.link)).map((i) => i.id) }
    /* Only one runner gets this round, also when the API and a worker look at the same moment. */
    const old = JSON.stringify(json(row.value, {})), won = await db.$transaction(async (tx) => { const r = await tx.$queryRaw<{ v: unknown }[]>`SELECT value v FROM Setting WHERE \`key\` = ${key} FOR UPDATE`; if (JSON.stringify(json(r[0].v, {})) !== old) return false; await tx.setting.update({ where: { key }, data: { value: m } }); return true }); if (!won) return 0
  }
  const line = (mine: Item[]) => (mine.length === 1 ? { title: `${mine[0].what}: ${mine[0].title}`.slice(0, 120), body: mine[0].line, link: mine[0].link } : { title: many(mine.length), body: `${mine.slice(0, 3).map((x) => x.title).join(', ')}${mine.length > 3 ? ' and more' : ''}.`, link: type === 'NEW_JOB' ? '/search/?module=JOB' : mine.every((x) => x.link.startsWith('/diaries/')) ? '/diaries/' : '/search/' })
  /* Stopped half-way, the next run comes here with the same items and goes on from the last member. */
  const items = m.ids?.length ? await find({ ids: m.ids }) : [], far = new Map<string, Awaited<ReturnType<typeof nearness>>>(); let n = 0
  while (items.length) {
    /* Not to people copied from the old site who have never signed in here. */
    const u = await db.user.findMany({ where: { status: 'ACTIVE', OR: [{ mobileVerifiedAt: { not: null } }, { emailVerifiedAt: { not: null } }], notificationPrefs: { none: { type, push: false } }, ...(m.after && { id: { gt: m.after } }) }, orderBy: { id: 'asc' }, take: 500, select: { id: true, location: { select: { slug: true } } } }); if (!u.length) break
    for (const { id, location } of u) {
      /* An owner is told “Your listing is live” instead. Staff who post something themselves get no such line, so they hear it like everyone. */
      let mine = items.filter((i) => i.ownerId !== id || i.staff); if (!mine.length) continue
      /* Everyone hears of everything; what is in the person's own town comes first and says so. */
      const slug = location?.slug; if (slug && !far.has(slug)) far.set(slug, await nearness(slug)); const d = slug && far.get(slug), steps = (i: Item) => (d && i.locationId ? d(i.locationId) : 9), close = !!d && mine.some((i) => steps(i) === 0); if (d) mine = [...mine].sort((a, b) => steps(a) - steps(b)); const say = line(mine); if (close && mine.length === 1) say.title = say.title.replace(/^(New [^:]{3,20}):/, '$1 near you:')
      await notify({ userId: id, type, ...say, dedupeKey: `${type === 'NEW_JOB' ? 'newjobs' : 'newposts'}:${m.to}:${id}` }); n++
    }
    m = { ...m, after: u.at(-1)!.id }; await mark(m)
  }
  if (items.length) await enqueue('push.guests', line(items), { uniqueKey: `guests:${type}:${m.to}` })
  await mark({ at: m.to! }); return n
}
