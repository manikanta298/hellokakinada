import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { business, call, close, db, published, reset, staff, user } from './helpers.ts'
let boss: any
before(async () => { await reset(); boss = await staff() }); after(close)
const note = { note: 'My name Ravi is on the shop board.' }
test('a shop added by staff goes to its real owner only after staff agree', async () => {
  const add = async (title: string) => { const r = await call('POST', '/admin/listings', { ...(await business({ title })), status: 'PUBLISHED' }, boss); assert.equal(r.status, 201, JSON.stringify(r.body)); return r.body }
  const l = await add('Ravi Tiffins Bhanugudi'), a = await user('Ravi'), b = await user('Someone else'); assert.equal((await call('GET', `/listings/${l.slug}`)).body.claimable, true); assert.equal((await call('GET', `/listings/${l.slug}`)).body.owner.adminRoleId, undefined, 'nobody learns which accounts are staff')
  assert.equal((await call('POST', `/listings/${l.id}/claim`, note)).status, 401); assert.equal((await call('POST', `/listings/${l.id}/claim`, { note: 'mine' }, a)).status, 422); assert.equal((await call('POST', `/listings/${l.id}/claim`, note, a)).status, 201); assert.equal((await call('POST', `/listings/${l.id}/claim`, note, a)).body.error.code, 'WAITING'); await call('POST', `/listings/${l.id}/claim`, note, b)
  assert.equal((await db.listing.findUniqueOrThrow({ where: { id: l.id } })).ownerId, boss.id, 'asking changes nothing'); assert.equal((await call('GET', '/admin/claims', undefined, a)).status, 401)
  const list = (await call('GET', '/admin/claims', undefined, boss)).body.items, mine = list.find((x: any) => x.user.id === a.id); assert.equal(list.length, 2); assert.equal(mine.sameNumber, false)
  assert.equal((await call('POST', `/admin/claims/${mine.id}`, { action: 'approve' }, boss)).status, 200); assert.equal((await db.listing.findUniqueOrThrow({ where: { id: l.id } })).ownerId, a.id); assert.equal((await call('GET', `/listings/${l.slug}`)).body.claimable, false)
  assert.equal((await call('GET', `/me/claims/${l.id}`, undefined, b)).body.status, 'REJECTED'); assert.equal((await call('POST', `/listings/${l.id}/claim`, note, b)).body.error.code, 'TAKEN'); assert.equal((await call('POST', `/admin/claims/${mine.id}`, { action: 'approve' }, boss)).status, 409)
  assert.equal((await call('GET', '/me/listings', undefined, a)).body.items?.length ?? (await call('GET', '/me/listings', undefined, a)).body.length, 1)
  const m = await add('Second Shop Jagannaickpur'); await call('POST', `/listings/${m.id}/claim`, note, b); const c = (await call('GET', '/admin/claims', undefined, boss)).body.items[0]; assert.equal((await call('POST', `/admin/claims/${c.id}`, { action: 'reject' }, boss)).status, 422); assert.equal((await call('POST', `/admin/claims/${c.id}`, { action: 'reject', reason: 'The shop did not know you.' }, boss)).status, 200); assert.equal((await call('POST', `/listings/${m.id}/claim`, note, b)).status, 201, 'they may ask again')
})
test("a member's own listing cannot be claimed", async () => { const o = await user('Owner'), x = await user('Taker'), l = await published(o.token, boss.admin); assert.equal((await call('GET', `/listings/${l.slug}`)).body.claimable, false); assert.equal((await call('POST', `/listings/${l.id}/claim`, note, x)).body.error.code, 'TAKEN') })
