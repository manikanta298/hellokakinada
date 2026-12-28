/* Copies hellokakinada.in (WordPress 6 + HivePress 1.8) into the new database. Started from the admin panel (modules/oldsite.ts) or by hand (scripts/import-wordpress.ts).
   The connection to WordPress is opened read only, so nothing there can change. It can be run again safely (LegacyMap remembers what is done), also after it was cut off,
   and ends with a reconciliation report. Where each thing is stored was read from the plugins installed on the live site:
     listing fields   postmeta hp_<name>; choice fields are taxonomies hp_listing_<name>; their definitions are hp_listing_attribute posts
     vendor           hp_vendor post, joined by post_author; listing.post_parent = vendor
     reviews          comments of type hp_review: karma = stars, parent = the review it answers
     favourites       comments of type hp_favorite
     messages         comments of type hp_message: user_id = sender, karma = recipient, approved = read
     packages         hp_listing_package posts; a member's unused places are comments of type hp_listing_package: karma = places left
     orders           WooCommerce was removed from the site but its tables may remain: shop_order posts or wc_orders
     page views       WP Statistics */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import mariadb from 'mariadb'

import { db } from './db.ts'
import { addDays, slugify, uniqueSlug } from './util.ts'
import { cleanPhone } from '../modules/bulk.ts'
import { noBenefits, refreshRating, storeImage } from '../modules/listings.ts'
import { storage } from '../providers/storage.ts'

export type OldSite = { url: string; uploads: string; prefix?: string; site?: string; inspect?: boolean; /* Who gets a listing whose own member no longer exists. */ fallbackOwnerId?: string; step?: (name: string, done?: number, total?: number) => void; log?: (...a: any[]) => void }
export type OldReport = { at: string; from: string; counts: Record<string, { source: number; imported: number; skipped: number }>; issues: string[]; notInThisDatabase: string[] }
export type OldLook = { attrs: any[]; filled: any[]; posts: any[]; comments: any[]; tables: any[]; snippets: { ID: number; post_title: string; post_type: string; post_status: string; post_content: string }[] }
export async function importOldSite(o: OldSite): Promise<{ look?: OldLook; report?: OldReport }> {
const src = new URL(o.url), P = o.prefix ?? 'wp_', UP = o.uploads, SITE = (o.site ?? 'https://hellokakinada.in').replace(/\/$/, ''), inspect = !!o.inspect, step = o.step ?? (() => {})
if (!/^\w+$/.test(P)) throw new Error('The table prefix may contain letters, numbers and _ only')
const wp = await mariadb.createConnection({ host: src.hostname, port: Number(src.port || 3306), user: decodeURIComponent(src.username), password: decodeURIComponent(src.password), database: src.pathname.slice(1), bigIntAsNumber: true, dateStrings: true, allowPublicKeyRetrieval: true })
try {
await wp.query('SET SESSION TRANSACTION READ ONLY')
const q = (s: string, a: any[] = []) => wp.query(s.replaceAll('{p}', P), a) as Promise<any[]>
const tables = new Map((await q('SELECT table_name t, table_rows n FROM information_schema.tables WHERE table_schema = DATABASE()')).map((r) => [String(r.t), Number(r.n)])), has = (t: string) => tables.has(P + t)

// ───────────── What this site's own fields are ─────────────
const attrName = (slug: string) => slug.replace(/-/g, '_').replace(/[^a-z0-9_]/g, '')
type Attr = { id: number; name: string; label: string; type: string; choice: boolean; categories: number[]; options: string[]; required: boolean }
const attrs: Attr[] = []
for (const a of await q("SELECT ID, post_title, post_name FROM {p}posts WHERE post_type='hp_listing_attribute' AND post_status='publish' ORDER BY menu_order, ID")) {
  const m = new Map((await q('SELECT meta_key k, meta_value v FROM {p}postmeta WHERE post_id=?', [a.ID])).map((r) => [r.k, r.v])), name = attrName(a.post_name), type = String(m.get('hp_edit_field_type') ?? 'text'), tax = `hp_listing_${name}`.slice(0, 32)
  const options = (await q('SELECT t.name FROM {p}terms t JOIN {p}term_taxonomy x ON x.term_id=t.term_id WHERE x.taxonomy=? ORDER BY t.name', [tax])).map((r) => r.name)
  attrs.push({ id: a.ID, name, label: a.post_title, type, choice: ['select', 'radio', 'checkboxes'].includes(type) || options.length > 0, options, required: m.get('hp_edit_field_required') === '1', categories: (await q("SELECT x.term_id id FROM {p}term_relationships r JOIN {p}term_taxonomy x ON x.term_taxonomy_id=r.term_taxonomy_id WHERE r.object_id=? AND x.taxonomy='hp_listing_category'", [a.ID])).map((r) => r.id) })
}
if (inspect) {
  const keys = await q("SELECT m.meta_key k, COUNT(*) c, MIN(LEFT(m.meta_value,60)) example FROM {p}postmeta m JOIN {p}posts p ON p.ID=m.post_id WHERE p.post_type='hp_listing' AND m.meta_value<>'' GROUP BY m.meta_key ORDER BY c DESC"), types = await q('SELECT post_type t, post_status s, COUNT(*) c FROM {p}posts GROUP BY 1,2 ORDER BY 3 DESC'), comments = await q('SELECT comment_type t, COUNT(*) c FROM {p}comments GROUP BY 1'), snippets = await q("SELECT ID, post_title, post_type, post_status, post_content FROM {p}posts WHERE post_type IN ('wpcode','custom-css-js','wp_code') ORDER BY ID")
  const std = new Set(['commentmeta', 'comments', 'links', 'options', 'postmeta', 'posts', 'termmeta', 'terms', 'term_relationships', 'term_taxonomy', 'usermeta', 'users'].map((t) => P + t))
  return { look: { attrs, filled: keys, posts: types, comments, snippets, tables: [...tables].filter(([t, n]) => !std.has(t) && n > 0).sort((a, b) => b[1] - a[1]).slice(0, 60).map(([table, rows]) => ({ table, rows })) } }
}

// ───────────── Helpers ─────────────
const issues: string[] = [], n: Record<string, { source: number; imported: number; skipped: number }> = {}, count = (k: string, source: number, imported: number, skipped = 0) => { n[k] = { source, imported, skipped } }
/* WordPress keeps UTC in its _gmt columns and site time in the others; unset dates are all zeros. */
const when = (v: string | null, zone = 'Z') => { if (!v || v.startsWith('0000')) return null; const d = new Date(v.slice(0, 19).replace(' ', 'T') + zone); return isNaN(+d) ? null : d }, IST = '+05:30'
const mapped = async (entity: string, id: any) => (await db.legacyMap.findUnique({ where: { entity_legacyId: { entity, legacyId: String(id) } } }))?.newId, remember = (entity: string, id: any, newId: string) => db.legacyMap.create({ data: { entity, legacyId: String(id), newId } })
/* Every original field is kept as it was, so a detail with no place of its own today can still be used later. */
const keep = (entity: string, id: any, raw: object) => { const data = JSON.parse(JSON.stringify(raw)); return db.legacyRecord.upsert({ where: { entity_legacyId: { entity, legacyId: String(id) } }, create: { entity, legacyId: String(id), data }, update: { data } }) }
const text = (h: string | null) => (h ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&#8217;|&rsquo;/g, '’').replace(/&#8211;|&ndash;/g, '–').replace(/&#0?38;/g, '&').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\n{3,}/g, '\n\n').trim()
const seo = async (id: number, t = 'post') => Object.fromEntries((await q(`SELECT meta_key k, meta_value v FROM {p}${t}meta WHERE ${t}_id=? AND meta_key IN ('rank_math_title','rank_math_description')`, [id])).map((r) => [r.k, r.v])), clean = (s?: string) => (s && !s.includes('%') ? s : null)
const redirect = (from: string, to: string) => from === to ? null : db.redirect.upsert({ where: { fromPath: from.slice(0, 191) }, create: { fromPath: from.slice(0, 191), toPath: to }, update: { toPath: to } })
const link = (v?: string | null) => (v && /^https?:\/\/\S+$/i.test(v.trim()) ? v.trim() : null), day = (s: any) => (s && /^\d+$/.test(s) && Number(s) > 1e9 ? new Date(Number(s) * 1000) : null)
const readUpload = (f: string) => { const p = join(UP, f); if (!UP || f.includes('..') || !existsSync(p)) throw new Error('file was not found in WP_UPLOADS'); return readFileSync(p) }
const attachment = async (id: any) => (id ? (await q("SELECT meta_value f FROM {p}postmeta WHERE post_id=? AND meta_key='_wp_attached_file'", [id]))[0]?.f as string | undefined : undefined)

// ───────────── People ─────────────
/* Emails stay unverified and no mobile is copied, so each person proves a number at their first sign-in, as the rules require. */
const gen = await db.profileType.findUniqueOrThrow({ where: { key: 'general-user' } }), users = await q('SELECT ID, user_email, user_pass, display_name, user_login, user_registered FROM {p}users'); let ui = 0
for (const u of users) {
  step('people', ui, users.length); if (await mapped('user', u.ID)) { ui++; continue } const [v] = await q("SELECT ID, post_name, post_title, post_content, post_status FROM {p}posts WHERE post_type='hp_vendor' AND post_author=? ORDER BY post_status='publish' DESC, ID LIMIT 1", [u.ID]), email = u.user_email?.toLowerCase().trim() || null, there = email ? await db.user.findUnique({ where: { email } }) : null
  /* The same person may already have joined the new site. Their old listings go to that account only when its email was confirmed. */
  if (there?.emailVerifiedAt) { if (v) await remember('vendor', v.ID, there.id); await remember('user', u.ID, there.id); issues.push(`User ${u.ID}: already has a confirmed account here, so their old listings were added to it`); ui++; continue }
  if (there) issues.push(`User ${u.ID}: an unconfirmed account here uses the same email. They were copied without it`)
  const um = new Map<string, string>((await q("SELECT meta_key k, meta_value v FROM {p}usermeta WHERE user_id=? AND (meta_key LIKE 'hp\\_%' OR meta_key IN ('first_name','last_name','description'))", [u.ID])).map((r) => [r.k, r.v])), vm = new Map<string, string>(v ? (await q('SELECT meta_key k, meta_value v FROM {p}postmeta WHERE post_id=?', [v.ID])).map((r) => [r.k, r.v]) : [])
  /* HivePress built some profile addresses from email addresses. Those get a neutral one, and the old address redirects. */
  const leaks = v && email && v.post_name.replace(/-/g, '') === email.replace(/[^a-z0-9]/g, ''), name = (v?.post_title && !/@/.test(v.post_title) ? text(v.post_title) : /@/.test(u.display_name) ? 'Member' : u.display_name || 'Member').slice(0, 100), slug = v && !leaks && !(await db.user.findUnique({ where: { slug: v.post_name } })) ? v.post_name : await uniqueSlug(name, (slug) => db.user.findUnique({ where: { slug } }))
  const googleSub = um.get('hp_google_id') || null, sub = googleSub && !(await db.user.findUnique({ where: { googleSub } })) ? googleSub : null
  let avatarKey: string | null = null; const pic = await attachment(vm.get('_thumbnail_id') || um.get('hp_image')); if (pic) try { avatarKey = (await storeImage(readUpload(pic), null, { as: 'IMPORT' })).thumbKey } catch (e: any) { issues.push(`User ${u.ID}: profile photo ${pic}: ${e.message}`) }
  const x = await db.user.create({ data: { name, email: there ? null : email, passwordHash: u.user_pass, googleSub: sub, slug, bio: text(v?.post_content || um.get('description') || '') || null, avatarKey, verifiedAt: vm.get('hp_verified') === '1' ? new Date() : null, primaryProfileTypeId: gen.id, createdAt: when(u.user_registered) ?? undefined } })
  /* Remembered first: a run that is cut off here must not copy the same person twice. */
  await remember('user', u.ID, x.id); if (v && !(await mapped('vendor', v.ID))) await remember('vendor', v.ID, x.id)
  if (v) await redirect(`/vendor/${v.post_name}/`, `/vendor/${slug}/`); await keep('user', u.ID, { login: u.user_login, meta: Object.fromEntries(um), vendorId: v?.ID ?? null, vendorMeta: Object.fromEntries(vm) }); ui++
}
count('people', users.length, ui)

// ───────────── Categories and their fields ─────────────
const terms = await q("SELECT t.term_id id, t.name, t.slug, tt.description d, tt.parent FROM {p}terms t JOIN {p}term_taxonomy tt ON tt.term_id=t.term_id WHERE tt.taxonomy='hp_listing_category'"); let ci = 0; const made = new Set<number>()
for (const t of terms) { if (!(await mapped('category', t.id))) { const m = await seo(t.id, 'term'), slug = decodeURIComponent(t.slug), old = await db.category.findUnique({ where: { slug } }), c = old ?? (await db.category.create({ data: { name: text(t.name), slug, module: 'BUSINESS', description: text(t.d ?? '') || null, seoTitle: clean(m.rank_math_title), seoDescription: clean(m.rank_math_description) } })); if (!old) { made.add(t.id); issues.push(`Category “${text(t.name)}” is new here. It was added as a business category; change its type in the admin panel if needed`) } await remember('category', t.id, c.id) } ci++ }
for (const t of terms) if (made.has(t.id) && t.parent) { const p = await mapped('category', t.parent); if (p) await db.category.update({ where: { id: (await mapped('category', t.id))! }, data: { parentId: p } }) } count('categories', terms.length, ci)
/* Which of the site's fields fill a built-in place in the new system. The rest become fields of their category, under their own name. */
const PLACE: Record<string, string[]> = { price: ['price', 'rent', 'salary'], phone: ['phone', 'phone_number', 'mobile', 'mobile_number', 'contact', 'contact_number', 'listing_phone'], whatsapp: ['whatsapp', 'whatsapp_number'], email: ['email', 'email_address', 'contact_email'], address: ['address', 'full_address', 'location'], area: ['sq_footage', 'square_footage', 'sqft', 'area_sqft'], company: ['company', 'company_name', 'contact_person_name', 'contact_person', 'contact_name'], website: ['website', 'website_link', 'website_url', 'url'], map: ['location_url', 'google_map_url', 'google_maps_url', 'map_url', 'google_map'], hours: ['opening_hours', 'hours', 'timings'], jobType: ['jobtype', 'job_type'], workMode: ['remote', 'work_mode'], place: ['mandals', 'mandal', 'locality', 'area', 'city'], propertyType: ['property_type', 'propertytype'], bedrooms: ['bedrooms', 'bhk'], bathrooms: ['bathrooms'], experience: ['experience'], qualification: ['qualification', 'education'] }
const builtIn = new Set(Object.values(PLACE).flat()), FIELD: Record<string, string> = { number: 'number', checkbox: 'boolean', select: 'select', radio: 'select' }; let fi = 0
for (const a of attrs) {
  if (builtIn.has(a.name)) { fi++; continue } if (await mapped('attribute', a.id)) { fi++; continue }
  /* A field without categories applied to every category. */
  const ids = (await Promise.all((a.categories.length ? a.categories : terms.map((t) => t.id)).map((c) => mapped('category', c)))).filter(Boolean) as string[], key = /^[a-z]/.test(a.name) ? a.name.slice(0, 60) : `f_${a.name}`.slice(0, 60)
  for (const categoryId of new Set(ids)) await db.categoryField.createMany({ data: [{ categoryId, key, label: a.label, type: FIELD[a.type] ?? 'text', options: FIELD[a.type] === 'select' && a.options.length ? a.options : undefined, required: false, sortOrder: 50 }], skipDuplicates: true })
  await keep('attribute', a.id, a); await remember('attribute', a.id, key); fi++
}
count('listing fields', attrs.length, fi)

// ───────────── Plans that were on sale ─────────────
const packs = await q("SELECT ID, post_title, post_content, post_status, post_parent, menu_order FROM {p}posts WHERE post_type='hp_listing_package' AND post_status IN ('publish','draft','private')"); let pk = 0
for (const p of packs) {
  if (await mapped('package', p.ID)) { pk++; continue } const m = new Map((await q('SELECT meta_key k, meta_value v FROM {p}postmeta WHERE post_id=?', [p.ID])).map((r) => [r.k, r.v])), price = p.post_parent ? Number((await q("SELECT meta_value v FROM {p}postmeta WHERE post_id=? AND meta_key='_price'", [p.post_parent]))[0]?.v ?? 0) : 0, days = Number(m.get('hp_expire_period')) || 365, pricePaise = Math.round(price * 100) || 0
  const old = await db.subscriptionPlan.findFirst({ where: { OR: [{ name: p.post_title }, ...(pricePaise ? [{ pricePaise, durationDays: days }] : [{ key: 'free' }])] } })
  /* A package the new price list does not have is kept for its history, switched off, until someone decides to sell it. */
  const plan = old ?? (await db.subscriptionPlan.create({ data: { key: await uniqueSlug(`old-${p.post_title}`, (key) => db.subscriptionPlan.findUnique({ where: { key } })), name: p.post_title, description: text(p.post_content) || null, pricePaise, durationDays: days, active: false, sortOrder: 100 + p.menu_order, benefits: { ...noBenefits, maxPhotos: 10, topOfCategory: m.get('hp_featured') === '1' } } }))
  if (!old) issues.push(`Package “${p.post_title}” has no match in the new price list. It was copied but is switched off`); await keep('package', p.ID, { ...p, meta: Object.fromEntries(m) }); await remember('package', p.ID, plan.id); pk++
}
count('packages', packs.length, pk)

// ───────────── Listings, photos ─────────────
const posts = await q("SELECT ID, post_author, post_parent, post_title, post_name, post_content, post_status, post_date_gmt, post_date FROM {p}posts WHERE post_type='hp_listing' AND post_status IN ('publish','pending','draft','trash','private','future')"), others = await db.category.findUniqueOrThrow({ where: { slug: 'others' } }), locs = await db.location.findMany({ select: { id: true, name: true } }); let li = 0, img = 0, imgSrc = 0
const JT = ['Permanent', 'Full-time', 'Part-time', 'Fresher', 'Internships'], WM = ['On-Site', 'Remote', 'Hybrid'], PT = ['House', 'Apartment', 'Lands', 'Commercial', 'Room', 'PG/Hostel', 'Other']
for (const p of posts) {
  const done = await mapped('listing', p.ID), thumb = (await q("SELECT meta_value v FROM {p}postmeta WHERE post_id=? AND meta_key='_thumbnail_id'", [p.ID]))[0]?.v
  /* The main photo may have been chosen from the media library, so it need not be attached to the listing. */
  const files = await q("SELECT a.ID, m.meta_value f FROM {p}posts a JOIN {p}postmeta m ON m.post_id=a.ID AND m.meta_key='_wp_attached_file' WHERE a.post_type='attachment' AND a.post_mime_type LIKE 'image/%' AND (a.post_parent=? OR a.ID=?) ORDER BY a.ID=? DESC, a.menu_order, a.ID", [p.ID, thumb ?? 0, thumb ?? 0]); imgSrc += files.length
  step('listings', li, posts.length)
  /* Each photo is remembered by itself, so a run that was cut off adds only the ones still missing. */
  const photos = async (listingId: string, ownerId: string | null) => { let o = await db.listingImage.count({ where: { listingId } }); for (const f of files) { const key = `${p.ID}:${f.ID}`; if (await mapped('photo', key)) { img++; continue } try { const md = await storeImage(readUpload(f.f), ownerId, { as: 'IMPORT', name: String(f.f).split('/').at(-1) }); await db.listingImage.create({ data: { listingId, mediaId: md.id, sortOrder: o++ } }); await remember('photo', key, md.id); img++ } catch (e: any) { issues.push(`Listing ${p.ID}: photo ${f.f}: ${e.message}`) } } }
  if (done) { li++; await photos(done, (await db.listing.findUnique({ where: { id: done }, select: { ownerId: true } }))?.ownerId ?? null); continue } let ownerId = await mapped('user', p.post_author) ?? (p.post_parent ? await mapped('vendor', p.post_parent) : undefined); if (!ownerId && o.fallbackOwnerId) { ownerId = o.fallbackOwnerId; issues.push(`Listing ${p.ID} “${p.post_title}”: its member no longer exists, so it was given to the site’s own account`) } if (!ownerId) { issues.push(`Listing ${p.ID} “${p.post_title}”: owner ${p.post_author} was not imported`); continue }
  const M = new Map<string, string>((await q('SELECT meta_key k, meta_value v FROM {p}postmeta WHERE post_id=?', [p.ID])).map((r) => [r.k, r.v])), T = await q("SELECT t.term_id id, t.name, tt.taxonomy tx FROM {p}term_relationships r JOIN {p}term_taxonomy tt ON tt.term_taxonomy_id=r.term_taxonomy_id JOIN {p}terms t ON t.term_id=tt.term_id WHERE r.object_id=? AND tt.taxonomy LIKE 'hp\\_listing%'", [p.ID])
  const g = (k: string): string | null => { for (const x of PLACE[k]) { const v = M.get(`hp_${x}`) || M.get(`_hkbi_${x}`) || M.get(x) || T.find((t) => t.tx === `hp_listing_${x}`)?.name; if (v && String(v).trim()) return String(v).trim() } return null }
  const cts = T.filter((t) => t.tx === 'hp_listing_category'), ct = cts.find((t) => !cts.some((o) => terms.find((x) => x.id === o.id)?.parent === t.id)) ?? cts[0], categoryId = (ct && (await mapped('category', ct.id))) ?? others.id, cat = await db.category.findUniqueOrThrow({ where: { id: categoryId } }); if (!ct) issues.push(`Listing ${p.ID} “${p.post_title}”: no category, placed in Others`)
  const oneOf = (list: string[], ...v: (string | null)[]) => list.find((x) => v.some((y) => y && slugify(y) === slugify(x))) ?? null, names = T.filter((t) => t.tx !== 'hp_listing_category').map((t) => t.name as string)
  const rawPhone = g('phone'), phone = rawPhone ? cleanPhone(rawPhone) : null; if (rawPhone && !phone) issues.push(`Listing ${p.ID} “${p.post_title}”: phone “${rawPhone}” is not valid and was left empty`)
  const where = [...names, g('place')].filter(Boolean) as string[], loc = locs.find((l) => where.some((w) => slugify(w) === slugify(l.name)))?.id ?? null; if (!loc && g('place')) issues.push(`Listing ${p.ID} “${p.post_title}”: place “${g('place')}” is not in the location list`)
  const attributes: Record<string, unknown> = {}; for (const a of attrs) { if (builtIn.has(a.name)) continue; const key = (await mapped('attribute', a.id)) ?? a.name, v = a.choice ? T.filter((t) => t.tx === `hp_listing_${a.name}`.slice(0, 32)).map((t) => t.name).join(', ') : M.get(`hp_${a.name}`); if (v == null || v === '') continue; attributes[key] = a.type === 'number' && isFinite(Number(v)) ? Number(v) : a.type === 'checkbox' ? v === '1' : text(String(v)) }
  for (const k of ['services', 'amenities', 'latitude', 'longitude']) if (!(k in attributes) && (M.get(`hp_${k}`) || M.get(`_hkbi_${k}`))) attributes[k] = M.get(`hp_${k}`) || M.get(`_hkbi_${k}`)
  const body = text(p.post_content), inText = (p.post_content ?? '').match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.|maps\.)?google\.[a-z.]+\/maps)[^\s<>"']*/i)?.[0].replace(/[.,);\]]+$/, ''), mapUrl = link(M.get('_hk_google_maps_url')) ?? link(g('map')) ?? link(inText) ?? link(M.get('_hkbi_google_maps_url')), address = M.get('_hk_google_address') || g('address')
  const slug = p.post_name ? decodeURIComponent(p.post_name).replace(/__trashed$/, '') : slugify(p.post_title), s = !(await db.listing.findUnique({ where: { slug } })) ? slug : await uniqueSlug(slug, (slug) => db.listing.findUnique({ where: { slug } })), at = when(p.post_date_gmt) ?? when(p.post_date, IST) ?? new Date(), m = await seo(p.ID), price = parseFloat((g('price') ?? '').replace(/,/g, '')), exp = day(M.get('hp_expired_time')), num = (k: string) => parseInt((g(k) ?? '').replace(/,/g, ''), 10) || null
  /* HivePress turns an expired listing into a draft and leaves its end date in the past. */
  const status = p.post_status === 'publish' ? 'PUBLISHED' : p.post_status === 'pending' ? 'PENDING' : p.post_status === 'draft' && exp && exp < new Date() ? 'EXPIRED' : 'ARCHIVED', live = status === 'PUBLISHED', isJob = cat.module === 'JOB', email = g('email')
  const l = await db.listing.create({ data: { slug: s, title: text(p.post_title).slice(0, 190) || 'Untitled', description: body, module: cat.module, status, categoryId, ownerId, locationId: loc, phone, whatsapp: g('whatsapp') ? cleanPhone(g('whatsapp')!) : null, email: email && /^\S+@\S+\.\S+$/.test(email) ? email : null, contactName: g('company')?.slice(0, 100), address, website: link(g('website')), mapUrl, hours: g('hours') ? { All: g('hours')!.slice(0, 60) } : undefined, attributes: attributes as any, pricePaise: isFinite(price) && !isJob ? BigInt(Math.round(price * 100)) : null, createdAt: at, publishedAt: live ? at : null, expiresAt: live || status === 'EXPIRED' ? exp : null, featuredUntil: M.get('hp_featured') === '1' && live ? day(M.get('hp_featured_time')) ?? exp ?? addDays(new Date(), 30) : null, verifiedAt: M.get('hp_verified') === '1' ? at : null, seoTitle: clean(m.rank_math_title), seoDescription: clean(m.rank_math_description),
    ...(isJob && { job: { create: { company: g('company')?.slice(0, 150), salaryMin: isFinite(price) && price > 0 ? Math.round(price) : null, jobType: oneOf(JT, g('jobType'), ...names), workMode: oneOf(WM, g('workMode'), ...names), experience: g('experience')?.slice(0, 100), qualification: g('qualification')?.slice(0, 180) } } }), ...(cat.module.startsWith('PROPERTY') && { property: { create: { propertyType: oneOf(PT, g('propertyType'), ...names), areaSqft: num('area'), bedrooms: num('bedrooms'), bathrooms: num('bathrooms') } } }), history: { create: { to: status, reason: 'Imported from WordPress', createdAt: at } } } })
  await remember('listing', p.ID, l.id); if (live) await redirect(`/listing/${slug}/`, `/listing/${s}/`)
  await photos(l.id, ownerId)
  await keep('listing', p.ID, { status: p.post_status, meta: Object.fromEntries(M), terms: T.map((t) => [t.tx, t.name]) }); li++
}
count('listings', posts.length, li); count('photos', imgSrc, img)

// ───────────── Reviews, saved listings, messages, unused places ─────────────
const comments = (type: string) => q('SELECT comment_ID id, comment_post_ID post, user_id u, comment_karma karma, comment_content body, comment_approved ok, comment_parent parent, comment_date_gmt gmt, comment_date local FROM {p}comments WHERE comment_type=? ORDER BY comment_ID', [type]), at = (c: any) => when(c.gmt) ?? when(c.local, IST) ?? new Date()
step('reviews and messages'); const reviews = await comments('hp_review'), rated = new Set<string>(); let ri = 0, rs = 0
for (const c of reviews) {
  if (await mapped('review', c.id)) { ri++; continue } const listingId = await mapped('listing', c.post), userId = await mapped('user', c.u); if (['spam', 'trash'].includes(String(c.ok))) { rs++; continue } if (!listingId || !userId) { issues.push(`Review ${c.id}: its listing or author was not imported`); continue }
  if (Number(c.parent)) { const to = await mapped('review', c.parent); if (!to) { issues.push(`Review answer ${c.id}: the review it answers was not imported`); continue } await db.review.update({ where: { id: to }, data: { reply: text(c.body), repliedAt: at(c) } }); await remember('review', c.id, to); ri++; continue }
  const rating = Math.min(5, Math.max(1, Number(c.karma) || 0)); if (!Number(c.karma)) { issues.push(`Review ${c.id}: it has no stars, not imported`); continue }
  /* The new system keeps one review per person and listing; the newest one counts. */
  const d = { rating, body: text(c.body) || null, status: String(c.ok) === '1' ? ('APPROVED' as const) : ('PENDING' as const), createdAt: at(c) }, r = await db.review.upsert({ where: { listingId_userId: { listingId, userId } }, create: { ...d, listingId, userId }, update: d }); await remember('review', c.id, r.id); rated.add(listingId); ri++
}
for (const id of rated) await refreshRating(id); count('reviews', reviews.length, ri, rs)
const favs = await comments('hp_favorite'); let fv = 0; for (const c of favs) { const listingId = await mapped('listing', c.post), userId = await mapped('user', c.u); if (!listingId || !userId) { issues.push(`Saved listing ${c.id}: its listing or member was not imported`); continue } await db.favourite.createMany({ data: [{ listingId, userId, createdAt: at(c) }], skipDuplicates: true }); fv++ } count('saved listings', favs.length, fv)
const msgs = await comments('hp_message'); let mi = 0; for (const c of msgs) { if (await mapped('message', c.id)) { mi++; continue } const senderId = await mapped('user', c.u), recipientId = await mapped('user', c.karma); if (!senderId || !recipientId) { issues.push(`Message ${c.id}: its sender or receiver was not imported`); continue } const x = await db.message.create({ data: { senderId, recipientId, listingId: Number(c.post) ? (await mapped('listing', c.post)) ?? null : null, body: text(c.body), createdAt: at(c), readAt: String(c.ok) === '1' ? at(c) : null } }); await remember('message', c.id, x.id); mi++ } count('messages', msgs.length, mi)
const places = await comments('hp_listing_package'); let cr = 0, crs = 0
for (const c of places) {
  if (await mapped('credit', c.id)) { cr++; continue } const m = new Map((await q('SELECT meta_key k, meta_value v FROM {p}commentmeta WHERE comment_id=?', [c.id])).map((r) => [r.k, r.v])); await keep('credit', c.id, { ...c, meta: Object.fromEntries(m) }); const userId = await mapped('user', c.u), planId = await mapped('package', c.post), left = Number(c.karma) || 0
  /* The free default package gives nothing that every member does not already have. */
  if (m.get('hp_default') === '1' || !left) { crs++; continue } if (!userId || !planId) { issues.push(`Unused places ${c.id}: the member or package was not imported`); continue }
  const plan = await db.subscriptionPlan.findUniqueOrThrow({ where: { id: planId } }), x = await db.planCredit.create({ data: { userId, planId, remaining: left, durationDays: Number(m.get('hp_expire_period')) || plan.durationDays, source: 'old website', note: c.body, createdAt: at(c) } }); await remember('credit', c.id, x.id); cr++
}
count('unused paid places', places.length, cr, crs)

// ───────────── Old orders ─────────────
type Order = { id: number; status: string; total: number; user: number; paidAt: Date | null; at: Date; method: string; ref: string }
step('old orders'); const orders: Order[] = []
if (has('wc_orders')) for (const o of await q("SELECT id, status, total_amount total, customer_id u, date_created_gmt d, payment_method m, transaction_id t FROM {p}wc_orders WHERE type='shop_order'")) { const [x] = has('wc_order_operational_data') ? await q('SELECT date_paid_gmt p FROM {p}wc_order_operational_data WHERE order_id=?', [o.id]) : []; orders.push({ id: o.id, status: o.status, total: Number(o.total), user: o.u, at: when(o.d) ?? new Date(), paidAt: when(x?.p ?? null), method: o.m ?? '', ref: o.t ?? '' }) }
for (const o of await q("SELECT ID id, post_status status, post_date_gmt d FROM {p}posts WHERE post_type='shop_order' AND post_status LIKE 'wc-%'")) if (!orders.some((x) => x.id === o.id)) { const m = new Map((await q('SELECT meta_key k, meta_value v FROM {p}postmeta WHERE post_id=?', [o.id])).map((r) => [r.k, r.v])); orders.push({ id: o.id, status: o.status, total: Number(m.get('_order_total') ?? 0), user: Number(m.get('_customer_user') ?? 0), at: when(o.d) ?? new Date(), paidAt: day(m.get('_date_paid')) ?? when(m.get('_paid_date') ?? null, IST), method: m.get('_payment_method') ?? '', ref: m.get('_transaction_id') ?? '' }) }
let oi = 0, os = 0; for (const o of orders) {
  const st = o.status.replace(/^wc-/, ''); if (st === 'checkout-draft' || !o.total) { os++; await keep('order', o.id, o); continue } if (await mapped('order', o.id)) { oi++; continue } const userId = await mapped('user', o.user); await keep('order', o.id, o); if (!userId) { issues.push(`Order ${o.id} (${o.total}): its member was not imported; the details are kept in LegacyRecord`); continue }
  const paid = ['completed', 'processing'].includes(st), refunded = st === 'refunded', amountPaise = Math.round(o.total * 100), p = await db.payment.create({ data: { userId, purpose: 'OLD_ORDER', amountPaise, refundedPaise: refunded ? amountPaise : 0, status: paid ? 'PAID' : refunded ? 'REFUNDED' : 'FAILED', provider: 'wordpress', providerOrderId: `wp_order_${o.id}`, failureReason: paid || refunded ? null : `Old website: ${st}`, paidAt: paid || refunded ? o.paidAt ?? o.at : null, createdAt: o.at, receiptNo: paid || refunded ? `OLD-${o.id}` : null } }); await remember('order', o.id, p.id); oi++
}
count('old orders', orders.length, oi, os)

// ───────────── Page views from WP Statistics ─────────────
step('page views'); if (has('statistics_pages')) { const rows = await q("SELECT id, date d, SUM(count) c FROM {p}statistics_pages WHERE type IN ('hp_listing','post_type_hp_listing','post') AND id IN (SELECT ID FROM {p}posts WHERE post_type='hp_listing') GROUP BY id, date"), ids = new Map<number, string | undefined>(); let vi = 0, vs = 0; for (const r of rows) { if (!ids.has(r.id)) ids.set(r.id, await mapped('listing', r.id)); const listingId = ids.get(r.id); if (!listingId) { vs++; continue } const views = Number(r.c), d = new Date(String(r.d).slice(0, 10) + 'T00:00:00Z'); await db.listingDaily.upsert({ where: { listingId_day: { listingId, day: d } }, create: { listingId, day: d, views }, update: {} }); vi++ } count('days of page views', rows.length, vi, vs) }

// ───────────── Pages, posts and addresses ─────────────
/* Pictures inside articles are copied too, because the old upload folder goes away with WordPress. */
const inlined = new Map<string, string>()
async function pictures(html: string, slug: string) {
  for (const [u, , path] of [...html.matchAll(/(https?:\/\/(?:www\.)?hellokakinada\.in)?\/wp-content\/uploads\/([^\s"')<>]+\.(?:jpe?g|png|webp|gif))/gi)]) {
    if (!inlined.has(path)) { const full = path.replace(/-\d+x\d+(?=\.\w+$)/, ''); try { let b; try { b = readUpload(full) } catch { b = readUpload(path) } inlined.set(path, storage.url((await storeImage(b, null, { as: 'IMPORT' })).key)) } catch (e: any) { issues.push(`Page /${slug}/: picture ${path}: ${e.message}`); inlined.set(path, u) } }
    html = html.replaceAll(u, inlined.get(path)!)
  }
  return html.replace(/\s(srcset|sizes)="[^"]*"/gi, '')
}
const pages = await q("SELECT ID, post_type t, post_title, post_name, post_content, post_excerpt, post_date FROM {p}posts WHERE post_type IN ('page','post') AND post_status='publish'"), built = new Set(['jobs-in-kakinada', 'listing-plans-new', 'blogs']), front = Number((await q("SELECT option_value v FROM {p}options WHERE option_name='page_on_front'"))[0]?.v); let pi = 0, ps = 0
for (const p of pages) {
  step('pages', pi + ps, pages.length)
  if (p.ID === front || built.has(p.post_name) || /^\[hivepress_/.test((p.post_content ?? '').trim())) { issues.push(`Page /${p.post_name}/: replaced by a built screen, text not copied`); ps++; continue } if (await mapped('page', p.ID)) { pi++; continue }
  const slug = decodeURIComponent(p.post_name); if (await db.contentPage.findUnique({ where: { slug } })) { issues.push(`Page /${slug}/ already exists, skipped`); ps++; continue } const m = await seo(p.ID), html = await pictures((p.post_content ?? '').replace(/<!--[\s\S]*?-->/g, ''), slug); if (/\[[a-z_]+[^\]]*\]/.test(html)) issues.push(`Page /${slug}/ contains WordPress shortcodes. Check how it reads`)
  const c = await db.contentPage.create({ data: { slug, kind: p.t, title: text(p.post_title), html, excerpt: text(p.post_excerpt) || null, seoTitle: clean(m.rank_math_title), seoDescription: clean(m.rank_math_description), published: true, publishedAt: when(p.post_date, IST) ?? new Date() } }); await remember('page', p.ID, c.id); pi++
}
count('pages and posts', pages.length, pi, ps)
let di = 0; const topics = await q("SELECT t.slug, tt.taxonomy tx FROM {p}terms t JOIN {p}term_taxonomy tt ON tt.term_id=t.term_id WHERE tt.taxonomy IN ('category','post_tag')"); for (const t of topics) { await redirect(`/${t.tx === 'category' ? 'category' : 'tag'}/${decodeURIComponent(t.slug)}/`, '/blogs/'); di++ } count('blog topic addresses', topics.length, di)
if (has('rank_math_redirections')) { const rows = await q("SELECT id, sources, url_to FROM {p}rank_math_redirections WHERE status='active'"); let x = 0, sk = 0; for (const r of rows) { const from = [...String(r.sources).matchAll(/s:7:"pattern";s:\d+:"([^"]*)";s:10:"comparison";s:\d+:"(\w+)"|"pattern":"([^"]*)","comparison":"(\w+)"/g)].map((m) => ({ path: (m[1] ?? m[3]).replace(/\\\//g, '/'), how: m[2] ?? m[4] })), to = String(r.url_to).replace(SITE, '') || '/'; if (!from.length || from.some((f) => f.how !== 'exact') || !to.startsWith('/')) { issues.push(`Redirect ${r.id} to ${r.url_to} uses a pattern or leaves the site. Add it by hand if it is still needed`); sk++; continue } for (const f of from) await redirect(`/${f.path.replace(/^\/|\/$/g, '')}/`, to); x++ } count('redirects', rows.length, x, sk) }
/* Tables of the unused “Hello Hyderabad” theme. Nothing on the live site shows them, but they may hold early enquiries. */
for (const t of ['hk_leads', 'hk_reviews', 'hk_favorites', 'hk_images', 'hk_searches']) if (has(t)) { const rows = await q(`SELECT * FROM {p}${t}`); for (const r of rows) await keep(t, r.id, r); if (rows.length) count(`${t} (archived)`, rows.length, rows.length) }

return { report: { at: new Date().toISOString(), from: src.pathname.slice(1), counts: n, issues, notInThisDatabase: ['Rows of the enquiry Google Sheet', 'Push subscribers (held by OneSignal)', 'Google Analytics history'] } }
} finally { await wp.end().catch(() => {}) }
}
