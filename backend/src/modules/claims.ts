import { z } from 'zod'
import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { ApiError, conflict, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { notify, notifyStaff } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
import { parsePhone } from '../lib/util.ts'
import { claimable, publicWhere } from './listings.ts'
/* A shop that our staff added can be asked for by its real owner. Staff always decide: a matching number is only a hint, because until SMS codes work a member's number has not been proven by a code sent to it. */
const tag = 'claims'
route('get', '/me/claims/:listingId', { tag, summary: 'Have I asked for this listing?', access: 'user', async handler({ params, user }) { const c = await db.listingClaim.findUnique({ where: { listingId_userId: { listingId: params.listingId, userId: user.id } } }); return { status: c?.status ?? null, reason: c?.reason ?? null } } })
route('post', '/listings/:id/claim', { tag, summary: 'Say that a listing our staff added is my business', access: 'user', status: 201, body: z.object({ note: z.string().trim().min(10, 'Tell us in a few words how we can check that it is yours.').max(1000) }), async handler({ params, body, user }) {
  await hit(`claim:${user.id}`, 5, 86400); const l = await db.listing.findFirst({ where: { id: params.id, ...publicWhere() }, include: { owner: true } }); if (!l) throw notFound('Listing')
  if (l.ownerId === user.id) throw conflict('YOURS', 'This listing is already yours.'); if (!claimable(l)) throw new ApiError(409, 'TAKEN', 'This listing already has an owner. If that is wrong, report the listing.')
  const old = await db.listingClaim.findUnique({ where: { listingId_userId: { listingId: l.id, userId: user.id } } }); if (old?.status === 'PENDING') throw conflict('WAITING', 'You have already asked. We are checking it.')
  const data = { note: body.note, status: 'PENDING', reason: null, decidedAt: null, decidedById: null, createdAt: new Date() }, c = await db.listingClaim.upsert({ where: { listingId_userId: { listingId: l.id, userId: user.id } }, create: { ...data, listingId: l.id, userId: user.id }, update: data })
  await notifyStaff('listings.moderate', { title: 'Someone says a listing is theirs', body: `${user.name} asks for “${l.title}”. Check it under Shop claims.`, dedupeKey: `claim:${c.id}:${c.createdAt.getTime()}` }); return { status: c.status }
} })
route('get', '/admin/claims', { tag, summary: 'Who says a listing is theirs', access: 'listings.read', query: Page.extend({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING') }), async handler({ query: q }) {
  const where = { status: q.status }, [i, t] = await Promise.all([db.listingClaim.findMany({ where, orderBy: { createdAt: q.status === 'PENDING' ? 'asc' : 'desc' }, ...skip(q), include: { user: { select: { id: true, name: true, mobile: true, email: true, createdAt: true } }, listing: { select: { id: true, title: true, slug: true, phone: true, whatsapp: true, address: true } } } }), db.listingClaim.count({ where })])
  return paged(i.map((c) => ({ ...c, sameNumber: !!c.user.mobile && [c.listing.phone, c.listing.whatsapp].some((p) => p && (parsePhone(p) ?? p) === c.user.mobile) })), t, q)
} })
route('post', '/admin/claims/:id', { tag, summary: 'Give the listing to this member, or say no', access: 'listings.moderate', body: z.object({ action: z.enum(['approve', 'reject']), reason: z.string().trim().max(1000).optional() }), async handler({ req, params, body, user }) {
  const c = await db.listingClaim.findUnique({ where: { id: params.id }, include: { listing: { include: { owner: true, images: true } }, user: true } }); if (!c) throw notFound('Claim'); if (c.status !== 'PENDING') throw conflict('DECIDED', 'This was already decided.')
  const l = c.listing, link = `/listing/${l.slug}/`, done = { decidedAt: new Date(), decidedById: user.id }
  if (body.action === 'reject') { if (!body.reason) throw new ApiError(422, 'VALIDATION', 'Please check the form.', { fields: { reason: 'Tell them why.' } }); const n = await db.listingClaim.updateMany({ where: { id: c.id, status: 'PENDING' }, data: { ...done, status: 'REJECTED', reason: body.reason } }); if (!n.count) throw conflict('DECIDED', 'This was already decided.'); await notify({ userId: c.userId, type: 'LISTING', title: 'We could not give you this listing', body: `“${l.title}”: ${body.reason}`, link }); await audit(req, 'claim.reject', 'Listing', l.id, { userId: c.userId }); return { ok: true } }
  if (c.user.status !== 'ACTIVE') throw conflict('MEMBER', 'This member’s account is not active.')
  await db.$transaction(async (tx) => {
    /* Only while the listing is still held by staff: two approvals at once cannot both win. */
    const n = await tx.listing.updateMany({ where: { id: l.id, ownerId: l.ownerId, owner: { adminRoleId: { not: null } } }, data: { ownerId: c.userId } }); if (!n.count) throw conflict('TAKEN', 'This listing already has an owner.')
    await tx.media.updateMany({ where: { id: { in: l.images.map((i) => i.mediaId) } }, data: { ownerId: c.userId } }); await tx.listingClaim.update({ where: { id: c.id }, data: { ...done, status: 'APPROVED' } })
    const others = await tx.listingClaim.findMany({ where: { listingId: l.id, status: 'PENDING' } }), reason = 'Someone else has shown that this is their business.'; await tx.listingClaim.updateMany({ where: { id: { in: others.map((o) => o.id) } }, data: { ...done, status: 'REJECTED', reason } }); for (const o of others) await notify({ userId: o.userId, type: 'LISTING', title: 'We could not give you this listing', body: `“${l.title}”: ${reason}`, link }, tx)
    await notify({ userId: c.userId, type: 'LISTING', title: 'The listing is yours now', body: `You can add photos and change “${l.title}” under My listings.`, link: '/dashboard/listings/' }, tx); await audit(req, 'claim.approve', 'Listing', l.id, { userId: c.userId, from: l.ownerId }, tx)
  }); return { ok: true }
} })
