/* The owner's notes of 29 December 2026: IDs, recycle bin, messages with photos and resumes. */
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import { base, call, cat, close, db, published, reset, staff, user } from './helpers.ts'
after(close)
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\n'), Buffer.from('trailer<<>>\n%%EOF')]), pic = () => sharp({ create: { width: 900, height: 600, channels: 3, background: '#0a7' } }).jpeg().withExif({ IFD0: { Copyright: 'secret place' } }).toBuffer()
const form = (o: Record<string, string>, f?: [string, Buffer, string]) => { const x = new FormData(); for (const [k, v] of Object.entries(o)) x.set(k, v); if (f) x.set('file', new Blob([new Uint8Array(f[1])], { type: f[2] }), f[0]); return x }
const raw = (p: string, token?: string) => fetch(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} })
let boss: any, owner: any, asker: any, job: any, shop: any
before(async () => {
  await reset(); boss = await staff(); owner = await user('Employer Rao'); asker = await user('Applicant Devi')
  job = await published(owner.token, boss.admin, { categoryId: await cat('jobs'), title: 'Accountant wanted', job: { company: 'Coastal' } }); shop = await published(owner.token, boss.admin, { title: 'Coastal Stores' })
})
test('every item has an ID that finds it', async () => {
  const j = (await call('GET', `/listings/${job.slug}`)).body, s = (await call('GET', `/listings/${shop.slug}`)).body; assert.match(j.code, /^JOB-\d{4,}$/); assert.match(s.code, /^LST-\d{4,}$/); assert.notEqual(j.code.slice(4), s.code.slice(4))
  for (const q of [j.code, j.code.toLowerCase().replace('-', ' '), 'LST' + j.code.slice(3)]) { const r = (await call('GET', `/admin/listings?q=${encodeURIComponent(q)}`, undefined, boss)).body; assert.deepEqual(r.items.map((x: any) => x.id), [job.id], q) }
  const f = (await call('GET', `/admin/find?code=${s.code}`, undefined, boss)).body; assert.equal(f.title, 'Coastal Stores'); assert.equal(f.path, `/listings?q=${s.code}`); assert.equal((await call('GET', '/admin/find?code=LST-999999', undefined, boss)).status, 404); assert.equal((await call('GET', '/admin/find?code=hello', undefined, boss)).status, 400)
  const u = (await call('GET', '/admin/users?q=Employer', undefined, boss)).body.items[0]; assert.match(u.code, /^USR-/); assert.equal((await call('GET', `/admin/users?q=${u.code}`, undefined, boss)).body.items[0].id, owner.id)
})
test('conversations are kept apart by listing, with previews, unread counts and read marks', async () => {
  const a = await call('POST', '/me/messages', { listingId: shop.id, body: 'Are you open on Sunday?' }, asker); assert.equal(a.status, 201); await call('POST', '/me/messages', { listingId: job.id, body: 'Is the job still open?' }, asker)
  let l = (await call('GET', '/me/chats', undefined, owner)).body; assert.equal(l.length, 2); assert.equal(l[0].listing.id, job.id); assert.match(l[0].listing.code, /^JOB-/); assert.equal(l[0].name, 'Applicant Devi'); assert.equal(l[0].last.text, 'Is the job still open?'); assert.equal(l[0].unread, 1); assert.ok(l[0].owner)
  const t = (await call('GET', `/me/chats/${asker.id}?listing=${shop.id}`, undefined, owner)).body; assert.deepEqual(t.items.map((m: any) => m.body), ['Are you open on Sunday?']); l = (await call('GET', '/me/chats', undefined, owner)).body; assert.deepEqual(l.map((x: any) => x.unread), [1, 0], 'only the opened one is read')
  assert.ok((await call('GET', `/me/chats/${owner.id}?listing=${shop.id}`, undefined, asker)).body.items[0].readAt)
  /* The app answers without naming a listing: it belongs to the latest one. */
  assert.equal((await call('POST', '/me/messages', { userId: asker.id, body: 'Yes, it is.' }, owner)).body.listingId, job.id); assert.deepEqual((await call('GET', `/me/chats/${owner.id}?listing=${job.id}`, undefined, asker)).body.items.map((m: any) => m.body), ['Is the job still open?', 'Yes, it is.'])
  const other = await user('Stranger'); assert.equal((await call('GET', `/me/chats/${owner.id}`, undefined, other)).status, 404); assert.equal((await call('POST', `/me/chats/${owner.id}`, { body: 'Hi' }, other)).status, 404); assert.equal((await call('POST', `/me/chats/${owner.id}`, { listing: 'nonsense', body: 'Hi' }, asker)).status, 404)
})
test('photos and resumes can be sent; anything else is refused; only the two members see them', async () => {
  const to = `/me/chats/${owner.id}`, at = { listing: job.id }, send = (f?: [string, Buffer, string], b = '') => call('POST', to, form({ ...at, body: b }, f), asker)
  const p = await send(['house.jpg', await pic(), 'image/jpeg'], 'Look'); assert.equal(p.status, 201, JSON.stringify(p.body)); const d = await send(['Devi CV.pdf', PDF, 'application/pdf']); assert.equal(d.status, 201)
  for (const [f, w] of [[['a.gif', Buffer.from('GIF89a'), 'image/gif'], /cannot be sent/], [['a.webp', Buffer.from('GIF89a....'), 'image/webp'], /JPG, PNG/], [['a.mp3', Buffer.from('ID3'), 'audio/mpeg'], /cannot be sent/], [['a.ogg', Buffer.from('OggS'), 'audio/ogg'], /cannot be sent/], [['a.mp4', Buffer.from('0000ftyp'), 'video/mp4'], /cannot be sent/], [['cv.pdf', Buffer.from('MZ not a pdf'), 'application/pdf'], /not a proper/], [['cv.pdf', Buffer.concat([PDF, Buffer.alloc(1_100_000), PDF]), 'application/pdf'], /larger than 1 MB/], [['big.jpg', Buffer.alloc(5_400_000), 'image/jpeg'], /too large/]] as [[string, Buffer, string], RegExp][]) { const r = await send(f); assert.equal(r.status, 400, f[0]); assert.match(r.body.error.message, w) }
  assert.equal((await send()).body.error.code, 'EMPTY')
  const t = (await call('GET', `/me/chats/${asker.id}?listing=${job.id}`, undefined, owner)).body.items, img = t.find((m: any) => m.file?.kind === 'IMAGE'), doc = t.find((m: any) => m.file?.kind === 'DOC'); assert.equal(img.body, 'Look'); assert.equal(doc.file.name, 'Devi CV.pdf')
  const r = await raw(`/me/chats/files/${img.id}`, owner.token), bytes = Buffer.from(await r.arrayBuffer()); assert.equal(r.headers.get('content-type'), 'image/webp'); assert.ok(!bytes.includes('secret place')); assert.equal((await sharp(Buffer.from(await (await raw(`/me/chats/files/${img.id}?small=1`, asker.token)).arrayBuffer())).metadata()).width, 560)
  const v = await raw(`/me/chats/files/${doc.id}`, owner.token); assert.match(v.headers.get('content-disposition')!, /^attachment/); assert.ok(Buffer.from(await v.arrayBuffer()).equals(PDF)); assert.match((await raw(`/me/chats/files/${doc.id}?view=1`, owner.token)).headers.get('content-disposition')!, /^inline/)
  const x = await user('Nosy'); assert.equal((await raw(`/me/chats/files/${doc.id}`, x.token)).status, 404); assert.equal((await raw(`/me/chats/files/${doc.id}`)).status, 401)
  /* The app keeps working: it gets text for what it cannot show. */
  const old = (await call('GET', `/me/messages/${asker.id}`, undefined, owner)).body.items; assert.ok(old.every((m: any) => typeof m.body === 'string' && m.body)); assert.match(old[0].body, /Devi CV\.pdf/); assert.equal((await call('GET', '/me/messages', undefined, owner)).body.length, 1)
})
test('a job application shows up in the conversation, with who sent it, who got it and the resume', async () => {
  const f = form({ type: 'JOB_APPLICATION', visitorKey: 'visitor-chat', name: 'Devi K', phone: '9876500011', message: 'Five years of Tally.', consent: 'true' }); f.set('resume', new Blob([new Uint8Array(PDF)], { type: 'application/pdf' }), 'devi.pdf'); assert.equal((await call('POST', `/listings/${job.id}/leads`, f, asker)).status, 201)
  const m = (await call('GET', `/me/chats/${asker.id}?listing=${job.id}`, undefined, owner)).body.items.at(-1); assert.match(m.application.code, /^APP-/); assert.equal(m.application.from, 'Devi K'); assert.equal(m.application.to, 'Employer Rao'); assert.equal(m.application.resume.name, 'devi.pdf'); assert.equal((await raw(`/me/chats/files/${m.id}`, owner.token)).status, 200)
  assert.match((await call('GET', '/me/chats', undefined, owner)).body[0].last.text, /^Job application: Five years/)
  const l = (await call('GET', '/me/leads?resume=1', undefined, owner)).body.items[0]; assert.equal(l.code, m.application.code); assert.match(l.listing.code, /^JOB-/); assert.equal(l.listing.owner.name, 'Employer Rao'); assert.equal((await call('GET', `/me/leads?q=${l.code}`, undefined, owner)).body.total, 1); assert.equal((await call('GET', `/admin/find?code=${l.code}`, undefined, boss)).body.path, `/leads?q=${l.code}`)
  await db.resume.deleteMany(); assert.equal((await call('GET', `/me/chats/${asker.id}?listing=${job.id}`, undefined, owner)).body.items.at(-1).application.resume, null)
})
test('an owner deletes a listing into the recycle bin and brings it back', async () => {
  assert.equal((await call('POST', `/me/listings/${shop.id}/delete`, undefined, asker)).status, 404); assert.equal((await call('POST', `/me/listings/${shop.id}/delete`, undefined, owner)).status, 204)
  assert.equal((await call('GET', `/listings/${shop.slug}`)).status, 404); assert.ok(!(await call('GET', '/me/listings', undefined, owner)).body.items.some((x: any) => x.id === shop.id)); assert.ok(!(await call('GET', '/admin/listings', undefined, boss)).body.items.some((x: any) => x.id === shop.id))
  for (const [m, p] of [['POST', `/me/listings/${shop.id}/renew`], ['POST', `/me/listings/${shop.id}/archive`]]) assert.equal((await call(m, p, undefined, owner)).status, 404); assert.ok([404, 409].includes((await call('POST', `/admin/listings/${shop.id}/status`, { action: 'approve' }, boss)).status))
  const b = (await call('GET', '/me/bin', undefined, owner)).body; assert.equal(b.items[0].was, 'PUBLISHED'); assert.equal((await call('POST', `/me/bin/${shop.id}/restore`, undefined, asker)).status, 404); assert.equal((await call('POST', `/me/bin/${shop.id}/restore`, undefined, owner)).body.status, 'PUBLISHED'); assert.equal((await call('GET', `/listings/${shop.slug}`)).status, 200)
  /* What staff removed, the owner cannot bring back. */
  assert.equal((await call('POST', '/admin/bin', { type: 'listing', id: shop.id }, boss)).status, 204); assert.equal((await call('GET', '/me/bin', undefined, owner)).body.total, 0); assert.equal((await call('POST', `/me/bin/${shop.id}/restore`, undefined, owner)).status, 404)
})
test('staff see, restore and finally erase what is in the bin', async () => {
  const p = (await call('POST', '/admin/content', { slug: 'old-notice', kind: 'page', title: 'Old notice', html: '<p>x</p>', published: true }, boss)).body; assert.equal((await call('DELETE', `/admin/content/${p.id}`, undefined, boss)).status, 204); assert.equal((await call('GET', '/content/old-notice')).status, 404)
  const b = (await call('GET', '/admin/bin?type=page', undefined, boss)).body; assert.deepEqual(b.counts, { listing: 1, diary: 0, page: 1, banner: 0 }); assert.equal(b.items[0].deletedBy, 'Staff'); assert.match(b.items[0].code, /^PG-/)
  assert.equal((await call('POST', '/admin/bin/erase', { type: 'page', id: p.id }, boss)).status, 422, 'needs a yes'); assert.equal((await call('POST', '/admin/bin/restore', { type: 'page', id: p.id }, boss)).status, 204); assert.equal((await call('POST', '/admin/bin/erase', { type: 'page', id: p.id, confirm: true }, boss)).status, 404, 'only from the bin')
  const role = await db.adminRole.create({ data: { name: 'Moderates', permissions: ['listings.read', 'listings.moderate'] } }), mod = await staff('Moderates', 'Mod'); assert.ok(role); assert.deepEqual(Object.keys((await call('GET', '/admin/bin', undefined, mod as any)).body.counts), ['listing']); assert.equal((await call('POST', '/admin/bin/erase', { type: 'listing', id: shop.id, confirm: true }, mod as any)).status, 403); assert.equal((await call('GET', '/admin/bin', undefined, owner)).status >= 401, true)
  const n = await db.message.count(); assert.equal((await call('POST', '/admin/bin/erase', { type: 'listing', id: shop.id, confirm: true }, boss)).status, 204); assert.equal(await db.listing.count({ where: { id: shop.id } }), 0); assert.equal(await db.message.count(), n, 'conversations stay')
  const plan = await db.subscriptionPlan.findFirstOrThrow({ where: { pricePaise: { gt: 0 } } }); await db.subscription.create({ data: { listingId: job.id, planId: plan.id, benefits: {} } }); await call('POST', '/admin/bin', { type: 'listing', id: job.id }, boss); assert.equal((await call('POST', '/admin/bin/erase', { type: 'listing', id: job.id, confirm: true }, boss)).body.error.code, 'HAS_PAYMENTS')
})
