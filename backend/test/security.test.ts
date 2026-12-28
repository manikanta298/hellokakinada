import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { base, call, close, db, reset, skipCooldown, staff, user, outbox } from './helpers.ts'
const { app } = await import('../src/app.ts'), { alerts, shutOut } = await import('../src/lib/guard.ts'), root = base.replace('/v1', '')
const wait = async (f: () => any) => { for (let i = 0; i < 60; i++) { if (await f()) return; await new Promise((r) => setTimeout(r, 50)) } assert.fail('waited too long') }
const from = (ip: string, path: string, o: RequestInit = {}) => fetch(root + path, { ...o, headers: { 'x-forwarded-for': ip, ...(o.body ? { 'content-type': 'application/json' } : {}), ...o.headers } })
let boss: any
before(async () => { await reset(); app.set('trust proxy', 1); boss = await staff() }); after(close)
test('attack tools find nothing, are written down, and are shut out when that is on', async () => {
  await db.setting.create({ data: { key: 'security', value: { autoBlock: false } } })
  for (const p of ['/.env', '/wp-login.php', '/.git/config', '/phpmyadmin/', '/media/..%2f..%2f.env', '/v1/listings/..%2f..%2fetc%2fpasswd']) assert.equal((await from('203.0.113.9', p)).status, 404, p)
  await wait(async () => (await db.securityEvent.count({ where: { kind: 'PROBE', ip: '203.0.113.9' } })) >= 6); assert.equal(await db.blockedIp.count(), 0, 'nobody is shut out while the setting is off')
  await db.setting.update({ where: { key: 'security' }, data: { value: { autoBlock: true } } }); for (let i = 0; i < 5; i++) await from('203.0.113.10', '/.env'); await wait(() => db.blockedIp.count()); assert.equal((await from('203.0.113.10', '/v1/meta')).status, 403); assert.equal((await from('203.0.113.11', '/v1/meta')).status, 200, 'others are not touched'); await wait(() => alerts.some((a) => a.subject.includes('shut out')))
  assert.equal((await from('203.0.113.11', '/v1/listings/pma-wp-login-sql')).status, 404); assert.equal(await db.securityEvent.count({ where: { ip: '203.0.113.11' } }), 0, 'ordinary words in a listing address raise nothing')
  const u = await user('Neighbour'); await db.session.updateMany({ where: { userId: u.id }, data: { ip: '203.0.113.50' } }); assert.equal(await shutOut('203.0.113.50', 'x'), false, 'an address with a signed-in member is never shut out by itself'); assert.equal(await shutOut('127.0.0.1', 'x', 1, true), false)
})
test('the owner hears of admin password guessing, a known password with a wrong code, and a new device', async () => {
  await skipCooldown(); const m = (await db.user.findFirstOrThrow({ where: { adminRoleId: { not: null } } })), j = (o: object) => ({ method: 'POST', body: JSON.stringify(o) }), tell = (w: string) => alerts.filter((a) => a.subject.includes(w)).length
  for (let i = 0; i < 6; i++) await from('198.51.100.7', '/v1/admin/auth/login', j({ identifier: m.mobile, password: 'wrong' })); await wait(() => tell('Wrong password (admin')); assert.equal(tell('Wrong password (admin'), 1, 'one mail, not one for each try'); assert.doesNotMatch(alerts.map((a) => a.text).join(), /wrong'/)
  await skipCooldown(); const c = await from('198.51.100.8', '/v1/admin/auth/login', j({ identifier: m.mobile, password: 'a-good-password' })); assert.equal(c.status, 200)
  const ch: any = await c.json(), code = outbox.at(-1)!.code, wrong = code === '000000' ? '111111' : '000000'; for (let i = 0; i < 3; i++) await from('198.51.100.8', '/v1/admin/auth/verify', j({ challengeId: ch.challengeId, code: wrong })); await wait(() => tell('wrong code'))
  const ok = await from('198.51.100.8', '/v1/admin/auth/verify', j({ challengeId: ch.challengeId, code })); assert.equal(ok.status, 204); await wait(() => tell('new device')); const mark = ok.headers.getSetCookie().find((x) => x.startsWith('hk_device'))!; assert.match(mark, /HttpOnly/i)
  await skipCooldown(); const n = tell('new device'), again: any = await (await from('198.51.100.8', '/v1/admin/auth/login', j({ identifier: m.mobile, password: 'a-good-password' }))).json(); await from('198.51.100.8', '/v1/admin/auth/verify', { ...j({ challengeId: again.challengeId, code: outbox.at(-1)!.code }), headers: { cookie: mark.split(';')[0] } }); await new Promise((r) => setTimeout(r, 300)); assert.equal(tell('new device'), n, 'the same browser raises no second alarm')
})
test('important changes and forged messages raise an alert', async () => {
  const before = alerts.length; assert.equal((await call('PUT', '/admin/settings/site', { supportEmail: 'help@example.com' }, boss)).status < 300, true); await wait(() => alerts.length > before); assert.match(alerts.at(-1)!.text, /Settings were changed by/); assert.doesNotMatch(alerts.at(-1)!.text, /help@example/)
  for (let i = 0; i < 5; i++) await call('POST', '/webhooks/payments', { x: 1 }, { headers: { 'x-razorpay-signature': 'forged' } }); await wait(() => alerts.some((a) => a.subject.includes('Forged')))
})
test('a flood is slowed, and an attacker cannot fill the database', async () => {
  let r; for (let i = 0; i < 3010; i += 70) r = (await Promise.all(Array.from({ length: 70 }, () => from('198.51.100.200', '/v1/my-address')))).at(-1)!; assert.equal(r!.status, 429); assert.equal((await from('198.51.100.201', '/v1/my-address')).status, 200)
  for (let i = 0; i < 40; i++) await from('198.51.100.202', '/.env'); await new Promise((r) => setTimeout(r, 300)); assert.ok((await db.securityEvent.count({ where: { ip: '198.51.100.202' } })) <= 30)
})
test('emergency: look-only and signing out staff', async () => {
  await skipCooldown(); const other = await staff('Moderator'), u = await user('Reader'); assert.equal((await call('POST', '/admin/security/look-only', { on: true }, u)).status, 401); assert.equal((await call('POST', '/admin/security/look-only', { on: true }, other)).status, 403)
  assert.equal((await call('POST', '/admin/security/look-only', { on: true }, boss)).status, 204); assert.equal((await call('POST', '/auth/login', { identifier: 'a@b.co', password: 'x' })).body.error.code, 'LOOK_ONLY'); assert.equal((await call('GET', '/meta')).status, 200); assert.equal((await call('GET', '/admin/security', undefined, boss)).body.lookOnly, true); await call('POST', '/admin/security/look-only', { on: false }, boss); assert.equal((await call('POST', '/auth/login', { identifier: 'a@b.co', password: 'x' })).status, 401)
  assert.ok((await call('POST', '/admin/security/sign-out-staff', {}, boss)).body.signedOut >= 1); assert.equal((await call('GET', '/admin/auth/me', undefined, other)).status, 401); assert.equal((await call('GET', '/admin/auth/me', undefined, boss)).status, 200); assert.equal((await call('GET', '/me', undefined, u)).status, 200, 'members stay signed in')
  assert.equal((await call('POST', '/admin/security/block', { ip: 'abc' }, boss)).status, 422); assert.equal((await call('POST', '/admin/security/block', { ip: '192.0.2.4', hours: 2 }, boss)).status, 204); assert.equal((await from('192.0.2.4', '/v1/meta')).status, 403); await call('POST', '/admin/security/unblock', { ip: '192.0.2.4' }, boss); assert.equal((await from('192.0.2.4', '/v1/meta')).status, 200)
})
test('an idle admin panel signs itself out, and easy passwords are refused', async () => {
  await db.session.updateMany({ where: { kind: 'ADMIN' }, data: { lastSeenAt: new Date(Date.now() - 3 * 3600_000) } }); assert.equal((await call('GET', '/admin/auth/me', undefined, boss)).status, 401)
  const { Password } = await import('../src/modules/auth.ts'); for (const p of ['12345678', 'password123', 'Kakinada@123', 'aaaaaaaaaa', 'qwerty12']) assert.equal(Password.safeParse(p).success, false, p); for (const p of ['blue-boat-at-dawn', 'Tr4in!Uppada', 'a-good-password']) assert.equal(Password.safeParse(p).success, true, p)
})
