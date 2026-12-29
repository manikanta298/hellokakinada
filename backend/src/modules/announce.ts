import { db, json } from '../lib/db.ts'
import { notify } from '../lib/notify.ts'
import { publicWhere } from './listings.ts'
/* Everyone hears about a new job: in the bell, and on the phone when they have the app. Every way a job can go live (approval, staff, a bulk upload) ends in “publishedAt”, so that is what is looked at.
   Jobs that went live since the last look are told together: one by name, several as a number. */
const KEY = 'runtime:jobs-told'
type Mark = { at: string; to?: string; ids?: string[]; after?: string }
export async function announceJobs(now = new Date()) {
  const row = await db.setting.findUnique({ where: { key: KEY } }), mark = (value: Mark) => db.setting.update({ where: { key: KEY }, data: { value } })
  /* The first run only marks the moment: jobs from before are not news. */
  if (!row) { await db.setting.createMany({ data: [{ key: KEY, value: { at: now.toISOString() } }], skipDuplicates: true }); return 0 }
  let m = json<Mark>(row.value, { at: now.toISOString() })
  if (!m.to) {
    const jobs = await db.listing.findMany({ where: { ...publicWhere(), module: 'JOB', publishedAt: { gt: new Date(m.at), lte: now } }, orderBy: { publishedAt: 'desc' }, take: 200, select: { id: true, slug: true } }); if (!jobs.length) return 0
    /* A job that was renewed or taken down and put back was told before. */
    const told = new Set((await db.notification.findMany({ where: { type: 'NEW_JOB', link: { in: jobs.map((j) => `/listing/${j.slug}/`) } }, distinct: ['link'], select: { link: true } })).map((x) => x.link))
    m = { at: m.at, to: now.toISOString(), ids: jobs.filter((j) => !told.has(`/listing/${j.slug}/`)).map((j) => j.id) }
    /* Only one runner gets this round, also when the API and a worker look at the same moment. */
    const old = JSON.stringify(json(row.value, {})), [{ v }] = await db.$transaction(async (tx) => { const r = await tx.$queryRaw<{ v: unknown }[]>`SELECT value v FROM Setting WHERE \`key\` = ${KEY} FOR UPDATE`; if (JSON.stringify(json(r[0].v, {})) === old) { await tx.setting.update({ where: { key: KEY }, data: { value: m } }); return [{ v: true }] } return [{ v: false }] }); if (!v) return 0
  }
  /* Stopped half-way, the next run comes here with the same jobs and goes on from the last member. */
  const jobs = await db.listing.findMany({ where: { ...publicWhere(), id: { in: m.ids ?? [] } }, orderBy: { publishedAt: 'desc' }, select: { id: true, title: true, slug: true, ownerId: true, job: { select: { company: true } } } }); let n = 0
  while (jobs.length) {
    /* Not to people copied from the old site who have never signed in here. */
    const u = await db.user.findMany({ where: { status: 'ACTIVE', OR: [{ mobileVerifiedAt: { not: null } }, { emailVerifiedAt: { not: null } }], notificationPrefs: { none: { type: 'NEW_JOB', push: false } }, ...(m.after && { id: { gt: m.after } }) }, orderBy: { id: 'asc' }, take: 500, select: { id: true } }); if (!u.length) break
    for (const { id } of u) {
      const mine = jobs.filter((j) => j.ownerId !== id), j = mine[0]; if (!j) continue
      await notify({ userId: id, type: 'NEW_JOB', ...(mine.length === 1 ? { title: `New job: ${j.title}`.slice(0, 120), body: `${j.job?.company ? `${j.job.company}. ` : ''}Tap to see it and apply.`, link: `/listing/${j.slug}/` } : { title: `${mine.length} new jobs in Kakinada`, body: `${mine.slice(0, 3).map((x) => x.title).join(', ')}${mine.length > 3 ? ' and more' : ''}.`, link: '/search/?module=JOB' }), dedupeKey: `newjobs:${m.to}:${id}` }); n++
    }
    m = { ...m, after: u.at(-1)!.id }; await mark(m)
  }
  await mark({ at: m.to! }); return n
}
