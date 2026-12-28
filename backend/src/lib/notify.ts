import { env } from '../config.ts'
import { db, json, type Tx } from './db.ts'
import { mailer, mailFrom } from './mail.ts'
import { sendPush } from './push.ts'
import { enqueue } from './queue.ts'
export const NOTIFICATION_TYPES = { LISTING: 'Listing approvals and changes', LEAD: 'New enquiries', MESSAGE: 'Messages', PAYMENT: 'Payments and receipts', SUBSCRIPTION: 'Plan expiry reminders', JOB_ALERT: 'Job alerts', LOCAL: 'Local updates' } as const
export type NotificationType = keyof typeof NOTIFICATION_TYPES | 'SYSTEM'
/* One notification per event. dedupeKey makes a repeat of the same event a no-op, whichever client or webhook caused it. */
export async function notify(n: { userId: string; type: NotificationType; title: string; body: string; link?: string; dedupeKey?: string }, tx?: Tx) {
  const c = tx ?? db
  if (n.dedupeKey && (await c.notification.findUnique({ where: { dedupeKey: n.dedupeKey } }))) return
  const row = await c.notification.create({ data: n })
  await enqueue('notification.deliver', { id: row.id }, { tx, uniqueKey: `notify:${row.id}` })
}
export { mailer }
export async function deliver({ id, mailOnly }: { id: string; mailOnly?: boolean }) {
  const n = await db.notification.findUnique({ where: { id }, include: { user: { include: { pushTokens: true, notificationPrefs: true } } } })
  if (!n) return
  const pref = n.user.notificationPrefs.find((p) => p.type === n.type), errors: string[] = []
  const once = async (channel: string, target: string, send: ((deliveryId: string) => Promise<void | 'skip'>) | null) => {
    const key = { notificationId_channel_target: { notificationId: id, channel, target } }
    const d = await db.notificationDelivery.upsert({ where: key, create: { notificationId: id, channel, target }, update: {} })
    if (['SENT', 'SKIPPED'].includes(d.status)) return
    if (!send) { await db.notificationDelivery.update({ where: key, data: { status: 'SKIPPED', error: 'Channel is not configured' } }); return }
    try { const r = await send(d.id); await db.notificationDelivery.update({ where: key, data: r === 'skip' ? { status: 'SKIPPED', error: channel === 'push' ? 'The app is no longer on this phone' : 'Not subscribed in any browser' } : { status: 'SENT', error: null } }) }
    catch (e: any) { errors.push(e.message); await db.notificationDelivery.update({ where: key, data: { status: 'FAILED', error: String(e.message).slice(0, 1000) } }) }
  }
  if (pref?.push !== false && !mailOnly) for (const t of n.user.pushTokens) await once('push', t.token, (deliveryId) => sendPush(t.token, { title: n.title, body: n.body, link: n.link, deliveryId }))
  /* The website's browser push, through the OneSignal account the site already uses. */
  if (env.ONESIGNAL_APP_ID && env.ONESIGNAL_API_KEY && pref?.push !== false) await once('webpush', 'onesignal', async () => {
    const r = await fetch('https://api.onesignal.com/notifications', { method: 'POST', headers: { authorization: `Key ${env.ONESIGNAL_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ app_id: env.ONESIGNAL_APP_ID, target_channel: 'push', include_aliases: { external_id: [n.userId] }, headings: { en: n.title }, contents: { en: n.body }, url: env.WEB_URL + (n.link ?? '/dashboard/notifications/') }), signal: AbortSignal.timeout(10_000) }), j: any = await r.json().catch(() => ({}))
    if (!r.ok) throw new Error(`OneSignal: ${JSON.stringify(j.errors ?? r.status).slice(0, 300)}`); if (!j.id) return 'skip'
  })
  /* Someone with the app gets it on the phone, not twice. Email is for people without it, for a phone that could not be reached, and for receipts. */
  const onPhone = n.type !== 'PAYMENT' && !mailOnly && (await db.notificationDelivery.count({ where: { notificationId: id, channel: 'push', status: 'SENT' } })) > 0
  /* People copied from the old site who have not signed in here yet never agreed to mail from this one. */
  if (!onPhone && n.user.email && (n.user.emailVerifiedAt || n.user.mobileVerifiedAt) && pref?.email !== false) await once('email', n.user.email, mailer && (async () => { await mailer!.sendMail({ from: mailFrom, to: n.user.email!, subject: n.title, text: `${n.body}\n\n${n.link ? env.WEB_URL + n.link : env.WEB_URL}` }) }))
  if (errors.length) throw new Error(errors.join('; '))
}

/* Tells every active staff member who can act on it. */
export async function notifyStaff(permission: string, n: { title: string; body: string; dedupeKey: string }) {
  const staff = await db.user.findMany({ where: { status: 'ACTIVE', adminRoleId: { not: null } }, include: { adminRole: true } })
  for (const u of staff) if (json<string[]>(u.adminRole!.permissions, []).includes(permission)) await notify({ userId: u.id, type: 'SYSTEM', ...n, dedupeKey: `${n.dedupeKey}:${u.id}` })
}
