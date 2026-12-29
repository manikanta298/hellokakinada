import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { call, close, reset, staff, user } from './helpers.ts'
before(reset); after(close)
test('staff order, rename and hide homepage sections, and visitors see the result', async () => {
  const a = await staff(), h = (await call('GET', '/admin/home', undefined, a as any)).body; assert.equal(h.sections.length, 12); assert.equal((await call('GET', '/home')).body.sections[0].key, 'categories')
  const s = [...h.sections].reverse().map((x: any) => ({ ...x, on: x.key !== 'news', title: x.key === 'numbers' ? 'Call for help' : x.title })); assert.equal((await call('PUT', '/admin/home', { ...h, headline: 'Namaste Kakinada', sections: s, numbers: [{ number: '112', label: 'Emergency' }] }, a as any)).status, 204)
  const v = (await call('GET', '/home')).body; assert.equal(v.headline, 'Namaste Kakinada'); assert.deepEqual(v.sections[0], { key: 'numbers', title: 'Call for help' }); assert.ok(!v.sections.some((x: any) => x.key === 'news')); assert.equal(v.numbers.length, 1)
  assert.equal((await call('PUT', '/admin/home', { ...h, sections: h.sections.slice(1) }, a as any)).status, 422); assert.equal((await call('PUT', '/admin/home', { ...h, numbers: [{ number: 'javascript:1', label: 'Bad' }] }, a as any)).status, 422)
  const u = await user(); assert.ok([401, 403].includes((await call('PUT', '/admin/home', h, { token: u.token })).status))
})
