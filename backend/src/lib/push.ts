import { db } from './db.ts'
import { enqueue } from './queue.ts'
const EXPO = 'https://exp.host/--/api/v2/push', post = async (path: string, body: object) => { const r = await fetch(`${EXPO}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }), j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.errors?.[0]?.message ?? `Expo push HTTP ${r.status}`); return j.data }
const gone = (token: string) => db.pushToken.deleteMany({ where: { token } })
/* Sends to one phone. Expo first only accepts a message; whether Google or Apple took it is known a little later, so that is asked again. */
export async function sendPush(token: string, m: { title: string; body: string; link?: string | null; deliveryId?: string }) {
  const t = await post('send', { to: token, title: m.title, body: m.body, data: { link: m.link ?? undefined }, channelId: 'alerts', sound: 'default', priority: 'high' })
  if (t?.details?.error === 'DeviceNotRegistered') { await gone(token); return 'skip' as const }
  if (t?.status !== 'ok') throw new Error(t?.message ?? 'Expo did not accept the message')
  if (t.id) await enqueue('push.receipt', { ticket: t.id, token, deliveryId: m.deliveryId }, { runAt: new Date(Date.now() + 20_000) })
}
export async function checkReceipt({ ticket, token, deliveryId }: { ticket: string; token: string; deliveryId?: string }, job: { last: boolean }) {
  const r = (await post('getReceipts', { ids: [ticket] }))?.[ticket]; if (!r) { if (job.last) return; throw new Error('No receipt yet') }
  if (r.status === 'ok') { console.log('[push] taken by the phone company’s service'); return }
  const why = `${r.details?.error ?? 'Error'}: ${r.message ?? ''}`; console.error(`[push] not delivered: ${why}`)
  if (r.details?.error === 'DeviceNotRegistered') await gone(token)
  if (deliveryId) await db.notificationDelivery.updateMany({ where: { id: deliveryId }, data: { status: 'FAILED', error: why.slice(0, 1000) } })
  /* The phone did not get it, so the message goes out by email instead. */
  const d = deliveryId && (await db.notificationDelivery.findUnique({ where: { id: deliveryId } })); if (d) await enqueue('notification.deliver', { id: d.notificationId, mailOnly: true }, { uniqueKey: `mail:${d.notificationId}` })
}
/* Turning alerts on sends one at once, so the person sees that they work. */
export const pushHello = async ({ token }: { token: string }) => { await sendPush(token, { title: 'Phone alerts are on', body: 'Hello Kakinada will tell you here about messages, enquiries and approvals.', link: '/dashboard/notifications/' }) }
