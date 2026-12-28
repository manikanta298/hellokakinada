import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, close, db, reset, user } from './helpers.ts'
import { burst, handlers, lockConnection, workInside } from '../src/jobs.ts'
import { notify } from '../src/lib/notify.ts'
import { runNext } from '../src/lib/queue.ts'
const real = globalThis.fetch, sent: any[] = []; let ticket: any = { status: 'ok', id: 'T1' }, receipt: any = { status: 'ok' }
before(async () => { await reset(); globalThis.fetch = (async (u: any, o: any) => { const url = String(u); if (!url.startsWith('https://exp.host/')) return real(u, o); const b = JSON.parse(o.body); if (url.endsWith('/send')) { sent.push(b); return Response.json({ data: ticket }) } return Response.json({ data: { [b.ids[0]]: receipt } }) }) as any })
after(async () => { globalThis.fetch = real; await close() })
const work = async () => { while (await runNext(handlers)) { /* all */ } }, later = () => db.backgroundJob.updateMany({ where: { type: 'push.receipt', status: 'QUEUED' }, data: { runAt: new Date(0) } }), T = 'ExponentPushToken[abc]'
test('turning alerts on sends one to that phone, and an event reaches it', async () => {
  const u = await user('Phone Owner'); assert.equal((await call('POST', '/me/push-tokens', { token: T, platform: 'android' }, u)).status, 204); await work()
  assert.equal(sent.length, 1); assert.equal(sent[0].to, T); assert.equal(sent[0].channelId, 'default'); assert.match(sent[0].title, /alerts are on/)
  await notify({ userId: u.id, type: 'LEAD', title: 'New enquiry', body: 'Someone asked.', link: '/dashboard/leads/' }); await work(); assert.equal(sent.at(-1).title, 'New enquiry'); assert.equal(sent.at(-1).data.link, '/dashboard/leads/')
  await later(); await work(); assert.equal((await db.notificationDelivery.findFirstOrThrow({ where: { channel: 'push' } })).status, 'SENT')
})
test('a refusal by Google is written down, and a phone without the app is forgotten', async () => {
  const u = await db.user.findFirstOrThrow({ where: { name: 'Phone Owner' } }); receipt = { status: 'error', message: 'Bad key', details: { error: 'InvalidCredentials' } }
  await notify({ userId: u.id, type: 'LEAD', title: 'Second', body: 'x' }); await work(); await later(); await work()
  const d = await db.notificationDelivery.findFirstOrThrow({ where: { channel: 'push', notification: { title: 'Second' } } }); assert.equal(d.status, 'FAILED'); assert.match(d.error!, /InvalidCredentials/); assert.equal(await db.pushToken.count(), 1)
  receipt = { status: 'error', details: { error: 'DeviceNotRegistered' } }; await notify({ userId: u.id, type: 'LEAD', title: 'Third', body: 'x' }); await work(); await later(); await work(); assert.equal(await db.pushToken.count(), 0)
})
test('the API sends waiting messages by itself, without cron or a worker', async () => {
  ticket = { status: 'ok', id: 'T2' }; receipt = { status: 'ok' }; const u = await db.user.findFirstOrThrow({ where: { name: 'Phone Owner' } }); await db.pushToken.create({ data: { token: T, userId: u.id, platform: 'android' } })
  const stop = workInside(); try { await notify({ userId: u.id, type: 'LEAD', title: 'By itself', body: 'x' }); for (let i = 0; i < 40 && sent.at(-1).title !== 'By itself'; i++) await new Promise((r) => setTimeout(r, 250)); assert.equal(sent.at(-1).title, 'By itself') } finally { stop() }
})
test('a database that closes a quiet connection does not stop the server, and a small question keeps it open', async () => {
  const kept = await lockConnection(); await kept.query('SET SESSION wait_timeout = 7'); await new Promise((r) => setTimeout(r, 9000)); assert.equal(Number((await kept.query('SELECT 1 x'))[0].x), 1)
  const [{ id }] = await kept.query('SELECT CONNECTION_ID() id'); await db.$executeRawUnsafe(`KILL ${Number(id)}`); await new Promise((r) => setTimeout(r, 500)); assert.equal((await burst(2000)).ran, true)
})
