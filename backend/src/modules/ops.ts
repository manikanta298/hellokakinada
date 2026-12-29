import { z } from 'zod'
import { env } from '../config.ts'
import { audit } from '../lib/audit.ts'
import { db, json } from '../lib/db.ts'
import { bad, conflict, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { byEmail } from '../providers/sms.ts'
import { mailer, notify, NOTIFICATION_TYPES } from '../lib/notify.ts'
import { enqueue } from '../lib/queue.ts'
import { visitors } from '../providers/google.ts'
import { payments } from '../providers/payments.ts'
import { forwarder } from '../providers/sheets.ts'
import { checkStorage } from '../providers/storage.ts'
import { whatsapp } from '../providers/whatsapp.ts'
import { requestOtp } from './otp.ts'

// ───────────── Integrations ─────────────
/* “Verified” is only ever set by a real call to the outside service from this server, with its time. Filling in a key is not enough. */
type Item = { name: string; title: string; needs: string[]; configured: boolean; standIn: boolean; check: null | ((ctx: { req: any; user: any }) => Promise<string>) }
const on = (...k: (keyof typeof env)[]) => k.every((x) => !!env[x])
const items = (): Item[] => [
  { name: 'otp', title: byEmail() ? 'Sign-in codes (by email for now)' : 'SMS codes (MSG91)', needs: ['OTP_PROVIDER=msg91', 'MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID', 'MSG91_WEBHOOK_SECRET'], configured: byEmail() ? !!mailer : env.OTP_PROVIDER === 'msg91' && on('MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'), standIn: env.OTP_PROVIDER === 'console', check: async ({ req, user }) => { if (!user.mobile) throw new Error('Your staff account has no mobile number'); if (byEmail()) { if (!user.email) throw new Error('Your staff account has no email'); await requestOtp(req, user.mobile, 'LINK_MOBILE', true, { email: user.email }); return 'The mail server accepted a code for your own email. Check that it arrives' } await requestOtp(req, user.mobile, 'LINK_MOBILE'); return 'MSG91 accepted a code for your own mobile. Check that it arrives' } },
  { name: 'payments', title: 'Payments (Razorpay)', needs: ['PAYMENT_PROVIDER=razorpay', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'], configured: env.PAYMENT_PROVIDER === 'razorpay' && on('RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'), standIn: env.PAYMENT_PROVIDER === 'mock', check: payments && (() => payments!.check()) },
  { name: 'whatsapp', title: 'WhatsApp Business (Meta)', needs: ['WHATSAPP_PROVIDER=meta', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'], configured: env.WHATSAPP_PROVIDER === 'meta' && on('WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN'), standIn: env.WHATSAPP_PROVIDER === 'mock', check: whatsapp && (async () => { const a = await whatsapp!.account(); return `${a.name} ${a.phone}. Quality ${a.quality}, limit ${a.limit}` }) },
  { name: 'storage', title: 'Photo storage (Cloudflare R2)', needs: ['STORAGE_PROVIDER=s3', 'S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_URL'], configured: env.STORAGE_PROVIDER === 's3' && on('S3_ENDPOINT', 'S3_BUCKET', 'S3_PUBLIC_URL'), standIn: env.STORAGE_PROVIDER === 'local', check: () => checkStorage() },
  { name: 'sheets', title: 'Enquiries to Google Sheets', needs: ['LEAD_FORWARD_PROVIDER=webhook', 'LEAD_WEBHOOK_URL', 'LEAD_WEBHOOK_SECRET'], configured: !!forwarder, standIn: false, check: forwarder && (() => forwarder!.check()) },
  { name: 'analytics', title: 'Visitors (Google Analytics)', needs: ['GA4_PROPERTY_ID', 'GOOGLE_SERVICE_ACCOUNT_JSON'], configured: on('GA4_PROPERTY_ID', 'GOOGLE_SERVICE_ACCOUNT_JSON'), standIn: false, check: env.GA4_PROPERTY_ID ? async () => { const v = await visitors(7, true); return `${v.visitors} visitors in the last 7 days` } : null },
  { name: 'email', title: 'Email (SMTP)', needs: ['SMTP_USER', 'SMTP_PASSWORD'], configured: !!mailer, standIn: false, check: mailer && (async () => { await mailer!.verify(); return 'The mail server accepted our sign-in' }) },
  { name: 'webpush', title: 'Browser push (OneSignal)', needs: ['ONESIGNAL_APP_ID', 'ONESIGNAL_API_KEY', 'NEXT_PUBLIC_ONESIGNAL_APP_ID (website)'], configured: on('ONESIGNAL_APP_ID', 'ONESIGNAL_API_KEY'), standIn: false, check: null },
  { name: 'google', title: 'Google sign-in', needs: ['GOOGLE_CLIENT_IDS', 'NEXT_PUBLIC_GOOGLE_CLIENT_ID (website)'], configured: on('GOOGLE_CLIENT_IDS'), standIn: false, check: null },
]
route('get', '/admin/integrations', { tag: 'admin system', summary: 'Which outside services are connected, and when that was last proven', access: 'settings.write', async handler() {
  const s = new Map((await db.setting.findMany({ where: { key: { startsWith: 'check:' } } })).map((x) => [x.key.slice(6), json<any>(x.value, null)])), day = new Date(Date.now() - 86400_000)
  const [sent, failed, delivered, tokens, dead, queued] = await Promise.all([db.otpEvent.count({ where: { event: 'SENT', createdAt: { gt: day } } }), db.otpEvent.count({ where: { event: 'SEND_FAILED', createdAt: { gt: day } } }), db.otpEvent.count({ where: { event: 'DELIVERED', createdAt: { gt: day } } }), db.pushToken.count(), db.backgroundJob.count({ where: { status: 'DEAD' } }), db.backgroundJob.count({ where: { status: 'QUEUED', runAt: { lt: new Date(Date.now() - 600_000) } } })])
  const beat = json<any>((await db.setting.findUnique({ where: { key: 'runtime:worker' } }))?.value, null)
  return { items: items().map(({ check, ...x }) => ({ ...x, canCheck: !!check, last: s.get(x.name)?.provider === providerOf(x.name) ? s.get(x.name) : null })), codesLast24h: { sent, failed, delivered }, pushDevices: tokens, worker: { lastRun: beat?.at ?? null, mode: beat?.mode ?? null, late: queued, dead } }
} })
const providerOf = (n: string) => ({ otp: env.OTP_PROVIDER, payments: env.PAYMENT_PROVIDER, whatsapp: env.WHATSAPP_PROVIDER, storage: env.STORAGE_PROVIDER, sheets: env.LEAD_FORWARD_PROVIDER } as Record<string, string>)[n] ?? 'on'
route('post', '/admin/integrations/:name/check', { tag: 'admin system', summary: 'Call the outside service now and record the answer', access: 'settings.write', async handler({ req, params, user }) {
  const x = items().find((i) => i.name === params.name); if (!x) throw notFound('Service'); if (!x.check) throw conflict('CANNOT_CHECK', x.configured ? 'This one can only be proven by using it.' : 'Fill in its settings on the server first.')
  let r: any; try { r = { ok: true, detail: await x.check({ req, user }) } } catch (e: any) { r = { ok: false, detail: String(e.message).slice(0, 400) } }
  const value = { ...r, standIn: x.standIn, provider: providerOf(x.name), at: new Date().toISOString() }; await db.setting.upsert({ where: { key: `check:${x.name}` }, create: { key: `check:${x.name}`, value }, update: { value } }); await audit(req, 'integration.check', 'Integration', x.name, value); return value
} })

// ───────────── Notifications ─────────────
route('get', '/admin/notifications', { tag: 'admin notifications', summary: 'What was sent, by channel, and what failed', access: 'notifications.send', query: Page.extend({ type: z.string().optional(), status: z.enum(['QUEUED', 'SENT', 'FAILED', 'SKIPPED']).optional() }), async handler({ query: q }) {
  const where = { ...(q.status && { status: q.status }), ...(q.type && { notification: { type: q.type } }) }, since = new Date(Date.now() - 30 * 86400_000)
  const [i, t, g, total] = await Promise.all([db.notificationDelivery.findMany({ where, orderBy: { updatedAt: 'desc' }, ...skip(q), include: { notification: { select: { type: true, title: true, user: { select: { name: true } } } } } }), db.notificationDelivery.count({ where }), db.notificationDelivery.groupBy({ by: ['channel', 'status'], where: { updatedAt: { gt: since } }, _count: true }), db.notification.count({ where: { createdAt: { gt: since } } })])
  return { ...paged(i.map(({ target, ...d }) => ({ id: d.id, channel: d.channel, status: d.status, error: d.error, at: d.updatedAt, type: d.notification.type, title: d.notification.title, user: d.notification.user.name })), t, q), last30Days: { inApp: total, channels: g.map((x) => ({ channel: x.channel, status: x.status, count: x._count })) }, types: NOTIFICATION_TYPES }
} })
const Cast = z.object({ title: z.string().trim().min(3).max(100), body: z.string().trim().min(5).max(500), link: z.string().regex(/^\/(?!\/)/, 'Use a path on this site, such as /events/').or(z.literal('')).default(''), profileKeys: z.array(z.string()).default([]), locationIds: z.array(z.string()).default([]) })
const who = (b: z.infer<typeof Cast>) => ({ status: 'ACTIVE' as const, AND: [{ OR: [{ mobileVerifiedAt: { not: null } }, { emailVerifiedAt: { not: null } }] }], ...(b.profileKeys.length && { OR: [{ primaryProfileType: { key: { in: b.profileKeys } } }, { extraProfiles: { some: { profileType: { key: { in: b.profileKeys } } } } }] }), ...(b.locationIds.length && { locationId: { in: b.locationIds } }) })
route('post', '/admin/notifications/preview', { tag: 'admin notifications', summary: 'Count who would get a local update', access: 'notifications.send', body: Cast, async handler({ body }) { return { members: await db.user.count({ where: who(body) }) } } })
route('post', '/admin/notifications/send', { tag: 'admin notifications', summary: 'Send a local update to the bell and to phones, following each member’s choices', access: 'notifications.send', status: 202, body: Cast, async handler({ req, body }) {
  const n = await db.user.count({ where: who(body) }); if (!n) throw bad('NOBODY', 'Nobody matches this audience.')
  const a = await audit(req, 'notification.send', 'Notification', null, { ...body, members: n }); await enqueue('notification.broadcast', { id: a.id, ...body }, { uniqueKey: `cast:${a.id}` }); return { members: n }
} })
export async function broadcast({ id, ...raw }: any) { const b = Cast.parse(raw); let cursor: string | undefined; for (;;) { const u = await db.user.findMany({ where: who(b), orderBy: { id: 'asc' }, take: 500, select: { id: true }, ...(cursor && { skip: 1, cursor: { id: cursor } }) }); if (!u.length) return; for (const x of u) await notify({ userId: x.id, type: 'LOCAL', title: b.title, body: b.body, link: b.link || undefined, dedupeKey: `local:${id}:${x.id}` }); cursor = u.at(-1)!.id } }
