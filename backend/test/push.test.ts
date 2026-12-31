import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, close, db, reset, staff, user } from './helpers.ts'
import { burst, handlers, lockConnection, workInside } from '../src/jobs.ts'
import { announce } from '../src/modules/announce.ts'
import { notify } from '../src/lib/notify.ts'
import { pushReport } from '../src/lib/push.ts'
import { runNext } from '../src/lib/queue.ts'
const real = globalThis.fetch, sent: any[] = []; let ticket: any = { status: 'ok', id: 'T1' }, receipt: any = { status: 'ok' }
before(async () => { await reset(); globalThis.fetch = (async (u: any, o: any) => { const url = String(u); if (!url.startsWith('https://exp.host/')) return real(u, o); const b = JSON.parse(o.body); if (url.endsWith('/send')) { sent.push(b); return Response.json({ data: ticket }) } return Response.json({ data: { [b.ids[0]]: receipt } }) }) as any })
after(async () => { globalThis.fetch = real; await close() })
const work = async () => { while (await runNext(handlers)) { /* all */ } }, later = () => db.backgroundJob.updateMany({ where: { type: 'push.receipt', status: 'QUEUED' }, data: { runAt: new Date(0) } }), T = 'ExponentPushToken[abc]'
test('turning alerts on sends one to that phone, and an event reaches it', async () => {
  const u = await user('Phone Owner'); assert.equal((await call('POST', '/me/push-tokens', { token: T, platform: 'android' }, u)).status, 204); await work()
  assert.equal(sent.length, 1); assert.equal(sent[0].to, T); assert.equal(sent[0].channelId, 'alerts'); assert.match(sent[0].title, /alerts are on/)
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
test('notices go to the bell and the phone; email is only for payment receipts', async () => {
  /* No mail server in tests: a row for the email channel shows that an email was due. */
  const due = async () => (await db.notificationDelivery.findMany({ where: { channel: 'email' }, include: { notification: true }, orderBy: { notification: { createdAt: 'asc' } } })).map((d) => d.notification.title)
  const u = await user('Mail Owner'); await db.user.update({ where: { id: u.id }, data: { email: 'phone@example.com', emailVerifiedAt: new Date() } }); await db.pushToken.deleteMany(); await db.backgroundJob.deleteMany(); ticket = { status: 'ok', id: 'T5' }; receipt = { status: 'ok' }
  const tell = async (title: string, type: any = 'LEAD') => { await notify({ userId: u.id, type, title, body: 'x' }); await work(); await later(); await work() }
  await tell('No app'); await tell('Staff', 'SYSTEM'); assert.deepEqual(await due(), []); assert.equal((await call('GET', '/me/notifications', undefined, u)).body.length, 2)
  const n = sent.length; await call('POST', '/me/push-tokens', { token: T, platform: 'android', quiet: true }, u); await work(); assert.equal(sent.length, n + 1); await call('POST', '/me/push-tokens', { token: T, platform: 'android', quiet: true }, u); await work(); assert.equal(sent.length, n + 1)
  await tell('Has app'); assert.equal(sent.at(-1).title, 'Has app'); await tell('Receipt', 'PAYMENT'); assert.deepEqual(await due(), ['Receipt'])
  receipt = { status: 'error', message: 'Bad key', details: { error: 'InvalidCredentials' } }; const m = sent.length; await tell('Lost'); assert.deepEqual(await due(), ['Receipt']); assert.equal(sent.length, m + 1)
  ticket = { status: 'error', details: { error: 'DeviceNotRegistered' } } as any; await tell('Removed'); assert.deepEqual(await due(), ['Receipt']); assert.equal(await db.pushToken.count(), 0)
  ticket = { status: 'ok', id: 'T6' }; receipt = { status: 'ok' }; await call('POST', '/me/push-tokens', { token: T, platform: 'android' }, u); assert.equal((await call('POST', '/me/push-tokens/remove', { token: T }, u)).status, 204); assert.equal(await db.pushToken.count(), 0)
  assert.equal((await call('POST', '/me/push-tokens/problem', { why: 'No permission', build: '10' }, u)).status, 204); assert.equal((await call('POST', '/me/push-tokens/problem', { why: 'x' })).status, 401)
})
test('everyone hears about a new job once, except its owner and people who switched it off', async () => {
  const boss = await user('Job Owner'), a = await user('Student One'), b = await user('Student Two'), cat = await db.category.findFirstOrThrow({ where: { slug: 'jobs' } }), t0 = new Date(), at = (s: number) => new Date(t0.getTime() + s * 1000)
  const job = (title: string, s: number) => db.listing.create({ data: { title, slug: title.toLowerCase().replace(/ /g, '-'), description: title, module: 'JOB', categoryId: cat.id, ownerId: boss.id, status: 'PUBLISHED', publishedAt: at(s), job: { create: { company: 'Lakshmi Traders' } } } })
  const got = async (id: string) => (await db.notification.findMany({ where: { userId: id, type: 'NEW_JOB' }, orderBy: { createdAt: 'asc' } })).map((x) => x.title)
  await job('Old one', -50); await announce(t0); assert.deepEqual(await got(a.id), [])
  await call('PUT', '/me/notification-preferences', { type: 'NEW_JOB', push: false, email: true }, b); await db.pushToken.create({ data: { token: T, userId: a.id, platform: 'android' } }); ticket = { status: 'ok', id: 'T9' }; receipt = { status: 'ok' }
  await job('Shop helper', 5); await announce(at(10)); await announce(at(20)); await work(); assert.deepEqual(await got(a.id), ['New job: Shop helper']); assert.deepEqual(await got(b.id), []); assert.deepEqual(await got(boss.id), []); const p = sent.at(-1); assert.equal(p.title, 'New job: Shop helper'); assert.equal(p.data.link, '/listing/shop-helper/')
  await job('Driver', 25); await job('Cook', 26); await announce(at(30)); assert.equal((await got(a.id)).at(-1), '2 new jobs in Kakinada')
  await job('Tailor', 31); await Promise.all([announce(at(32)), announce(at(33)), announce(at(33))]); await announce(at(34)); assert.equal((await got(a.id)).length, 3)
  /* Renewed: not news again. */
  await db.listing.updateMany({ where: { title: 'Shop helper' }, data: { publishedAt: at(35) } }); await announce(at(40)); assert.equal((await got(a.id)).length, 3); assert.equal(await db.notificationDelivery.count({ where: { channel: 'email', notification: { type: 'NEW_JOB' } } }), 0)
})
test('homes, shops, events and diaries are told as well, apart from jobs', async () => {
  const a = await user('Reader One'), boss = await staff(), t0 = new Date(Date.now() + 100_000), at = (s: number) => new Date(t0.getTime() + s * 1000), cat = await db.category.findFirstOrThrow({ where: { module: 'PROPERTY_RENT' } }), got = async () => (await db.notification.findMany({ where: { userId: a.id, type: 'NEW_POST' }, orderBy: { createdAt: 'asc' } })).map((x) => `${x.title}|${x.link}`)
  await announce(t0); await db.listing.create({ data: { title: '2 BHK near beach', slug: 'beach-2bhk', description: 'x', module: 'PROPERTY_RENT', categoryId: cat.id, ownerId: boss.id, status: 'PUBLISHED', publishedAt: at(5) } }); await announce(at(10)); assert.deepEqual(await got(), ['New for rent: 2 BHK near beach|/listing/beach-2bhk/']); assert.equal(await db.notification.count({ where: { userId: boss.id, type: 'NEW_POST' } }), 1)
  await db.diaryPost.create({ data: { title: 'Beach morning', slug: 'beach-morning', category: 'highlights', authorId: boss.id, published: true, publishedAt: at(15) } }); await announce(at(20)); await announce(at(30)); assert.equal((await got()).at(-1), 'HK Diaries: Beach morning|/diaries/beach-morning/'); assert.equal((await got()).length, 2); assert.equal(await db.notificationDelivery.count({ where: { channel: 'email', notification: { type: 'NEW_POST' } } }), 0)
})
test('staff hear at once about something that waits for approval', async () => {
  const boss = await staff(), poster = await user('New Poster'), cat = await db.category.findFirstOrThrow({ where: { slug: 'jobs' } })
  const r = await call('POST', '/me/listings', { categoryId: cat.id, title: 'Tea stall helper', description: 'Morning work at a tea stall near the bus stand.', phone: '9876543210', job: { company: 'Tea Stall' } }, poster); assert.equal(r.status, 201)
  const n = await db.notification.findMany({ where: { userId: boss.id, title: { contains: 'to check' } } }); assert.equal(n.length, 1); assert.equal(n[0].title, 'New job to check: Tea stall helper'); assert.match(n[0].body, /^New Poster sent JOB-\d+\./); assert.match(n[0].link!, /\/listings\?q=JOB-\d+$/); assert.equal(await db.notification.count({ where: { userId: poster.id } }), 0); await pushReport()
})
test('a phone without an account hears of new posts, once, and becomes the member’s phone at sign-in', async () => {
  const G = 'ExponentPushToken[guest_phone_1]', boss = await staff(), cat = await db.category.findFirstOrThrow({ where: { slug: 'jobs' } }), t0 = new Date(Date.now() + 300_000), at = (s: number) => new Date(t0.getTime() + s * 1000); ticket = { status: 'ok', id: 'TG' }; receipt = { status: 'ok' }
  assert.equal((await call('POST', '/push-tokens', { token: 'nonsense', platform: 'android' })).status, 422); assert.equal((await call('POST', '/push-tokens', { token: G, platform: 'android' })).status, 204); await db.pushToken.deleteMany(); await announce(t0); await work(); const sentTo = () => (sent as any[]).flat().filter((x) => x.to === G)
  sent.length = 0; const real2 = globalThis.fetch; globalThis.fetch = (async (u: any, o: any) => { if (String(u).endsWith('/push/send') && Array.isArray(JSON.parse(o.body))) { const b = JSON.parse(o.body); sent.push(...b); return Response.json({ data: b.map(() => ticket) }) } return real2(u, o) }) as any
  await db.listing.create({ data: { title: 'Night guard', slug: 'night-guard', description: 'x', module: 'JOB', categoryId: cat.id, ownerId: boss.id, status: 'PUBLISHED', publishedAt: at(5), job: { create: { company: 'Port' } } } }); await announce(at(10)); await announce(at(20)); await work(); assert.equal(sentTo().length, 1); assert.equal(sentTo()[0].title, 'New job: Night guard'); assert.equal(sentTo()[0].data.link, '/listing/night-guard/')
  const u = await user('New Member'); await call('POST', '/me/push-tokens', { token: G, platform: 'android', quiet: true }, u); assert.equal(await db.guestPhone.count(), 0); assert.equal((await db.pushToken.findUniqueOrThrow({ where: { token: G } })).userId, u.id)
  await call('POST', '/push-tokens', { token: G, platform: 'android' }); assert.equal(await db.pushToken.count(), 0); ticket = { status: 'error', details: { error: 'DeviceNotRegistered' } } as any
  await db.listing.create({ data: { title: 'Day guard', slug: 'day-guard', description: 'x', module: 'JOB', categoryId: cat.id, ownerId: boss.id, status: 'PUBLISHED', publishedAt: at(25), job: { create: { company: 'Port' } } } }); await announce(at(30)); await work(); assert.equal(await db.guestPhone.count(), 0); globalThis.fetch = real2
})
