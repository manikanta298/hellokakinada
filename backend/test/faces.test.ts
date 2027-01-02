/* The change list of 2 January 2027: pictures, the blue tick, a member's page, and credits in Diaries. */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { base, call, close, db, published, reset, staff, user } from './helpers.ts'
const pic = (c = '#38a') => sharp({ create: { width: 900, height: 600, channels: 3, background: c } }).jpeg().toBuffer()
const at = (u: string) => fetch(base.replace('/v1', '') + new URL(u).pathname)
async function photo(who: { token?: string }, b: Buffer, name = 'me.jpg') { const f = new FormData(); f.append('file', new Blob([new Uint8Array(b)]), name); const r = await fetch(`${base}/me/photo`, { method: 'POST', body: f, headers: who.token ? { authorization: `Bearer ${who.token}` } : {} }); return { status: r.status, body: await r.json() as any } }
let a: any, b: any, boss: any, l: any
before(async () => { await reset(); a = await user('Lakshmi'); b = await user('Ravi'); boss = await staff(); l = await published(a.token, boss.admin) }); after(close)
test('a picture is cut square, replaces the old one, and can be removed', async () => {
  assert.equal((await photo({}, await pic())).status, 401); assert.equal((await photo(a, Buffer.from('not a photo'))).body.error.code, 'NOT_IMAGE')
  const one = (await photo(a, await pic())).body.photo, r = await at(one); assert.equal(r.status, 200); const m = await sharp(Buffer.from(await r.arrayBuffer())).metadata(); assert.deepEqual([m.width, m.height], [480, 480])
  const two = (await photo(a, await pic('#a33'))).body.photo; assert.notEqual(one, two); assert.equal((await at(one)).status, 404, 'the old file is gone'); assert.equal((await call('GET', '/me', undefined, a)).body.photo, two)
  const shown = (await call('GET', `/listings/${l.slug}`)).body.owner; assert.equal(shown.photo, two); assert.equal(shown.verified, false); assert.equal(shown.adminRoleId, undefined)
})
test('only staff give the blue tick', async () => {
  const id = (await call('GET', '/me', undefined, a)).body.id; await call('PATCH', '/me', { verified: true, verifiedAt: new Date().toISOString() }, a); assert.equal((await call('GET', '/me', undefined, a)).body.verified, false)
  assert.ok([401, 403].includes((await call('POST', `/admin/users/${id}/verified`, { verified: true }, a)).status)); await call('POST', `/admin/users/${id}/verified`, { verified: true }, boss); assert.equal((await call('GET', `/listings/${l.slug}`)).body.owner.verified, true)
})
test('a member page shows no private details, and is hidden from visitors until something is posted', async () => {
  const v = (await call('GET', `/vendors/${(await call('GET', '/me', undefined, a)).body.slug}`)).body; assert.deepEqual(Object.keys(v).sort(), ['bio', 'memberSince', 'name', 'photo', 'posts', 'slug', 'verified']); assert.equal(v.posts, 1)
  const s = (await call('GET', '/me', undefined, b)).body.slug; assert.equal((await call('GET', `/vendors/${s}`)).status, 404); assert.equal((await call('GET', `/vendors/${s}`, undefined, a)).body.posts, 0)
})
test('messages and their notices carry the sender, and say sent, delivered, read', async () => {
  const sent = (await call('POST', '/me/messages', { listingId: l.id, body: 'Is it open today?' }, b)).body, me = (await call('GET', '/me', undefined, b)).body.id, state = async () => (await call('GET', `/me/chats/${sent.userId}?listing=${l.id}`, undefined, b)).body.items[0]
  let m = await state(); assert.equal(m.deliveredAt, null); assert.equal(m.readAt, null)
  const n = (await call('GET', '/me/notifications', undefined, a)).body.find((x: any) => x.type === 'MESSAGE'); assert.equal(n.from.name, 'Ravi'); assert.ok('photo' in n.from)
  const c = (await call('GET', '/me/chats', undefined, a)).body[0]; assert.equal(c.name, 'Ravi'); assert.equal(c.unread, 1); m = await state(); assert.ok(m.deliveredAt); assert.equal(m.readAt, null, 'seeing the list is not reading')
  await call('GET', `/me/chats/${me}?listing=${l.id}`, undefined, a); m = await state(); assert.ok(m.readAt)
})
test('a Diaries post can name who it is about', async () => {
  const f = new FormData(); f.append('file', new Blob([new Uint8Array(await pic())], { type: 'image/jpeg' }), 'a.jpg'); const up = await (await fetch(`${base}/admin/media`, { method: 'POST', body: f, headers: { authorization: `Bearer ${boss.admin}` } })).json() as any
  const d = { title: 'Beach morning', published: true, mediaIds: [up.id ?? up.items[0].id] }; for (const x of [{ creditPhone: '123' }, { creditWebsite: 'javascript:alert(1)' }, { creditWebsite: 'nothing' }]) assert.equal((await call('POST', '/admin/diaries', { ...d, ...x }, boss)).status, 422, JSON.stringify(x))
  const p = await call('POST', '/admin/diaries', { ...d, creditName: 'Sea Foods', creditPhone: '98765 43210', creditWebsite: 'seafoods.in' }, boss); assert.equal(p.status, 201, JSON.stringify(p.body))
  assert.deepEqual((await call('GET', `/diaries/${p.body.slug}`)).body.credit, { name: 'Sea Foods', phone: '+919876543210', website: 'https://seafoods.in/', note: null })
  await call('PUT', `/admin/diaries/${p.body.id}`, d, boss); assert.equal((await call('GET', `/diaries/${p.body.slug}`)).body.credit, null)
})
test('a deleted account leaves no picture', async () => { const p = (await call('GET', '/me', undefined, a)).body.photo; await call('DELETE', '/me', { confirm: 'DELETE' }, a); assert.equal((await at(p)).status, 404); assert.equal(await db.user.count({ where: { avatarKey: { not: null } } }), 0) })
