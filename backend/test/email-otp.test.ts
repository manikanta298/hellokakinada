import { after, afterEach, before, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, close, db, newMobile, outbox, pt, reset, skipCooldown, staff } from './helpers.ts'
const { env } = await import('../src/config.ts')
const mode = (m: string) => { (env as any).OTP_PROVIDER = m }
before(reset); after(close); beforeEach(async () => { mode('email'); await skipCooldown() }); afterEach(() => mode('console'))
let n = 0; const newEmail = () => `person${++n}@example.com`
async function ticket(body: object) { const a = await call('POST', '/auth/otp/request', body); assert.equal(a.status, 200, JSON.stringify(a.body)); const v = await call('POST', '/auth/otp/verify', { challengeId: a.body.challengeId, code: outbox.at(-1)!.code }); assert.equal(v.status, 200); return v.body as { ticket: string; accountExists: boolean } }
async function join(mobile = newMobile(), email = newEmail()) { const t = await ticket({ mobile, email, purpose: 'REGISTER' }), r = await call('POST', '/auth/register', { ticket: t.ticket, name: 'Mail User', password: 'a-good-password', profileTypeId: await pt('student'), terms: true }); assert.equal(r.status, 201, JSON.stringify(r.body)); return { id: r.body.user.id as string, token: r.body.token as string, mobile, email, me: r.body.user } }
const pw = 'a-good-password'
test('register by email: both details are needed, the email is proven and the mobile is not', async () => {
  assert.equal((await call('GET', '/auth/options')).body.channel, 'email')
  assert.ok((await call('POST', '/auth/otp/request', { mobile: newMobile(), purpose: 'REGISTER' })).body.error.details.fields.email); assert.ok((await call('POST', '/auth/otp/request', { email: newEmail(), purpose: 'REGISTER' })).body.error.details.fields.mobile)
  const u = await join(); assert.equal(outbox.at(-1)!.email, u.email); assert.equal(u.me.emailVerified, true); assert.equal(u.me.mobileVerified, false); assert.equal(u.me.mobile, u.mobile)
  assert.equal((await call('POST', '/auth/login', { identifier: u.mobile, password: pw })).status, 200)
  assert.equal(await db.waContact.count({ where: { userId: u.id } }), 0, 'an unproven number never becomes a WhatsApp contact')
  assert.equal((await call('PUT', '/me/whatsapp', { choices: [{ category: 'JOBS', granted: true }] }, { token: u.token })).body.error.code, 'NO_MOBILE')
})
test('a used mobile or email cannot open a second account', async () => {
  const u = await join(); await skipCooldown(); assert.equal((await ticket({ mobile: u.mobile, email: newEmail(), purpose: 'REGISTER' })).accountExists, true); await skipCooldown()
  const t = await ticket({ mobile: newMobile(), email: u.email, purpose: 'REGISTER' }); assert.equal(t.accountExists, true)
  assert.equal((await call('POST', '/auth/register', { ticket: t.ticket, name: 'Second', password: pw, profileTypeId: await pt('student'), terms: true })).body.error.code, 'ACCOUNT_EXISTS')
})
test('sign in and reset by email code, by mobile or address, without revealing accounts', async () => {
  const u = await join()
  for (const identifier of [u.mobile.slice(3), u.email.toUpperCase()]) { await skipCooldown(); assert.equal((await call('POST', '/auth/login/otp', { ticket: (await ticket({ identifier, purpose: 'LOGIN' })).ticket })).body.user.id, u.id); assert.equal(outbox.at(-1)!.email, u.email) }
  await skipCooldown(); const known = await call('POST', '/auth/otp/request', { identifier: u.email, purpose: 'LOGIN' }), sent = outbox.length, none = await call('POST', '/auth/otp/request', { identifier: 'nobody@example.com', purpose: 'LOGIN' })
  assert.equal(none.status, 200); assert.equal(outbox.length, sent); assert.deepEqual(Object.keys(none.body).sort(), Object.keys(known.body).sort())
  await db.user.create({ data: { name: 'Typo', email: 'typo@example.com', mobile: newMobile(), slug: 'typo' } }); await call('POST', '/auth/otp/request', { identifier: 'typo@example.com', purpose: 'RESET_PASSWORD' }); assert.equal(outbox.length, sent, 'an unproven address gets no code')
  assert.equal((await call('POST', '/auth/password/reset', { ticket: (await ticket({ identifier: u.email, purpose: 'RESET_PASSWORD' })).ticket, password: 'another-password' })).status, 204); assert.equal((await call('POST', '/auth/login', { identifier: u.email, password: 'another-password' })).status, 200)
})
test('one address cannot be flooded by changing the mobile number', async () => { const email = newEmail(); let last = 0; for (let i = 0; i < 7; i++) last = (await call('POST', '/auth/otp/request', { mobile: newMobile(), email, purpose: 'REGISTER' })).status; assert.equal(last, 429) })
test('changing the number needs the account’s own email', async () => {
  const u = await join(), m = newMobile(), bad = await ticket({ mobile: m, email: newEmail(), purpose: 'LINK_MOBILE' }); assert.equal((await call('POST', '/me/mobile', { ticket: bad.ticket, password: pw }, { token: u.token })).body.error.code, 'EMAIL_MISMATCH')
  await skipCooldown(); const good = await ticket({ mobile: m, email: u.email, purpose: 'LINK_MOBILE' }), r = await call('POST', '/me/mobile', { ticket: good.ticket, password: pw }, { token: u.token }); assert.equal(r.body.mobile, m); assert.equal(r.body.mobileVerified, false)
})
test('staff get the code by email, and only at a proven address', async () => {
  mode('console'); const s = await staff(); mode('email'); await skipCooldown()
  assert.equal((await call('POST', '/admin/auth/login', { identifier: s.mobile, password: pw })).body.error.code, 'NO_EMAIL')
  await db.user.update({ where: { id: s.id }, data: { email: 'owner@example.com', emailVerifiedAt: new Date() } }); const a = await call('POST', '/admin/auth/login', { identifier: s.mobile, password: pw }); assert.equal(a.body.sentTo, 'ow•••@example.com'); assert.equal(outbox.at(-1)!.email, 'owner@example.com')
  assert.equal((await call('POST', '/admin/auth/verify', { challengeId: a.body.challengeId, code: outbox.at(-1)!.code })).status, 204)
})
test('when SMS starts, each person proves the number once at the next sign-in', async () => {
  const u = await join(); mode('console'); await skipCooldown()
  assert.equal((await call('GET', '/me', undefined, { token: u.token })).status, 200, 'people who are signed in stay signed in')
  const sent = outbox.length; await call('POST', '/auth/otp/request', { mobile: u.mobile, purpose: 'LOGIN' }); assert.equal(outbox.length, sent, 'an unproven number cannot open the account by SMS'); await skipCooldown()
  const l = await call('POST', '/auth/login', { identifier: u.email, password: pw }); assert.equal(l.body.mobileVerificationRequired, true); assert.equal(l.body.token, undefined)
  const d = await call('POST', '/auth/link-mobile', { linkTicket: l.body.linkTicket, ticket: (await ticket({ mobile: u.mobile, purpose: 'LINK_MOBILE' })).ticket }); assert.equal(d.status, 200, JSON.stringify(d.body)); assert.equal(d.body.user.mobileVerified, true); assert.equal(d.body.user.emailVerified, true)
  assert.equal((await call('POST', '/auth/login', { identifier: u.mobile, password: pw })).body.user.id, u.id)
})
test('when SMS starts, the real owner takes back a number someone else typed; a proven number is safe', async () => {
  const wrong = await join(); mode('console'); await skipCooldown()
  const t = await ticket({ mobile: wrong.mobile, purpose: 'REGISTER' }); assert.equal(t.accountExists, false); const r = await call('POST', '/auth/register', { ticket: t.ticket, name: 'Real Owner', password: pw, profileTypeId: await pt('student'), terms: true }); assert.equal(r.status, 201, JSON.stringify(r.body)); assert.notEqual(r.body.user.id, wrong.id)
  assert.equal((await db.user.findUniqueOrThrow({ where: { id: wrong.id } })).mobile, null); mode('email'); await skipCooldown()
  assert.equal((await ticket({ mobile: wrong.mobile, email: newEmail(), purpose: 'REGISTER' })).accountExists, true)
})
