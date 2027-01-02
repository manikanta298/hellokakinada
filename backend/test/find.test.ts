/* Search that forgives spelling, and nearest-first lists (change list of 2 January 2027). */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, cat, close, db, published, reset, staff, user } from './helpers.ts'
/* After the helpers, which choose the test database. */
const { slips } = await import('../src/lib/find.ts')
let u: any, boss: any; const loc = async (slug: string) => (await db.location.findUniqueOrThrow({ where: { slug } })).id, titles = async (qs: string) => (await call('GET', `/listings?${qs}`)).body.items.map((x: any) => x.title)
before(async () => {
  await reset(); u = await user('Lakshmi'); boss = await staff(); const job = { company: 'Coastal Logistics' }, jobs = await cat('jobs')
  await published(u.token, boss.admin, { title: 'Accountant wanted', categoryId: jobs, job, locationId: await loc('tuni'), description: 'Tally and GST returns for a small office.' })
  await published(u.token, boss.admin, { title: 'Delivery driver', categoryId: jobs, job, locationId: await loc('sarpavaram'), description: 'Two wheeler licence needed for parcels.' })
  await published(u.token, boss.admin, { title: 'Sri Sai Restaurant', locationId: await loc('rajamahendravaram'), description: 'Andhra meals and biryani every day.' })
  await published(u.token, boss.admin, { title: 'Godavari Tiffins', locationId: await loc('pithapuram'), description: 'Idli, dosa and coffee near the temple.' })
}); after(close)
test('spelling slips are counted', () => { assert.equal(slips('restarant', 'restaurant', 2), 1); assert.equal(slips('acocuntant', 'accountant', 2), 1); assert.equal(slips('abc', 'xyz', 1), 2) })
test('a word spelt wrongly still finds the right thing, and says what was meant', async () => {
  for (const w of ['acountant', 'accountent', 'Acocuntant']) { const r = (await call('GET', `/listings?q=${w}`)).body; assert.deepEqual(r.items.map((x: any) => x.title), ['Accountant wanted'], w); assert.equal(r.meant, 'accountant') }
  const r = (await call('GET', '/listings?q=accountant')).body; assert.equal(r.total, 1); assert.equal(r.meant, undefined)
  assert.ok((await titles('q=restarant')).includes('Sri Sai Restaurant')); assert.deepEqual(await titles('q=zzzzqqq'), [])
})
test('parts of words, places, Telugu words and %', async () => {
  assert.deepEqual(await titles('q=deliv'), ['Delivery driver']); assert.deepEqual(await titles('q=tuni'), ['Accountant wanted']); assert.deepEqual((await titles(`q=${encodeURIComponent('ఉద్యోగం')}`)).sort(), ['Accountant wanted', 'Delivery driver']); assert.deepEqual(await titles('q=rajahmundry'), ['Sri Sai Restaurant']); assert.deepEqual(await titles('q=%25%25'), [])
})
test('words in the title come first, and when nothing has all words the closest are shown', async () => { const r = (await call('GET', '/listings?q=accountant%20biryani')).body; assert.equal(r.loose, true); assert.equal(r.total, 2); assert.equal((await titles('q=driver'))[0], 'Delivery driver') })
test('search and filters work together', async () => { assert.deepEqual(await titles('q=tiffin&module=JOB'), []); assert.deepEqual(await titles('q=dosa&location=pithapuram'), ['Godavari Tiffins']); assert.deepEqual(await titles('location=east-godavari-district'), ['Sri Sai Restaurant']) })
test('suggestions while typing forgive slips too', async () => { const s = (await call('GET', '/listings/suggest?q=restar')).body; assert.ok(s.categories.some((c: any) => c.slug === 'restaurants')); const p = (await call('GET', '/listings/suggest?q=pitapuram')).body; assert.equal(p.locations[0].slug, 'pithapuram'); assert.equal((await call('GET', '/listings/suggest?q=pitapu')).body.locations[0]?.slug, 'pithapuram'); assert.equal(p.listings[0].title, 'Godavari Tiffins') })
test('the closest places come first, page by page', async () => {
  assert.deepEqual(await titles('near=tuni'), ['Accountant wanted', 'Godavari Tiffins', 'Delivery driver', 'Sri Sai Restaurant'])
  assert.equal((await titles('near=rajamahendravaram'))[0], 'Sri Sai Restaurant'); assert.equal((await titles('near=kakinada'))[0], 'Delivery driver', 'a part of Kakinada counts as Kakinada'); assert.equal((await titles('near=kakinada&limit=1&page=2'))[0], (await titles('near=kakinada'))[1]); assert.equal((await titles('near=nowhere')).length, 4)
})
test('something in the member’s own town is announced as near', async () => {
  const { announce } = await import('../src/modules/announce.ts'), near = await user('Tuni person'), far = await user('Other person'); await call('PATCH', '/me', { locationId: await loc('tuni') }, near); await db.listing.updateMany({ data: { publishedAt: new Date(Date.now() - 60_000) } }); await announce()
  await db.setting.updateMany({ where: { key: { startsWith: 'runtime:' } }, data: { value: { at: new Date(Date.now() - 1000).toISOString() } } }); await published(u.token, boss.admin, { title: 'Cashier', categoryId: await cat('jobs'), job: { company: 'Coastal' }, locationId: await loc('tuni') }); await db.listing.updateMany({ where: { title: 'Cashier' }, data: { publishedAt: new Date() } }); await announce(new Date(Date.now() + 1000))
  const t = async (w: any) => (await call('GET', '/me/notifications', undefined, w)).body.filter((n: any) => n.type === 'NEW_JOB').map((n: any) => n.title); assert.deepEqual(await t(near), ['New job near you: Cashier']); assert.deepEqual(await t(far), ['New job: Cashier'])
})
