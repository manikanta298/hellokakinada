import { z } from 'zod'
import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { bad, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { notifyStaff } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
/* Google Play asks every app where members write to each other for both: block a person, and report a person. */
const tag = 'safety', REASONS = ['Fraud or scam', 'Abuse or threats', 'Sexual content', 'Harm to a child', 'Spam', 'Pretending to be someone else', 'Other'] as const
/* A conversation knows the member's id; a public profile or listing knows only the slug. */
const member = async (who: string, me: string) => { const u = await db.user.findFirst({ where: { OR: [{ id: who }, { slug: who }], status: { not: 'DELETED' } }, select: { id: true, name: true } }); if (!u) throw notFound('Member'); if (u.id === me) throw bad('SELF', 'This is your own account.'); return u }
/* True when either of the two has blocked the other. */
export const blockedBetween = async (a: string, b: string) => !!(await db.userBlock.findFirst({ where: { OR: [{ blockerId: a, blockedId: b }, { blockerId: b, blockedId: a }] } }))
export const blockedBy = async (me: string) => (await db.userBlock.findMany({ where: { blockerId: me }, select: { blockedId: true } })).map((x) => x.blockedId)
route('get', '/me/blocks', { tag, summary: 'Members I have blocked', access: 'user', async handler({ user }) { return (await db.userBlock.findMany({ where: { blockerId: user.id }, orderBy: { createdAt: 'desc' }, include: { blocked: { select: { id: true, name: true, slug: true } } } })).map((b) => ({ userId: b.blocked.id, slug: b.blocked.slug, name: b.blocked.name, createdAt: b.createdAt })) } })
route('put', '/me/blocks/:who', { tag, summary: 'Block a member', access: 'user', async handler({ params, user }) { const u = await member(params.who, user.id); await hit(`block:${user.id}`, 60, 3600); await db.userBlock.upsert({ where: { blockerId_blockedId: { blockerId: user.id, blockedId: u.id } }, create: { blockerId: user.id, blockedId: u.id }, update: {} }) } })
route('delete', '/me/blocks/:who', { tag, summary: 'Let a member write to me again', access: 'user', async handler({ params, user }) { await db.userBlock.deleteMany({ where: { blockerId: user.id, blocked: { OR: [{ id: params.who }, { slug: params.who }] } } }) } })
route('post', '/members/:who/report', { tag, summary: 'Report a member to staff', access: 'user', status: 201, body: z.object({ reason: z.enum(REASONS), details: z.string().trim().max(1000).optional() }), async handler({ params, body, user }) {
  const u = await member(params.who, user.id); await hit(`ureport:${user.id}`, 10, 86400); const r = await db.userReport.create({ data: { userId: u.id, reporterId: user.id, reason: body.reason, details: body.details || null } })
  await notifyStaff('users.write', { title: 'A member was reported', body: `${u.name}: ${body.reason}. Check it under Reviews and reports.`, dedupeKey: `ureport:${r.id}` }); return { ok: true }
} })
route('get', '/admin/user-reports', { tag, summary: 'Reported members', access: 'users.read', query: Page.extend({ open: z.enum(['1', '0']).default('1') }), async handler({ query: q }) {
  const where = q.open === '1' ? { resolvedAt: null } : { resolvedAt: { not: null } }, who = { select: { id: true, name: true, mobile: true, status: true } }, [i, t] = await Promise.all([db.userReport.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: { user: who, reporter: who } }), db.userReport.count({ where })]); return paged(i, t, q)
} })
route('post', '/admin/user-reports/:id/resolve', { tag, summary: 'Close a report about a member', access: 'users.write', async handler({ req, params, user }) { if (!(await db.userReport.updateMany({ where: { id: params.id, resolvedAt: null }, data: { resolvedAt: new Date(), resolvedById: user.id } })).count) throw notFound('Report'); await audit(req, 'report.resolve', 'UserReport', params.id) } })
