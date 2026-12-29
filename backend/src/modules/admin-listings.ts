import { z } from 'zod'
import { audit } from '../lib/audit.ts'
import { db, json } from '../lib/db.ts'
import { conflict, forbidden, notFound } from '../lib/errors.ts'
import { route } from '../lib/http.ts'
import { notify } from '../lib/notify.ts'
import { uniqueSlug } from '../lib/util.ts'
import { checkMedia, goLive, invalid, limits, ListingInput, noBenefits, prepare, saveEdit, setStatus, type Benefits } from './listings.ts'
import { give } from './payments.ts'
/* Listings typed in by staff. The same checks as an owner's own form; a draft may still have gaps. */
const Extra = { status: z.enum(['DRAFT', 'PENDING', 'PUBLISHED']).optional(), ownerId: z.string().nullish(), planId: z.string().nullish(), planDays: z.number().int().min(1).max(3650).nullish() }
const Any = z.looseObject(Extra), Strict = ListingInput.extend(Extra), Draft = Strict.extend({ title: z.string().trim().min(2, 'Give it a name first.').max(150), description: z.string().trim().max(10_000).default('') })
const read = (raw: unknown, draft: boolean) => { const r = (draft ? Draft : Strict).safeParse(raw); if (!r.success) throw invalid(Object.fromEntries(r.error.issues.map((i) => [i.path.join('.') || '_', i.message]))); const { status, ownerId, planId, planDays, ...input } = r.data; return input }
async function extras(b: z.infer<typeof Any>, may: Set<string>) {
  if (b.ownerId && !(await db.user.findFirst({ where: { id: b.ownerId, status: 'ACTIVE' } }))) throw invalid({ ownerId: 'Choose an active member.' })
  if (!b.planId) return null; if (!may.has('plans.write')) throw forbidden('Your role cannot give plans.')
  const p = await db.subscriptionPlan.findUnique({ where: { id: b.planId } }); if (!p || p.pricePaise === 0) throw invalid({ planId: 'Choose a paid plan.' }); return p
}
const live = (l: { id: string; title: string; slug: string; ownerId: string }, actor: string, tx: any) => l.ownerId === actor ? undefined : notify({ userId: l.ownerId, type: 'LISTING', title: 'Your listing is live', body: `“${l.title}”.`, link: `/listing/${l.slug}/` }, tx)
route('post', '/admin/listings', { tag: 'admin listings', summary: 'Add a listing for the site or for a member: as a draft, for approval, or live at once', access: 'listings.moderate', status: 201, body: Any, async handler({ req, body, user }) {
  const status = body.status ?? 'DRAFT', draft = status === 'DRAFT', input = read(body, draft), plan = await extras(body, req.auth!.permissions as Set<string>), ownerId = body.ownerId || user.id
  const p = await prepare(input, ownerId, undefined, { draft, uploaderId: user.id }), b: Benefits = plan ? { ...noBenefits, ...json(plan.benefits, {}) } : await limits(); checkMedia(p, b)
  const extra = status === 'PUBLISHED' ? await goLive({ module: p.m, job: p.job, event: p.event }) : {}, slug = await uniqueSlug(input.title, (s) => db.listing.findUnique({ where: { slug: s } }))
  const l = await db.$transaction(async (tx) => {
    const l = await tx.listing.create({ data: { ...p.cols, ...extra, slug, ownerId, status, job: p.job && { create: p.job }, property: p.property && { create: p.property }, event: p.event && { create: p.event }, images: { create: p.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })) } } })
    await tx.listingStatusHistory.create({ data: { listingId: l.id, to: status, actorId: user.id, reason: 'Added by staff' } }); await tx.media.updateMany({ where: { id: { in: p.mediaIds } }, data: { ownerId } })
    if (plan) await give(tx, l, plan, body.planDays ?? plan.durationDays); await audit(req, 'listing.create', 'Listing', l.id, { status, ownerId, plan: plan?.key }, tx); if (status === 'PUBLISHED') await live(l, user.id, tx); return l
  }); return { id: l.id, slug: l.slug, status: l.status }
} })
route('put', '/admin/listings/:id', { tag: 'admin listings', summary: 'Edit any listing, and optionally move a draft on, change its owner or give it a plan', access: 'listings.moderate', body: Any, async handler({ req, params, body, user }) {
  const l = await db.listing.findUnique({ where: { id: params.id }, include: { job: true, event: true } }); if (!l || l.deletedAt) throw notFound('Listing')
  const to = body.status && body.status !== l.status ? body.status : null; if (to && !['DRAFT', 'PENDING'].includes(l.status)) throw conflict('BAD_TRANSITION', 'Use Approve, Suspend or Archive for this listing.')
  const draft = (to ?? l.status) === 'DRAFT', input = read(body, draft), plan = await extras(body, req.auth!.permissions as Set<string>), ownerId = body.ownerId || l.ownerId, before = await limits(l.id), pb = plan ? { ...noBenefits, ...json<any>(plan.benefits, {}) } as Benefits : null
  await saveEdit(l.id, input, l.ownerId, { draft, uploaderId: user.id, benefits: pb ? { ...pb, maxPhotos: Math.max(pb.maxPhotos, before.maxPhotos), maxVideos: Math.max(pb.maxVideos, before.maxVideos) } : before, also: ownerId !== l.ownerId ? { ownerId } : undefined })
  const now = await db.listing.findUniqueOrThrow({ where: { id: l.id }, include: { job: true, event: true, images: true } }), extra = to === 'PUBLISHED' ? await goLive(now) : {}
  await db.$transaction(async (tx) => {
    await tx.media.updateMany({ where: { id: { in: now.images.map((i) => i.mediaId) } }, data: { ownerId } }); if (plan) await give(tx, now, plan, body.planDays ?? plan.durationDays)
    if (to) { await setStatus(tx, l, to, user.id, 'Changed by staff', extra); if (to === 'PUBLISHED') await live(now, user.id, tx) }
    await audit(req, 'listing.edit', 'Listing', l.id, { ...(to && { status: to }), ...(ownerId !== l.ownerId && { ownerId }), ...(plan && { plan: plan.key }) }, tx)
  }); return { id: l.id, slug: l.slug, status: to ?? l.status }
} })
