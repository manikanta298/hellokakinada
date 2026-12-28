import { z } from 'zod'
import type { Prisma } from '../generated/client.ts'
import { db, json } from '../lib/db.ts'
import { bad, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { notify } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
import { setting } from '../lib/settings.ts'
import { addDays, istDay } from '../lib/util.ts'
import { blockedBetween, blockedBy } from './safety.ts'
import { AREAS, publicWhere, SearchQuery, searchWhere } from './listings.ts'

// ───────────── Dashboards by role ─────────────
type Area = keyof typeof AREAS
/* Which working areas someone sees first. Anyone may use all of them; having a listing of a kind is enough to show its area. */
const ROLE: Record<Area, string[]> = { business: ['business-owner', 'self-employed-professional', 'service-provider'], jobs: ['employer-job-poster'], property: ['property-owner', 'real-estate-agent-mediator'] }
const roleKeys = async (userId: string) => { const u = await db.user.findUniqueOrThrow({ where: { id: userId }, include: { primaryProfileType: true, extraProfiles: { include: { profileType: true } } } }); return [u.primaryProfileType?.key, ...u.extraProfiles.map((e) => e.profileType.key)].filter(Boolean) as string[] }
const Days = z.object({ days: z.coerce.number().int().min(7).max(90).default(30) })
const dayList = (days: number) => { const t = istDay(); return Array.from({ length: days }, (_, i) => addDays(t, i - days + 1)) }

/* Every figure is counted from our own records. Views exist only from the day counting began, which the answer states. */
async function figures(where: Prisma.ListingWhereInput, days: number) {
  const list = dayList(days), since = list[0], sinceTime = new Date(since.getTime() - 330 * 60_000), leadWhere = { listing: where, createdAt: { gte: sinceTime } }
  const [views, visitors, leads, newLeads, dates, first] = await Promise.all([
    db.listingDaily.groupBy({ by: ['day'], where: { listing: where, day: { gte: since } }, _sum: { views: true } }), db.listingVisitor.count({ where: { listing: where, lastSeenAt: { gte: sinceTime } } }),
    db.lead.groupBy({ by: ['type'], where: leadWhere, _count: true }), db.lead.count({ where: { listing: where, status: 'NEW', type: { in: ['ENQUIRY', 'POPUP', 'JOB_APPLICATION'] } } }), db.lead.findMany({ where: leadWhere, select: { createdAt: true }, take: 20_000 }), db.listingDaily.findFirst({ where: { listing: where }, orderBy: { day: 'asc' }, select: { day: true } })])
  const v = new Map(views.map((x) => [+x.day, x._sum.views ?? 0])), l = new Map<number, number>(); for (const d of dates) { const k = +istDay(d.createdAt); l.set(k, (l.get(k) ?? 0) + 1) }
  return { days, views: views.reduce((a, x) => a + (x._sum.views ?? 0), 0), visitors, leads: leads.reduce((a, x) => a + x._count, 0), leadsByType: Object.fromEntries(leads.map((x) => [x.type, x._count])), waitingLeads: newLeads, viewsSince: first?.day ?? null, daily: list.map((d) => ({ day: d.toISOString().slice(0, 10), views: v.get(+d) ?? 0, leads: l.get(+d) ?? 0 })) }
}
route('get', '/me/dashboard', { tag: 'dashboard', summary: 'My areas of work: business, jobs and property', access: 'user', async handler({ user }) {
  const [keys, counts, ads, unread, credits, soon] = await Promise.all([roleKeys(user.id), db.listing.groupBy({ by: ['module', 'status'], where: { ownerId: user.id }, _count: true }), db.advertisement.groupBy({ by: ['status'], where: { userId: user.id, paidAt: { not: null } }, _count: true, _sum: { impressions: true, clicks: true } }), db.message.count({ where: { recipientId: user.id, readAt: null } }), db.planCredit.aggregate({ where: { userId: user.id }, _sum: { remaining: true } }),
    db.listing.findMany({ where: { ownerId: user.id, status: 'PUBLISHED', expiresAt: { lte: addDays(new Date(), 14) } }, orderBy: { expiresAt: 'asc' }, take: 5, select: { id: true, title: true, slug: true, expiresAt: true, module: true } })])
  const waiting = await db.lead.groupBy({ by: ['listingId'], where: { ownerId: user.id, status: 'NEW', type: { in: ['ENQUIRY', 'POPUP', 'JOB_APPLICATION'] } }, _count: true }), mods = new Map((await db.listing.findMany({ where: { id: { in: waiting.map((w) => w.listingId) } }, select: { id: true, module: true } })).map((x) => [x.id, x.module]))
  const areas = (Object.keys(AREAS) as Area[]).map((a) => { const c = counts.filter((x) => (AREAS[a] as readonly string[]).includes(x.module)); return { area: a, isMyRole: ROLE[a].some((k) => keys.includes(k)), total: c.reduce((n, x) => n + x._count, 0), byStatus: c.reduce<Record<string, number>>((o, x) => ({ ...o, [x.status]: (o[x.status] ?? 0) + x._count }), {}), waitingLeads: waiting.filter((w) => (AREAS[a] as readonly string[]).includes(mods.get(w.listingId) ?? '')).reduce((n, w) => n + w._count, 0) } }).map((a) => ({ ...a, show: a.isMyRole || a.total > 0 }))
  return { roles: keys, areas, expiringSoon: soon, unreadMessages: unread, unusedPlaces: credits._sum.remaining ?? 0, ads: { running: ads.find((x) => x.status === 'APPROVED')?._count ?? 0, impressions: ads.reduce((n, x) => n + (x._sum.impressions ?? 0), 0), clicks: ads.reduce((n, x) => n + (x._sum.clicks ?? 0), 0) } }
} })
route('get', '/me/dashboard/:area', { tag: 'dashboard', summary: 'Views, visitors and enquiries for one area', access: 'user', query: Days, async handler({ params, query, user }) { const m = AREAS[params.area as Area]; if (!m) throw notFound('Area'); return figures({ ownerId: user.id, module: { in: [...m] } }, query.days) } })
route('get', '/me/listings/:id/performance', { tag: 'dashboard', summary: 'Views, visitors and enquiries for one listing', access: 'user', query: Days, async handler({ params, query, user }) { const l = await db.listing.findFirst({ where: { id: params.id, ownerId: user.id }, select: { id: true, title: true, slug: true } }); if (!l) throw notFound('Listing'); return { listing: l, ...(await figures({ id: l.id }, query.days)) } } })

// ───────────── Reviews of my listings ─────────────
route('get', '/me/reviews', { tag: 'dashboard', summary: 'Published reviews of my listings', access: 'user', query: Page, async handler({ query, user }) { const where = { status: 'APPROVED' as const, listing: { ownerId: user.id } }; const [i, t] = await Promise.all([db.review.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(query), include: { user: { select: { name: true } }, listing: { select: { title: true, slug: true } } } }), db.review.count({ where })]); return paged(i.map((r) => ({ id: r.id, rating: r.rating, body: r.body, reply: r.reply, name: r.user.name, listing: r.listing, createdAt: r.createdAt })), t, query) } })
route('put', '/me/reviews/:id/reply', { tag: 'dashboard', summary: 'Answer a review in public', access: 'user', body: z.object({ reply: z.string().trim().max(2000) }), async handler({ params, body, user }) { if (!(await db.review.updateMany({ where: { id: params.id, status: 'APPROVED', listing: { ownerId: user.id } }, data: { reply: body.reply || null, repliedAt: body.reply ? new Date() : null } })).count) throw notFound('Review') } })

// ───────────── Private messages ─────────────
/* A conversation always starts from a published listing, so members cannot be messaged out of the blue. */
const between = (a: string, b: string): Prisma.MessageWhereInput => ({ OR: [{ senderId: a, recipientId: b }, { senderId: b, recipientId: a }] })
route('get', '/me/messages', { tag: 'messages', summary: 'My conversations, newest first', access: 'user', async handler({ user }) {
  const out = await blockedBy(user.id), rows = await db.message.findMany({ where: { OR: [{ senderId: user.id, recipientId: { notIn: out } }, { recipientId: user.id, senderId: { notIn: out } }] }, orderBy: { createdAt: 'desc' }, take: 2000, include: { listing: { select: { title: true, slug: true } } } }), t = new Map<string, any>()
  for (const m of rows) { const who = m.senderId === user.id ? m.recipientId : m.senderId, x = t.get(who) ?? { userId: who, last: { body: m.body.slice(0, 140), at: m.createdAt, mine: m.senderId === user.id }, listing: null, unread: 0 }; x.listing ??= m.listing; if (m.recipientId === user.id && !m.readAt) x.unread++; t.set(who, x) }
  const names = new Map((await db.user.findMany({ where: { id: { in: [...t.keys()] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])); return [...t.values()].map((x) => ({ ...x, name: names.get(x.userId) ?? 'Member' }))
} })
route('get', '/me/messages/:userId', { tag: 'messages', summary: 'One conversation; opening it marks it as read', access: 'user', query: Page, async handler({ params, query, user }) {
  const where = between(user.id, params.userId), [i, t, who] = await Promise.all([db.message.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(query), include: { listing: { select: { id: true, title: true, slug: true } } } }), db.message.count({ where }), db.user.findUnique({ where: { id: params.userId }, select: { name: true } })]); if (!t) throw notFound('Conversation')
  await db.message.updateMany({ where: { senderId: params.userId, recipientId: user.id, readAt: null }, data: { readAt: new Date() } })
  return { ...paged(i.map((m) => ({ id: m.id, body: m.body, mine: m.senderId === user.id, readAt: m.readAt, createdAt: m.createdAt, listing: m.listing })), t, query), name: who?.name ?? 'Member', blocked: (await blockedBy(user.id)).includes(params.userId) }
} })
route('post', '/me/messages', { tag: 'messages', summary: 'Write to a listing owner, or answer someone who wrote', access: 'user', status: 201, body: z.object({ listingId: z.string().optional(), userId: z.string().optional(), body: z.string().trim().min(1, 'Write a message.').max(4000) }), async handler({ body, user }) {
  await hit(`msg:${user.id}`, 60, 3600, 'You are sending messages very quickly. Please wait a little.'); let to = body.userId, listingId: string | null = null
  if (body.listingId && !to) { const l = await db.listing.findFirst({ where: { id: body.listingId, ...publicWhere() }, select: { id: true, ownerId: true } }); if (!l) throw notFound('Listing'); to = l.ownerId; listingId = l.id } else if (!to || !(await db.message.findFirst({ where: between(user.id, to) }))) throw notFound('Conversation')
  if (to === user.id) throw bad('SELF', 'This is your own listing.'); if (!(await db.user.findFirst({ where: { id: to, status: 'ACTIVE' } }))) throw bad('GONE', 'This member can no longer be messaged.')
  /* The same answer whoever did the blocking, except to the one who did it. */
  if ((await blockedBy(user.id)).includes(to)) throw bad('BLOCKED', 'You have blocked this member. Unblock them to write.'); if (await blockedBetween(user.id, to)) throw bad('GONE', 'This member can no longer be messaged.')
  const m = await db.message.create({ data: { senderId: user.id, recipientId: to, listingId, body: body.body } })
  /* One notice per ten minutes of a conversation, not one per line. */
  await notify({ userId: to, type: 'MESSAGE', title: `Message from ${user.name}`, body: body.body.slice(0, 140), link: `/dashboard/messages/?with=${user.id}`, dedupeKey: `msg:${user.id}:${to}:${Math.floor(Date.now() / 600_000)}` })
  return { id: m.id, userId: to }
} })

// ───────────── Saved searches and job alerts ─────────────
const Params = SearchQuery.omit({ page: true, limit: true, sort: true })
route('get', '/me/searches', { tag: 'alerts', summary: 'My saved searches', access: 'user', async handler({ user }) { return (await db.savedSearch.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } })).map((s) => ({ id: s.id, name: s.name, alert: s.alert, params: json(s.params, {}), createdAt: s.createdAt })) } })
route('post', '/me/searches', { tag: 'alerts', summary: 'Save a search and be told about new matches', access: 'user', status: 201, body: z.object({ name: z.string().trim().min(2).max(100), params: Params, alert: z.boolean().default(true) }), async handler({ body, user }) { if (!Object.values(body.params).some(Boolean)) throw bad('EMPTY', 'Choose at least a word, category or place.'); if ((await db.savedSearch.count({ where: { userId: user.id } })) >= 20) throw bad('LIMIT', 'You can keep 20 saved searches.'); const s = await db.savedSearch.create({ data: { userId: user.id, ...body } as any }); return { id: s.id } } })
route('patch', '/me/searches/:id', { tag: 'alerts', summary: 'Turn its alerts on or off', access: 'user', body: z.object({ alert: z.boolean() }), async handler({ params, body, user }) { if (!(await db.savedSearch.updateMany({ where: { id: params.id, userId: user.id }, data: { alert: body.alert, checkedAt: new Date() } })).count) throw notFound('Saved search') } })
route('delete', '/me/searches/:id', { tag: 'alerts', summary: 'Remove a saved search', access: 'user', async handler({ params, user }) { await db.savedSearch.deleteMany({ where: { id: params.id, userId: user.id } }) } })
export async function runAlerts(now = new Date()) {
  const { alertEveryHours } = await setting('listing')
  for (const s of await db.savedSearch.findMany({ where: { alert: true, checkedAt: { lte: new Date(now.getTime() - alertEveryHours * 3600_000) }, user: { status: 'ACTIVE' } }, orderBy: { checkedAt: 'asc' }, take: 200 })) {
    const p = SearchQuery.safeParse(json(s.params, {}))
    if (p.success) { const where: Prisma.ListingWhereInput = { AND: [await searchWhere(p.data), { publishedAt: { gt: s.checkedAt, lte: now }, ownerId: { not: s.userId } }] }, [n, top] = await Promise.all([db.listing.count({ where }), db.listing.findFirst({ where, orderBy: { publishedAt: 'desc' }, select: { title: true, slug: true } })])
      if (n && top) { const qs = new URLSearchParams(Object.entries(json<Record<string, any>>(s.params, {})).filter(([, v]) => v != null && v !== '').map(([k, v]) => [k, String(v)])); await notify({ userId: s.userId, type: 'JOB_ALERT', title: n === 1 ? `New for “${s.name}”` : `${n} new for “${s.name}”`, body: n === 1 ? top.title : `${top.title} and ${n - 1} more.`, link: n === 1 ? `/listing/${top.slug}/` : `/search/?${qs}`, dedupeKey: `alert:${s.id}:${s.checkedAt.getTime()}` }) } }
    await db.savedSearch.update({ where: { id: s.id }, data: { checkedAt: now } })
  }
}
