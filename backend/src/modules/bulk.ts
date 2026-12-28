/* Replaces the “HelloKakinada Bulk Importer” plugin: the same column names, the same phone cleaning and the same three ways to treat duplicates. */
import { z } from 'zod'
import type { ListingStatus } from '../generated/enums.ts'
import { audit } from '../lib/audit.ts'
import { sha256 } from '../lib/crypto.ts'
import { db } from '../lib/db.ts'
import { bad } from '../lib/errors.ts'
import { fetchImage } from '../lib/fetch-image.ts'
import { route } from '../lib/http.ts'
import { enqueue } from '../lib/queue.ts'
import { setting } from '../lib/settings.ts'
import { addDays, parsePhone, slugify, uniqueSlug } from '../lib/util.ts'
import { single, storeImage } from './listings.ts'
import { readRows } from './whatsapp.ts'
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
const ALIAS: Record<string, string[]> = { title: ['business_name', 'business', 'name', 'listing_title', 'title'], id: ['listing_id', 'hivepress_id', 'hivepress_listing_id', 'hp_listing_id', 'hp_id'], description: ['description', 'details', 'about'], category: ['category', 'categories'], phone: ['phone', 'phone_number', 'mobile', 'contact'], whatsapp: ['whatsapp', 'whatsapp_number'], email: ['email', 'email_address'], website: ['website', 'url', 'website_url', 'website_link'], company: ['company_name', 'company'], map: ['google_map_url', 'google_maps_url', 'google_map', 'maps_url', 'map_url'], mandal: ['mandal', 'mandals'], address: ['address', 'full_address'], area: ['area', 'locality', 'location_area'], city: ['city', 'town'], latitude: ['latitude', 'lat'], longitude: ['longitude', 'lng', 'lon'], hours: ['opening_hours', 'hours', 'timings'], services: ['services', 'service'], amenities: ['amenities', 'facilities'], price: ['price', 'rent'] }
/* 9059918126.0 is what Excel makes of a phone number. */
export const cleanPhone = (v: string) => parsePhone(v.trim().replace(/\.0+$/, ''))
const link = (v?: string) => (v && /^https?:\/\/\S+$/i.test(v) ? v : null)
const Opt = z.object({ duplicate: z.enum(['skip', 'update', 'create']).default('skip'), status: z.enum(['PENDING', 'PUBLISHED', 'DRAFT']).default('PENDING'), dryRun: z.enum(['1', '0']).default('1') })
route('post', '/admin/listings/import', { tag: 'admin listings', summary: 'Import listings from Excel or CSV. dryRun=1 only checks the file', access: 'listings.moderate', multipart: true, before: [single], async handler({ req, user }) {
  if (!req.file) throw bad('NO_FILE', 'Choose a file.'); const o = Opt.parse(req.body ?? {}), rows = await readRows(req.file.buffer, req.file.originalname, null); if (rows.length > 2000) throw bad('TOO_MANY', 'Import at most 2,000 rows at a time.')
  const heads = Object.keys(rows[0] ?? {}), map: Record<string, string> = {}, images: string[] = [], unused: string[] = []
  for (const h of heads) { const n = norm(h), f = Object.keys(ALIAS).find((k) => ALIAS[k].includes(n)); if (f && !map[f]) map[f] = h; else if (/^image|photo/.test(n)) images.push(h); else if (h) unused.push(h) }
  if (!map.title) throw bad('NO_TITLE', 'The file needs a column called “Business Name” or “Title”.')
  const [cats, locs, cfg] = await Promise.all([db.category.findMany({ where: { active: true } }), db.location.findMany({ where: { active: true } }), setting('listing')]), file = sha256(req.file.buffer.toString('base64')).slice(0, 24)
  const by = (l: { id: string; name: string }[], ...v: (string | undefined)[]) => { for (const x of v) { const f = x && l.find((y) => slugify(y.name) === slugify(x)); if (f) return f.id } return null }
  const out = { total: rows.length, created: 0, updated: 0, skipped: 0, failed: 0 }, notes: { row: number; title: string; level: 'error' | 'note'; text: string }[] = [], say = (row: number, title: string, level: 'error' | 'note', text: string) => { if (notes.length < 300) notes.push({ row, title, level, text }) }
  for (const [i, r] of rows.entries()) {
    const n = i + 2, g = (k: string) => (map[k] ? r[map[k]]?.trim() || undefined : undefined), title = g('title') ?? ''; if (!title) { out.failed++; say(n, '', 'error', 'No title'); continue }
    const cat = cats.find((c) => (g('category') ?? '').split(/[,|]/).some((x) => slugify(x) === slugify(c.name))); if (!cat) { out.failed++; say(n, title, 'error', g('category') ? `There is no category “${g('category')}”. Add it first or correct the file` : 'No category'); continue }
    if (cat.module === 'JOB' && !g('company')) say(n, title, 'note', 'No company name'); const phone = g('phone') ? cleanPhone(g('phone')!) : null; if (g('phone') && !phone) say(n, title, 'note', `Phone “${g('phone')}” is not valid and was left empty`)
    const mark = `${file}:${i}`, seen = await db.legacyMap.findUnique({ where: { entity_legacyId: { entity: 'bulk', legacyId: mark } } }); if (seen) { out.skipped++; continue }
    let dup = null as null | { id: string }
    if (o.duplicate !== 'create') { const old = g('id') ? await db.legacyMap.findUnique({ where: { entity_legacyId: { entity: 'listing', legacyId: g('id')! } } }) : null; dup = old ? { id: old.newId } : await db.listing.findFirst({ where: { title, ...(phone ? { phone } : g('address') ? { address: g('address') } : {}) }, select: { id: true } }) }
    if (dup && o.duplicate === 'skip') { out.skipped++; continue }
    const attributes = Object.fromEntries((['services', 'amenities', 'latitude', 'longitude'] as const).filter((k) => g(k)).map((k) => [k, g(k)])), price = Number((g('price') ?? '').replace(/[^\d.]/g, '')), mail = g('email')
    const d: any = { title: title.slice(0, 190), ...(g('description') && { description: g('description') }), ...(phone && { phone }), ...(g('whatsapp') && cleanPhone(g('whatsapp')!) && { whatsapp: cleanPhone(g('whatsapp')!) }), ...(mail && z.email().safeParse(mail).success && { email: mail }), ...(link(g('website')) && { website: g('website') }), ...(link(g('map')) && { mapUrl: g('map') }), ...(g('address') && { address: g('address') }), ...(g('company') && { contactName: g('company')!.slice(0, 100) }), ...(price > 0 && { pricePaise: BigInt(Math.round(price * 100)) }), ...(g('hours') && { hours: { All: g('hours')!.slice(0, 60) } }), ...(Object.keys(attributes).length && { attributes }) }
    const loc = by(locs, g('area'), g('mandal'), g('city')); if (loc) d.locationId = loc; else if (g('area') || g('mandal') || g('city')) say(n, title, 'note', 'The place is not in the location list')
    const urls = images.flatMap((h) => (r[h] ?? '').split(/[\s,|]+/)).filter((u) => link(u)).slice(0, 10)
    if (o.dryRun === '1') { dup ? out.updated++ : out.created++; continue }
    try {
      const id = await db.$transaction(async (tx) => {
        let id: string
        if (dup) { id = dup.id; await tx.listing.update({ where: { id }, data: { ...d, categoryId: cat.id, module: cat.module } }) }
        else { const slug = await uniqueSlug(title, (s) => tx.listing.findUnique({ where: { slug: s } })), now = new Date(), days = cfg.expiryDays[cat.module], status = o.status as ListingStatus; id = (await tx.listing.create({ data: { description: title, ...d, slug, categoryId: cat.id, module: cat.module, ownerId: user.id, status, ...(status === 'PUBLISHED' && { publishedAt: now, expiresAt: days > 0 ? addDays(now, days) : null }), ...(cat.module === 'JOB' && { job: { create: { company: g('company') } } }), ...(cat.module.startsWith('PROPERTY') && { property: { create: {} } }), history: { create: { to: status, actorId: user.id, reason: `Imported from ${req.file!.originalname}`.slice(0, 200) } } } })).id }
        await tx.legacyMap.create({ data: { entity: 'bulk', legacyId: mark, newId: id } }); if (urls.length) await enqueue('listing.images', { listingId: id, urls }, { tx, uniqueKey: `images:${mark}`, maxAttempts: 3 }); return id
      }); dup ? out.updated++ : out.created++; void id
    } catch (e: any) { out.failed++; say(n, title, 'error', String(e.message).split('\n').at(-1)!.slice(0, 200)) }
  }
  if (o.dryRun === '0') await audit(req, 'listing.import', 'Listing', null, { file: req.file.originalname, ...out }); return { ...out, dryRun: o.dryRun === '1', columns: map, imageColumns: images, unusedColumns: unused, notes }
} })
export async function fetchListingImages({ listingId, urls }: { listingId: string; urls: string[] }) {
  const l = await db.listing.findUnique({ where: { id: listingId }, include: { images: true } }); if (!l || l.images.length) return
  const errors: string[] = []; let n = 0; for (const u of urls) try { const m = await storeImage(await fetchImage(u), l.ownerId, { as: 'IMPORT', name: u.split(/[?#]/)[0].split('/').at(-1) }); await db.listingImage.create({ data: { listingId, mediaId: m.id, sortOrder: n++ } }) } catch (e: any) { errors.push(`${u}: ${e.message}`) }
  if (!n && errors.length) throw new Error(errors.join('; '))
}
