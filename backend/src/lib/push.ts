import { db } from './db.ts'
import { enqueue } from './queue.ts'
const EXPO = 'https://exp.host/--/api/v2/push', post = async (path: string, body: object) => { const r = await fetch(`${EXPO}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) }), j: any = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.errors?.[0]?.message ?? `Expo push HTTP ${r.status}`); return j.data }
const gone = async (token: string) => { await db.pushToken.deleteMany({ where: { token } }); await db.guestPhone.deleteMany({ where: { token } }) }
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
}
/* Turning alerts on sends one at once, so the person sees that they work. */
export const pushHello = async ({ token }: { token: string }) => { await sendPush(token, { title: 'Phone alerts are on', body: 'Hello Kakinada will tell you here about messages, enquiries and approvals.', link: '/dashboard/notifications/' }) }
/* New posts, to phones where nobody is signed in: a hundred at a time, which is what Expo takes. */
export async function pushGuests({ after, ...m }: { title: string; body: string; link: string; after?: string }) {
  const p = await db.guestPhone.findMany({ where: after ? { token: { gt: after } } : {}, orderBy: { token: 'asc' }, take: 100, select: { token: true } }); if (!p.length) return
  const t: any[] = await post('send', p.map((x) => ({ to: x.token, title: m.title, body: m.body, data: { link: m.link }, channelId: 'alerts', sound: 'default', priority: 'high' })) as any), out = p.filter((_, i) => t?.[i]?.details?.error === 'DeviceNotRegistered').map((x) => x.token)
  if (out.length) await db.guestPhone.deleteMany({ where: { token: { in: out } } }); const bad = (t ?? []).find((x) => x?.status !== 'ok' && x?.details?.error !== 'DeviceNotRegistered'); console.log(`[push] new post sent to ${p.length - out.length} phones without an account${bad ? `; first refusal: ${String(bad.message).slice(0, 120)}` : ''}`)
  if (p.length === 100) await enqueue('push.guests', { ...m, after: p.at(-1)!.token })
}
/* At every start, in the server log and without names: is anyone connected, and how did the last alerts end? */
export async function pushReport() {
  const phones = await db.pushToken.groupBy({ by: ['platform'], _count: true, _max: { updatedAt: true } }), last = await db.notificationDelivery.findMany({ where: { channel: 'push' }, orderBy: { updatedAt: 'desc' }, take: 8, select: { status: true, error: true, updatedAt: true, notification: { select: { type: true } } } }), stuck = await db.backgroundJob.findMany({ where: { type: { startsWith: 'push.' }, lastError: { not: null } }, orderBy: { runAt: 'desc' }, take: 3, select: { type: true, status: true, lastError: true } })
  const clean = (e: string | null) => (e ?? '').replace(/Expo\w*PushToken\[[^\]]*\]/g, '(phone)').slice(0, 200)
  console.log(`[push] phones connected: ${phones.map((p) => `${p._count} ${p.platform}, last seen ${p._max.updatedAt?.toISOString()}`).join('; ') || 'none'}`); for (const d of last) console.log(`[push] ${d.updatedAt.toISOString()} ${d.notification.type} ${d.status} ${clean(d.error)}`)
  const staff = await db.user.count({ where: { status: 'ACTIVE', adminRoleId: { not: null } } }), reach = await db.user.count({ where: { status: 'ACTIVE', adminRoleId: { not: null }, pushTokens: { some: {} } } }); console.log(`[push] phones without an account: ${await db.guestPhone.count()}; members: ${await db.user.count({ where: { status: 'ACTIVE' } })}`); console.log(`[push] staff: ${staff}, with a phone connected: ${reach}`)
  const codes = await db.otpEvent.groupBy({ by: ['event'], where: { createdAt: { gt: new Date(Date.now() - 3 * 86400_000) } }, _count: true }), bad = await db.otpEvent.findMany({ where: { event: { notIn: ['SENT', 'VERIFIED', 'DELIVERED'] }, createdAt: { gt: new Date(Date.now() - 3 * 86400_000) } }, orderBy: { createdAt: 'desc' }, take: 12, select: { createdAt: true, event: true, detail: true } }); console.log(`[codes] last 3 days: ${codes.map((c) => `${c.event} ${c._count}`).join(', ') || 'none asked for'}`); for (const b of bad) console.log(`[codes] ${b.createdAt.toISOString()} ${b.event} ${(b.detail ?? '').replace(/[\w.+-]+@[\w.-]+/g, '(email)').replace(/\d{8,}/g, '(number)').slice(0, 200)}`)
  for (const j of stuck) console.log(`[push] ${j.type} ${j.status} ${clean(j.lastError)}`)
}
