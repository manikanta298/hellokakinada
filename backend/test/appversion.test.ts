import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, close, reset, staff } from './helpers.ts'
let boss: any
before(async () => { await reset(); boss = await staff() }); after(close)
test('the app hears which versions still work, and nobody is locked out by a wrong number', async () => {
  const app = async () => (await call('GET', '/meta')).body.app; assert.deepEqual([(await app()).latestBuild, (await app()).minBuild], [0, 0])
  assert.equal((await call('PUT', '/admin/settings/app', { latestBuild: 10, minBuild: 11 }, boss)).status, 400); assert.equal((await call('PUT', '/admin/settings/app', { storeUrl: 'javascript:alert(1)' }, boss)).status, 400); assert.equal((await app()).minBuild, 0)
  assert.equal((await call('PUT', '/admin/settings/app', { latestBuild: 12, minBuild: 10 }, boss)).status, 200); assert.equal((await app()).minBuild, 10); assert.match((await app()).storeUrl, /^https:\/\/play\.google\.com\//)
})
