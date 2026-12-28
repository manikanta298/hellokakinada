import { z } from 'zod'
import type { Payment } from '../generated/client.ts'
import { env } from '../config.ts'
import { audit } from '../lib/audit.ts'
import { hmac } from '../lib/crypto.ts'
import { db, json } from '../lib/db.ts'
import { ApiError, bad, conflict, notFound } from '../lib/errors.ts'
import { api, Page, paged, route, skip } from '../lib/http.ts'
import { notify } from '../lib/notify.ts'
import { setting } from '../lib/settings.ts'
import { addDays, inr } from '../lib/util.ts'
import { MOCK_SECRET, mockPay, payments, type ProviderPayment } from '../providers/payments.ts'
import { storage } from '../providers/storage.ts'
import { noBenefits, type Benefits } from './listings.ts'

const gateway = () => { if (!payments) throw new ApiError(503, 'PAYMENTS_OFF', 'Online payment is not available yet. Please contact us.'); return payments }
const planOut = (p: any) => ({ ...p, benefits: { ...noBenefits, ...json(p.benefits, {}) } })
route('get', '/plans', { tag: 'payments', summary: 'Listing plans and ad packages on sale', access: 'public', async handler() { return { plans: (await db.subscriptionPlan.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } })).map(planOut), adPackages: await db.adPackage.findMany({ where: { active: true }, orderBy: { sortOrder: 'asc' } }) } } })

async function open(userId: string, purpose: 'SUBSCRIPTION' | 'AD', amountPaise: number, link: { subscriptionId?: string; advertisementId?: string }) {
  const g = gateway(), ref = (link.subscriptionId ?? link.advertisementId)!, providerOrderId = await g.createOrder(amountPaise, ref.slice(0, 40))
  const p = await db.payment.create({ data: { userId, purpose, amountPaise, provider: g.name, providerOrderId, ...link } })
  return { paymentId: p.id, provider: g.name, keyId: g.keyId, orderId: providerOrderId, amountPaise, currency: 'INR' }
}
route('post', '/subscriptions/checkout', { tag: 'payments', summary: 'Start paying for a plan on one listing', access: 'user', status: 201, body: z.object({ listingId: z.string(), planId: z.string() }), async handler({ body, user }) {
  const [l, p] = await Promise.all([db.listing.findFirst({ where: { id: body.listingId, ownerId: user.id, status: { notIn: ['ARCHIVED', 'SUSPENDED', 'REJECTED'] } } }), db.subscriptionPlan.findFirst({ where: { id: body.planId, active: true } })])
  if (!l) throw notFound('Listing'); if (!p || !p.pricePaise) throw bad('PLAN', 'Choose a paid plan.'); gateway()
  const s = await db.subscription.create({ data: { listingId: l.id, planId: p.id, benefits: json(p.benefits, {}) as any } })
  return open(user.id, 'SUBSCRIPTION', p.pricePaise, { subscriptionId: s.id })
} })

/* The only place a payment becomes PAID. It is reached from the webhook and from the client's confirm call; whichever comes second changes nothing. */
export async function settle(pp: ProviderPayment) {
  const pay = await db.payment.findUnique({ where: { providerOrderId: pp.orderId }, include: { subscription: { include: { plan: true, listing: true } }, advertisement: true } })
  if (!pay) throw notFound('Payment')
  if (pp.status === 'failed') { await db.payment.updateMany({ where: { id: pay.id, status: 'CREATED' }, data: { status: 'FAILED', failureReason: pp.reason ?? 'Payment failed' } }); return pay.id }
  if (pp.status !== 'captured') return pay.id
  if (pp.amountPaise !== pay.amountPaise || pp.currency !== pay.currency) throw bad('AMOUNT_MISMATCH', 'The amount paid does not match the order.')
  await db.$transaction(async (tx) => {
    const now = new Date(), receiptNo = `HK-${now.getUTCFullYear()}-${pay.id.slice(-8).toUpperCase()}`
    if (!(await tx.payment.updateMany({ where: { id: pay.id, status: { in: ['CREATED', 'FAILED'] } }, data: { status: 'PAID', paidAt: now, providerPaymentId: pp.id, receiptNo, failureReason: null } })).count) return
    const s = pay.subscription
    if (s) {
      /* Renewing the same plan adds time to the end instead of overlapping. */
      const cur = await tx.subscription.findFirst({ where: { listingId: s.listingId, planId: s.planId, status: 'ACTIVE', endsAt: { gt: now } }, orderBy: { endsAt: 'desc' } }), startsAt = cur?.endsAt ?? now, endsAt = addDays(startsAt, s.plan.durationDays)
      await tx.subscription.update({ where: { id: s.id }, data: { status: 'ACTIVE', startsAt, endsAt } })
      const b = json<Partial<Benefits>>(s.benefits, {})
      if (b.topOfCategory && (!s.listing.featuredUntil || s.listing.featuredUntil < endsAt)) await tx.listing.update({ where: { id: s.listingId }, data: { featuredUntil: endsAt } })
      await notify({ userId: pay.userId, type: 'PAYMENT', title: 'Payment received', body: `${inr(pay.amountPaise)} for ${s.plan.name} on “${s.listing.title}”. Receipt ${receiptNo}.${s.listing.status === 'PUBLISHED' ? '' : ' Your listing still needs approval before it is public.'}`, link: '/dashboard/payments/', dedupeKey: `paid:${pay.id}` }, tx)
    }
    if (pay.advertisement) { await tx.advertisement.update({ where: { id: pay.advertisement.id }, data: { paidAt: now } }); await notify({ userId: pay.userId, type: 'PAYMENT', title: 'Payment received', body: `${inr(pay.amountPaise)} for your ad “${pay.advertisement.title}”. Receipt ${receiptNo}. It runs once approved.`, link: '/dashboard/ads/', dedupeKey: `paid:${pay.id}` }, tx) }
  })
  return pay.id
}
const out = (p: Payment & { subscription?: any; advertisement?: any }) => ({ id: p.id, receiptNo: p.receiptNo, purpose: p.purpose, amountPaise: p.amountPaise, refundedPaise: p.refundedPaise, status: p.status, failureReason: p.failureReason, paidAt: p.paidAt, createdAt: p.createdAt, item: p.subscription ? `${p.subscription.plan.name}: ${p.subscription.listing.title}` : p.advertisement?.title, startsAt: p.subscription?.startsAt ?? p.advertisement?.startsAt, endsAt: p.subscription?.endsAt ?? p.advertisement?.endsAt, subscriptionId: p.subscriptionId, subscriptionStatus: p.subscription?.status })
const pinc = { subscription: { include: { plan: true, listing: { select: { title: true } } } }, advertisement: true }
route('post', '/payments/:id/confirm', { summary: 'Ask the server to check a payment with the gateway', access: 'user', body: z.object({ providerPaymentId: z.string().max(80) }), async handler({ params, body, user }) {
  const p = await db.payment.findFirst({ where: { id: params.id, userId: user.id } }); if (!p) throw notFound('Payment')
  let pp; try { pp = await gateway().fetchPayment(body.providerPaymentId) } catch { throw bad('PAYMENT_UNKNOWN', 'We could not confirm this payment yet. If money was taken, it will be confirmed automatically.') }
  if (pp.orderId !== p.providerOrderId) throw bad('ORDER_MISMATCH', 'This payment belongs to a different order.')
  await settle(pp); return out(await db.payment.findUniqueOrThrow({ where: { id: p.id }, include: pinc }))
} })
route('get', '/me/payments', { tag: 'payments', summary: 'My payments and plans', access: 'user', query: Page, async handler({ query, user }) { const where = { userId: user.id }; const [i, t] = await Promise.all([db.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(query), include: pinc }), db.payment.count({ where })]); return paged(i.map(out), t, query) } })
route('get', '/me/payments/:id', { tag: 'payments', summary: 'One payment, for its receipt', access: 'user', async handler({ params, user }) { const p = await db.payment.findFirst({ where: { id: params.id, userId: user.id }, include: pinc }); if (!p) throw notFound('Payment'); return { ...out(p), payer: { name: user.name, mobile: user.mobile, email: user.email } } } })
route('post', '/me/subscriptions/:id/cancel', { tag: 'payments', summary: 'Mark a plan as not to be renewed; benefits stay until it ends', access: 'user', async handler({ params, user }) { if (!(await db.subscription.updateMany({ where: { id: params.id, listing: { ownerId: user.id }, status: 'ACTIVE', cancelledAt: null }, data: { cancelledAt: new Date() } })).count) throw notFound('Plan') } })

export async function handlePaymentWebhook(raw: Buffer, signature: string, eventId: string | undefined) {
  const g = gateway(); if (!signature || !g.verifyWebhook(raw, signature)) throw new ApiError(401, 'BAD_SIGNATURE', 'Signature check failed.')
  const e = JSON.parse(raw.toString()), id = eventId || hmac(raw).slice(0, 64)
  await db.webhookEvent.createMany({ data: [{ provider: g.name, eventId: id, type: e.event, payload: e }], skipDuplicates: true })
  const row = await db.webhookEvent.findUniqueOrThrow({ where: { provider_eventId: { provider: g.name, eventId: id } } }); if (row.processedAt) return
  try {
    const p = e.payload?.payment?.entity, r = e.payload?.refund?.entity
    if (e.event === 'payment.captured' || e.event === 'payment.failed') { if (await db.payment.findUnique({ where: { providerOrderId: p.order_id ?? '' } })) await settle({ id: p.id, orderId: p.order_id, amountPaise: p.amount, currency: p.currency, status: e.event === 'payment.captured' ? 'captured' : 'failed', reason: p.error_description }) }
    if (e.event === 'refund.processed') await finishRefund(r.id, true)
    if (e.event === 'refund.failed') await finishRefund(r.id, false)
    await db.webhookEvent.update({ where: { id: row.id }, data: { processedAt: new Date(), error: null } })
  } catch (x: any) { await db.webhookEvent.update({ where: { id: row.id }, data: { error: String(x.message).slice(0, 1000) } }); throw x }
}
api.post('/webhooks/payments', async (req, res) => { await handlePaymentWebhook(req.rawBody ?? Buffer.alloc(0), req.get('x-razorpay-signature') ?? '', req.get('x-razorpay-event-id')); res.json({ ok: true }) })

/* Development only: plays the part of the gateway's checkout window and sends the same signed webhook. */
if (env.PAYMENT_PROVIDER === 'mock') route('post', '/dev/pay/:paymentId', { summary: 'Development only: simulate the gateway', access: 'user', body: z.object({ ok: z.boolean() }), async handler({ params, body, user }) {
  const p = await db.payment.findFirst({ where: { id: params.paymentId, userId: user.id } }); if (!p) throw notFound('Payment')
  const pp = mockPay(p.providerOrderId, p.amountPaise, body.ok), raw = Buffer.from(JSON.stringify({ event: body.ok ? 'payment.captured' : 'payment.failed', payload: { payment: { entity: { id: pp.id, order_id: pp.orderId, amount: pp.amountPaise, currency: 'INR', error_description: pp.reason } } } }))
  await handlePaymentWebhook(raw, hmac(raw, MOCK_SECRET), `evt_${pp.id}`); return { providerPaymentId: pp.id }
} })

/* Webhooks can be missed. This asks the gateway about every payment left open, and about refunds it did not answer clearly. */
export async function reconcile(now = new Date()) {
  if (!payments) return
  const hourAgo = new Date(now.getTime() - 3600_000), open = await db.payment.findMany({ where: { provider: payments.name, createdAt: { gt: addDays(now, -7), lt: new Date(now.getTime() - 600_000) }, status: { in: ['CREATED', 'FAILED'] }, OR: [{ checkedAt: null }, { checkedAt: { lt: hourAgo } }] }, take: 30, orderBy: { createdAt: 'asc' } })
  for (const p of open) {
    await db.payment.update({ where: { id: p.id }, data: { checkedAt: now } })
    try { const good = (await payments.orderPayments(p.providerOrderId)).find((x) => x.status === 'captured'); if (good) { await settle(good); console.log(`Payment ${p.id} was settled by reconciliation`) } } catch (e: any) { console.error(`Reconciling payment ${p.id}: ${e.message}`) }
  }
  await db.payment.updateMany({ where: { provider: payments.name, status: 'CREATED', createdAt: { lt: addDays(now, -7) } }, data: { status: 'FAILED', failureReason: 'The checkout was never completed' } })
  for (const r of await db.refund.findMany({ where: { status: 'PENDING', createdAt: { lt: new Date(now.getTime() - 300_000) }, payment: { provider: payments.name } }, include: { payment: true }, take: 20 })) try {
    const x = (await payments.refunds(r.payment.providerPaymentId!)).find((y) => y.id === r.providerRefundId || y.key === r.id); if (!x) continue
    if (!r.providerRefundId) await db.refund.update({ where: { id: r.id }, data: { providerRefundId: x.id } }); if (x.status !== 'pending') await finishRefund(x.id, x.status === 'processed')
  } catch (e: any) { console.error(`Reconciling refund ${r.id}: ${e.message}`) }
}

// ───────────── Admin money ─────────────
/* After a plan ends early, the listing stays on top only for as long as another active plan pays for it. */
async function keepFeatured(tx: any, listingId: string) { const subs = await tx.subscription.findMany({ where: { listingId, status: 'ACTIVE', endsAt: { gt: new Date() } }, orderBy: { endsAt: 'desc' } }), top = subs.find((s: any) => json<any>(s.benefits, {}).topOfCategory); await tx.listing.update({ where: { id: listingId }, data: { featuredUntil: top?.endsAt ?? null } }) }
async function finishRefund(providerRefundId: string, ok: boolean) {
  const r = await db.refund.findUnique({ where: { providerRefundId } }); if (!r || r.status !== 'PENDING') return
  await db.$transaction(async (tx) => {
    if (!(await tx.refund.updateMany({ where: { id: r.id, status: 'PENDING' }, data: { status: ok ? 'PROCESSED' : 'FAILED' } })).count) return
    const p = await tx.payment.findUniqueOrThrow({ where: { id: r.paymentId } }), refunded = ok ? p.refundedPaise : p.refundedPaise - r.amountPaise
    await tx.payment.update({ where: { id: p.id }, data: { refundedPaise: refunded, status: refunded >= p.amountPaise ? 'REFUNDED' : refunded > 0 ? 'PARTIALLY_REFUNDED' : 'PAID' } })
    if (ok && refunded >= p.amountPaise) {
      if (p.subscriptionId) { const s = await tx.subscription.update({ where: { id: p.subscriptionId }, data: { status: 'CANCELLED', cancelledAt: new Date() } }); await keepFeatured(tx, s.listingId) }
      if (p.advertisementId) await tx.advertisement.update({ where: { id: p.advertisementId }, data: { status: 'ENDED' } })
    }
    if (ok) await notify({ userId: p.userId, type: 'PAYMENT', title: 'Refund processed', body: `${inr(r.amountPaise)} was refunded for receipt ${p.receiptNo}.`, link: '/dashboard/payments/', dedupeKey: `refund:${r.id}` }, tx)
  })
}
route('get', '/admin/payments', { tag: 'admin payments', summary: 'All payments', access: 'payments.read', query: Page.extend({ status: z.enum(['CREATED', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED', 'PARTIALLY_REFUNDED']).optional() }), async handler({ query: q }) { const where = q.status ? { status: q.status } : {}; const [i, t] = await Promise.all([db.payment.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: { ...pinc, user: { select: { name: true, mobile: true } }, refunds: true } }), db.payment.count({ where })]); return { ...paged(i.map((p) => ({ ...out(p), user: p.user, provider: p.provider, providerPaymentId: p.providerPaymentId, refunds: p.refunds })), t, q), refundsEnabled: (await setting('payments')).refundsEnabled } } })
route('post', '/admin/payments/:id/refund', { tag: 'admin payments', summary: 'Refund all or part of a payment', access: 'payments.refund', body: z.object({ amountPaise: z.number().int().min(100), reason: z.string().trim().min(5) }), async handler({ req, params, body, user }) {
  if (!(await setting('payments')).refundsEnabled) throw conflict('REFUNDS_OFF', 'Refunds are switched off, because the published terms say payments are not refundable. Change this in Settings.')
  /* Reserve the amount first, so two people cannot refund the same money. */
  const r = await db.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id: params.id } }); if (!p?.providerPaymentId) throw notFound('Paid payment')
    if (!(await tx.payment.updateMany({ where: { id: p.id, status: { in: ['PAID', 'PARTIALLY_REFUNDED'] }, refundedPaise: { equals: p.refundedPaise, lte: p.amountPaise - body.amountPaise } }, data: { refundedPaise: { increment: body.amountPaise }, status: 'REFUND_PENDING' } })).count) throw conflict('REFUND_LIMIT', 'This is more than can be refunded.')
    return { ...(await tx.refund.create({ data: { ...body, paymentId: p.id, requestedById: user.id } })), pid: p.providerPaymentId }
  })
  await audit(req, 'payment.refund', 'Payment', params.id, body)
  try { const x = await gateway().refund(r.pid, body.amountPaise, r.id); await db.refund.update({ where: { id: r.id }, data: { providerRefundId: x.id } }); if (x.status === 'processed') await finishRefund(x.id, true) }
  /* A timeout may still have refunded the money, so it stays pending for a person to check rather than being released. */
  catch (e: any) { throw new ApiError(502, 'REFUND_UNCLEAR', `The gateway did not confirm the refund (${e.message}). It is marked as pending. Check the gateway dashboard before trying again.`) }
} })
const PlanIn = z.object({ key: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(2), description: z.string().nullish(), pricePaise: z.number().int().min(0), durationDays: z.number().int().min(1).max(3650), highlight: z.boolean().default(false), active: z.boolean().default(true), sortOrder: z.number().int().default(0), benefits: z.object({ maxPhotos: z.number().int().min(0).max(30), maxVideos: z.number().int().min(0).max(10).default(0), whatsappButton: z.boolean(), topOfCategory: z.boolean(), businessHours: z.boolean(), socialLinks: z.boolean(), leadReport: z.boolean(), prioritySupport: z.boolean(), verificationIncluded: z.boolean() }) })
const subWhere = (q: any) => ({ ...(q.status && { status: q.status }), ...(q.q && { OR: [{ listing: { title: { contains: q.q } } }, { listing: { owner: { name: { contains: q.q } } } }] }) })
route('get', '/admin/subscriptions', { tag: 'admin payments', summary: 'Every plan bought or given', access: 'payments.read', query: Page.extend({ status: z.enum(['PENDING', 'ACTIVE', 'EXPIRED', 'CANCELLED']).optional(), q: z.string().optional() }), async handler({ query: q }) {
  const where = subWhere(q), [i, t, g] = await Promise.all([db.subscription.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: { plan: { select: { name: true } }, listing: { select: { id: true, title: true, slug: true, owner: { select: { name: true, mobile: true } } } }, payment: { select: { receiptNo: true, amountPaise: true, status: true } } } }), db.subscription.count({ where }), db.subscription.groupBy({ by: ['status'], _count: true })])
  return { ...paged(i, t, q), counts: Object.fromEntries(g.map((x) => [x.status, x._count])) }
} })
/* A plan without a payment. It is always marked as given, so it can never pass for revenue. */
export async function give(tx: any, listing: { id: string; featuredUntil: Date | null }, plan: { id: string; benefits: any }, days: number) {
  const now = new Date(), cur = await tx.subscription.findFirst({ where: { listingId: listing.id, planId: plan.id, status: 'ACTIVE', endsAt: { gt: now } }, orderBy: { endsAt: 'desc' } }), startsAt = cur?.endsAt ?? now, endsAt = addDays(startsAt, days)
  const s = await tx.subscription.create({ data: { listingId: listing.id, planId: plan.id, status: 'ACTIVE', startsAt, endsAt, benefits: json(plan.benefits, {}) } })
  if (json<any>(plan.benefits, {}).topOfCategory && (!listing.featuredUntil || listing.featuredUntil < endsAt)) await tx.listing.update({ where: { id: listing.id }, data: { featuredUntil: endsAt } })
  return s
}
route('post', '/admin/subscriptions', { tag: 'admin payments', summary: 'Give a listing a plan free of charge', access: 'plans.write', status: 201, body: z.object({ listingId: z.string(), planId: z.string(), days: z.number().int().min(1).max(3650), reason: z.string().trim().min(5) }), async handler({ req, body }) {
  const [l, p] = await Promise.all([db.listing.findUnique({ where: { id: body.listingId } }), db.subscriptionPlan.findUnique({ where: { id: body.planId } })]); if (!l) throw notFound('Listing'); if (!p) throw notFound('Plan')
  return db.$transaction(async (tx) => { const s = await give(tx, l, p, body.days); await audit(req, 'subscription.give', 'Subscription', s.id, body, tx); await notify({ userId: l.ownerId, type: 'SUBSCRIPTION', title: `${p.name} was added to your listing`, body: `“${l.title}” has it until ${s.endsAt.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}, free of charge.`, link: '/dashboard/listings/' }, tx); return { id: s.id } })
} })
route('post', '/admin/subscriptions/:id/end', { tag: 'admin payments', summary: 'End a plan now', access: 'plans.write', body: z.object({ reason: z.string().trim().min(5) }), async handler({ req, params, body }) {
  await db.$transaction(async (tx) => { if (!(await tx.subscription.updateMany({ where: { id: params.id, status: 'ACTIVE' }, data: { status: 'CANCELLED', cancelledAt: new Date() } })).count) throw conflict('NOT_ACTIVE', 'This plan is not active.'); const s = await tx.subscription.findUniqueOrThrow({ where: { id: params.id } }); await keepFeatured(tx, s.listingId); await audit(req, 'subscription.end', 'Subscription', s.id, body, tx) })
} })
route('get', '/me/credits', { tag: 'payments', summary: 'Listing places I already paid for and have not used', access: 'user', async handler({ user }) { return (await db.planCredit.findMany({ where: { userId: user.id, remaining: { gt: 0 } }, include: { plan: { select: { name: true } } } })).map((c) => ({ id: c.id, plan: c.plan.name, remaining: c.remaining, durationDays: c.durationDays })) } })
route('post', '/me/credits/:id/use', { tag: 'payments', summary: 'Use one of them on a listing', access: 'user', body: z.object({ listingId: z.string() }), async handler({ params, body, user }) {
  const l = await db.listing.findFirst({ where: { id: body.listingId, ownerId: user.id, status: { notIn: ['ARCHIVED', 'SUSPENDED', 'REJECTED'] } } }); if (!l) throw notFound('Listing')
  await db.$transaction(async (tx) => { if (!(await tx.planCredit.updateMany({ where: { id: params.id, userId: user.id, remaining: { gt: 0 } }, data: { remaining: { decrement: 1 } } })).count) throw notFound('Unused place'); const c = await tx.planCredit.findUniqueOrThrow({ where: { id: params.id }, include: { plan: true } }); await give(tx, l, c.plan, c.durationDays) })
} })
route('get', '/admin/plans', { tag: 'admin payments', summary: 'All plans', access: 'admin', async handler() { return (await db.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' }, include: { _count: { select: { subscriptions: { where: { status: 'ACTIVE' } } } } } })).map(planOut) } })
route('post', '/admin/plans', { tag: 'admin payments', summary: 'Add a plan', access: 'plans.write', body: PlanIn, async handler({ req, body }) { const p = await db.subscriptionPlan.create({ data: body }); await audit(req, 'plan.create', 'Plan', p.id, body); return p } })
route('put', '/admin/plans/:id', { tag: 'admin payments', summary: 'Change a plan; people who already paid keep what they bought', access: 'plans.write', body: PlanIn.partial(), async handler({ req, params, body }) { const { key, ...d } = body; const p = await db.subscriptionPlan.update({ where: { id: params.id }, data: d }); await audit(req, 'plan.update', 'Plan', p.id, body); return p } })
const PkgIn = z.object({ key: z.string().regex(/^[a-z0-9-]+$/), name: z.string().min(2), placement: z.enum(['HOME_BANNER', 'POPUP', 'COMBO']), pricePaise: z.number().int().min(100), durationDays: z.number().int().min(1), active: z.boolean().default(true), sortOrder: z.number().int().default(0) })
route('get', '/admin/ad-packages', { tag: 'admin ads', summary: 'All ad packages', access: 'admin', handler: () => db.adPackage.findMany({ orderBy: { sortOrder: 'asc' } }) })
route('post', '/admin/ad-packages', { tag: 'admin ads', summary: 'Add an ad package', access: 'plans.write', body: PkgIn, async handler({ req, body }) { const p = await db.adPackage.create({ data: body }); await audit(req, 'package.create', 'AdPackage', p.id, body); return p } })
route('put', '/admin/ad-packages/:id', { tag: 'admin ads', summary: 'Change an ad package', access: 'plans.write', body: PkgIn.partial(), async handler({ req, params, body }) { const { key, ...d } = body; const p = await db.adPackage.update({ where: { id: params.id }, data: d }); await audit(req, 'package.update', 'AdPackage', p.id, body); return p } })

// ───────────── Advertisements ─────────────
const adOut = (a: any) => ({ ...a, imageUrl: storage.url(a.imageKey) })
route('post', '/ads', { summary: 'Book an ad and start payment', access: 'user', status: 201, body: z.object({ packageId: z.string(), title: z.string().trim().min(3).max(100), targetUrl: z.url({ protocol: /^https?$/ }), mediaId: z.string(), startsAt: z.coerce.date(), units: z.number().int().min(1).max(90) }), async handler({ body, user }) {
  const [k, m] = await Promise.all([db.adPackage.findFirst({ where: { id: body.packageId, active: true } }), db.media.findFirst({ where: { id: body.mediaId, ownerId: user.id } })]); if (!k) throw bad('PACKAGE', 'Choose an ad package.'); if (!m) throw bad('IMAGE', 'Upload the ad image again.'); if (body.startsAt < new Date(Date.now() - 86400_000)) throw bad('DATE', 'Choose a start date from today onwards.'); gateway()
  const a = await db.advertisement.create({ data: { userId: user.id, packageId: k.id, title: body.title, targetUrl: body.targetUrl, imageKey: m.key, units: body.units, startsAt: body.startsAt, endsAt: addDays(body.startsAt, k.durationDays * body.units) } })
  return { adId: a.id, ...(await open(user.id, 'AD', k.pricePaise * body.units, { advertisementId: a.id })) }
} })
route('get', '/me/ads', { tag: 'ads', summary: 'My ads and their results', access: 'user', async handler({ user }) { return (await db.advertisement.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, include: { package: true } })).map(adOut) } })
route('get', '/ads/active', { summary: 'Ads to show now', access: 'public', query: z.object({ placement: z.enum(['HOME_BANNER', 'POPUP']) }), async handler({ query }) { const now = new Date(); return (await db.advertisement.findMany({ where: { status: 'APPROVED', paidAt: { not: null }, startsAt: { lte: now }, endsAt: { gt: now }, package: { placement: { in: [query.placement, 'COMBO'] } } }, take: 10 })).map((a) => ({ id: a.id, title: a.title, targetUrl: a.targetUrl, imageUrl: storage.url(a.imageKey) })) } })
route('post', '/ads/:id/event', { summary: 'Count an impression or click', access: 'public', body: z.object({ type: z.enum(['impression', 'click']) }), async handler({ req, params, body }) { const { hit } = await import('../lib/ratelimit.ts'); await hit(`ad:${req.ip}:${params.id}:${body.type}`, body.type === 'click' ? 5 : 30, 3600); await db.advertisement.updateMany({ where: { id: params.id, status: 'APPROVED' }, data: body.type === 'click' ? { clicks: { increment: 1 } } : { impressions: { increment: 1 } } }) } })
route('get', '/admin/ads', { tag: 'admin ads', summary: 'All ads', access: 'ads.write', query: Page, async handler({ query: q }) { const [i, t] = await Promise.all([db.advertisement.findMany({ orderBy: { createdAt: 'desc' }, ...skip(q), include: { package: true, user: { select: { name: true, mobile: true } } } }), db.advertisement.count()]); return paged(i.map(adOut), t, q) } })
route('post', '/admin/ads/:id/status', { tag: 'admin ads', summary: 'Approve, reject or pause an ad', access: 'ads.write', body: z.object({ status: z.enum(['APPROVED', 'REJECTED', 'PAUSED']), reason: z.string().optional() }), async handler({ req, params, body }) {
  const a = await db.advertisement.findUnique({ where: { id: params.id }, include: { package: true } }); if (!a) throw notFound('Ad'); if (body.status === 'APPROVED' && !a.paidAt) throw conflict('UNPAID', 'This ad has not been paid for yet.'); if (a.status === 'ENDED') throw conflict('ENDED', 'This ad has ended.')
  /* An ad approved late still gets every day that was paid for. */
  const now = new Date(), late = body.status === 'APPROVED' && a.status === 'PENDING' && a.startsAt < now
  await db.advertisement.update({ where: { id: a.id }, data: { status: body.status, reason: body.reason ?? null, ...(late && { startsAt: now, endsAt: addDays(now, a.package.durationDays * a.units) }) } }); await audit(req, 'ad.status', 'Advertisement', a.id, body)
  await notify({ userId: a.userId, type: 'LISTING', title: `Your ad was ${body.status.toLowerCase()}`, body: `“${a.title}”${body.reason ? `: ${body.reason}` : '.'}`, link: '/dashboard/ads/' })
} })
