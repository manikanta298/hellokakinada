import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { call, close, db, newMobile, otp, outbox, pt, reset, skipCooldown, staff, user } from './helpers.ts'
const { googleVerifier } = await import('../src/modules/auth.ts')
before(reset); after(close)
test('registration is impossible without a verified mobile OTP', async () => {
  const b = { name: 'No Otp', password: 'a-good-password', profileTypeId: await pt('student'), terms: true }
  assert.equal((await call('POST', '/auth/register', b)).status, 422)
  assert.equal((await call('POST', '/auth/register', { ...b, ticket: 'made-up' })).body.error.code, 'MOBILE_NOT_VERIFIED')
  const m = newMobile(), a = await call('POST', '/auth/otp/request', { mobile: m, purpose: 'REGISTER' })
  assert.equal((await call('POST', '/auth/register', { ...b, ticket: a.body.challengeId })).body.error.code, 'MOBILE_NOT_VERIFIED', 'a requested code is not a verified one')
  await skipCooldown(); assert.equal((await call('POST', '/auth/register', { ...b, ticket: await otp(newMobile(), 'LINK_MOBILE') })).body.error.code, 'MOBILE_NOT_VERIFIED', 'a ticket for another purpose is refused')
})
test('a ticket works once and one mobile makes one account', async () => {
  const m = newMobile(), ticket = await otp(m, 'REGISTER'), b = { ticket, name: 'Once Only', password: 'a-good-password', profileTypeId: await pt('student'), terms: true }
  assert.equal((await call('POST', '/auth/register', b)).status, 201); assert.notEqual((await call('POST', '/auth/register', b)).status, 201)
  await skipCooldown(); assert.equal((await call('POST', '/auth/register', { ...b, ticket: await otp('0' + m.slice(3), 'REGISTER') })).body.error.code, 'ACCOUNT_EXISTS')
})
test('two sign-ups racing on one ticket create one account', async () => {
  const b = { ticket: await otp(newMobile(), 'REGISTER'), name: 'Racer', password: 'a-good-password', profileTypeId: await pt('student'), terms: true }
  const r = await Promise.all([1, 2, 3].map(() => call('POST', '/auth/register', b))); assert.equal(r.filter((x) => x.status === 201).length, 1)
})
test('OTP: wrong codes run out, cooldown and expiry hold, nothing is stored in plain text', async () => {
  const m = newMobile(), a = await call('POST', '/auth/otp/request', { mobile: m, purpose: 'REGISTER' }), code = outbox.at(-1)!.code, wrong = code === '000000' ? '000001' : '000000'
  assert.equal(a.body.devCode, undefined); const row = await db.otpChallenge.findUniqueOrThrow({ where: { id: a.body.challengeId } }); assert.ok(!JSON.stringify(row).includes(code))
  assert.equal((await call('POST', '/auth/otp/request', { mobile: m, purpose: 'REGISTER' })).body.error.code, 'OTP_COOLDOWN')
  await Promise.all(Array.from({ length: 12 }, () => call('POST', '/auth/otp/verify', { challengeId: a.body.challengeId, code: wrong })))
  assert.equal((await db.otpChallenge.findUniqueOrThrow({ where: { id: row.id } })).attempts, 5); assert.equal((await call('POST', '/auth/otp/verify', { challengeId: a.body.challengeId, code })).body.error.code, 'OTP_EXPIRED', 'even the right code fails after five wrong ones')
  await skipCooldown(); const c = await call('POST', '/auth/otp/request', { mobile: m, purpose: 'REGISTER' }); await db.otpChallenge.update({ where: { id: c.body.challengeId }, data: { expiresAt: new Date(Date.now() - 1) } })
  assert.equal((await call('POST', '/auth/otp/verify', { challengeId: c.body.challengeId, code: outbox.at(-1)!.code })).body.error.code, 'OTP_EXPIRED')
})
test('OTP: a number has an hourly limit', async () => { const m = newMobile(); await db.rateLimit.deleteMany(); let last = 0; for (let i = 0; i < 6; i++) { last = (await call('POST', '/auth/otp/request', { mobile: m, purpose: 'REGISTER' })).status; await db.otpChallenge.updateMany({ data: { createdAt: new Date(Date.now() - 7200_000) } }) } assert.equal(last, 429); await db.rateLimit.deleteMany() })
test('sign-in codes do not reveal who has an account', async () => { const n = outbox.length, r = await call('POST', '/auth/otp/request', { mobile: newMobile(), purpose: 'LOGIN' }); assert.equal(r.status, 200); assert.deepEqual(Object.keys(r.body).sort(), ['challengeId', 'channel', 'expiresInSec', 'resendInSec']); assert.equal(outbox.length, n) })
test('password, OTP sign-in and reset', async () => {
  const u = await user('Login User'); assert.equal((await call('POST', '/auth/login', { identifier: u.mobile.slice(3), password: 'a-good-password' })).status, 200); assert.equal((await call('POST', '/auth/login', { identifier: u.mobile, password: 'wrong-password' })).status, 401)
  assert.ok((await call('POST', '/auth/login/otp', { ticket: await otp(u.mobile, 'LOGIN') })).body.token)
  assert.equal((await call('POST', '/auth/password/reset', { ticket: await otp(u.mobile, 'RESET_PASSWORD'), password: 'another-password' })).status, 204)
  assert.equal((await call('GET', '/me', undefined, { token: u.token })).status, 401, 'a reset signs out every device'); assert.equal((await call('POST', '/auth/login', { identifier: u.mobile, password: 'another-password' })).status, 200)
})
test('one person can hold several roles in one account', async () => {
  const u = await user(); const r = await call('PATCH', '/me', { extraProfileTypeIds: [await pt('property-owner'), await pt('real-estate-agent-mediator')] }, { token: u.token }); assert.equal(r.status, 200); assert.equal(r.body.primaryProfileType.key, 'business-owner'); assert.equal(r.body.extraProfileTypes.length, 2); assert.equal(await db.user.count({ where: { mobile: u.mobile } }), 1)
})
test('older WordPress accounts keep their password but must verify a mobile', async () => {
  const A = './0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'; let h = createHash('md5').update('saltsaltold-password').digest(); for (let i = 0; i < 8192; i++) h = createHash('md5').update(h).update('old-password').digest()
  let e = '', i = 0; do { let v = h[i++]; e += A[v & 63]; if (i < 16) v |= h[i] << 8; e += A[(v >> 6) & 63]; if (i++ >= 16) break; if (i < 16) v |= h[i] << 16; e += A[(v >> 12) & 63]; if (i++ >= 16) break; e += A[(v >> 18) & 63] } while (i < 16)
  const { createHmac } = await import('node:crypto'), wp = '$wp' + bcrypt.hashSync(createHmac('sha384', 'wp-sha384').update('old-password').digest('base64'), 4)
  for (const [k, passwordHash] of [['a', '$P$B' + 'saltsalt' + e], ['b', wp]]) {
    const u = await db.user.create({ data: { name: 'Old', email: `${k}@example.com`, passwordHash, slug: 'old-' + k } }), r = await call('POST', '/auth/login', { identifier: `${k}@example.com`, password: 'old-password' })
    assert.equal(r.body.mobileVerificationRequired, true, k); assert.equal(r.body.token, undefined); const m = newMobile(), d = await call('POST', '/auth/link-mobile', { linkTicket: r.body.linkTicket, ticket: await otp(m, 'LINK_MOBILE') }); assert.equal(d.status, 200); assert.equal(d.body.user.mobile, m); assert.match((await db.user.findUniqueOrThrow({ where: { id: u.id } })).passwordHash!, /^scrypt/)
  }
})
test('Google sign-in still needs a mobile OTP and never captures an unproven email', async () => {
  googleVerifier.verify = async (t) => JSON.parse(t); const g = (o: object) => call('POST', '/auth/google', { idToken: JSON.stringify({ sub: 'g1', email: 'new@example.com', emailVerified: true, name: 'G', ...o }) })
  const a = await g({}); assert.equal(a.body.registrationRequired, true); assert.equal(a.body.token, undefined)
  const b = { googleTicket: a.body.googleTicket, name: 'Google User', profileTypeId: await pt('student'), terms: true }; assert.equal((await call('POST', '/auth/register', { ...b, ticket: 'none' })).body.error.code, 'MOBILE_NOT_VERIFIED'); assert.equal((await call('POST', '/auth/register', { ...b, ticket: await otp(newMobile(), 'REGISTER') })).status, 201); assert.ok((await g({})).body.token)
  await db.user.create({ data: { name: 'Squatter', email: 'victim@example.com', slug: 'squatter' } }); assert.equal((await g({ sub: 'g2', email: 'victim@example.com' })).body.error.code, 'LINK_REQUIRED')
})
test('cookies: httpOnly, and a change from another website is refused', async () => {
  const u = await user(), r = await call('POST', '/auth/login', { identifier: u.mobile, password: 'a-good-password' }, { headers: { 'x-client': 'web' } }); assert.equal(r.body.token, undefined); const c = r.headers.get('set-cookie')!; assert.match(c, /HttpOnly/); const cookie = c.split(';')[0]
  assert.equal((await call('GET', '/me', undefined, { cookie })).status, 200); assert.equal((await call('PATCH', '/me', { name: 'Hacked' }, { cookie, origin: 'https://evil.example' })).body.error.code, 'BAD_ORIGIN'); assert.equal((await call('PATCH', '/me', { name: 'Fine Name' }, { cookie, origin: 'http://localhost:3000' })).status, 200)
})
test('admin: password and OTP are both needed, and roles limit what staff can do', async () => {
  const u = await user(); assert.equal((await call('GET', '/admin/users', undefined, { token: u.token })).status, 401); assert.equal((await call('POST', '/admin/auth/login', { identifier: u.mobile, password: 'a-good-password' })).status, 401)
  const mod = await staff('Moderator'); assert.equal((await call('GET', '/admin/listings', undefined, mod)).status, 200); assert.equal((await call('GET', '/admin/payments', undefined, mod)).status, 403); assert.equal((await call('PUT', '/admin/settings/otp', { maxAttempts: 9 }, mod)).status, 403)
  const own = await staff('Owner'); assert.equal((await call('GET', '/admin/payments', undefined, own)).status, 200)
  assert.equal((await call('POST', `/admin/users/${own.id}/role`, { roleId: null }, own)).body.error.code, 'LAST_OWNER')
  await call('POST', `/admin/users/${u.id}/status`, { status: 'SUSPENDED' }, own); assert.equal((await call('GET', '/me', undefined, { token: u.token })).status, 401); assert.ok(await db.auditLog.findFirst({ where: { action: 'user.status', entityId: u.id } }))
})
test('deleting an account removes personal details', async () => { const u = await user('Leaving'); assert.equal((await call('DELETE', '/me', { confirm: 'DELETE' }, { token: u.token })).status, 204); const x = await db.user.findUniqueOrThrow({ where: { id: u.id } }); assert.equal(x.mobile, null); assert.equal(x.name, 'Deleted user') })
