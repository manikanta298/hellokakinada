import { codeNo, listingCode } from '../lib/code.ts'
import multer from 'multer'
import { env } from '../config.ts'
import { z } from 'zod'
import type { Prisma } from '../generated/client.ts'
import type { ListingModule, ListingStatus } from '../generated/enums.ts'
import { audit } from '../lib/audit.ts'
import { db, json } from '../lib/db.ts'
import { ApiError, bad, conflict, notFound } from '../lib/errors.ts'
import { find, suggest } from '../lib/find.ts'
import { km } from '../lib/places.ts'
import { face, faceSelect } from '../lib/face.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { notify, notifyStaff } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
import { setting } from '../lib/settings.ts'
import { youtubeId } from '../lib/youtube.ts'
import { addDays, maskPhone, parsePhone, uniqueSlug } from '../lib/util.ts'
import { storage } from '../providers/storage.ts'
import { clipView, isVideo, storeImage } from './media.ts'
export { storeImage }

export type Benefits = { maxPhotos: number; maxVideos: number; whatsappButton: boolean; topOfCategory: boolean; businessHours: boolean; socialLinks: boolean; leadReport: boolean; prioritySupport: boolean; verificationIncluded: boolean }
export const noBenefits: Benefits = { maxPhotos: 2, maxVideos: 0, whatsappButton: true, topOfCategory: false, businessHours: false, socialLinks: false, leadReport: false, prioritySupport: false, verificationIncluded: false }
export const JOB_TYPES = ['Permanent', 'Full-time', 'Part-time', 'Fresher', 'Internships'] as const
export const WORK_MODES = ['On-Site', 'Remote', 'Hybrid'] as const
export const PROPERTY_TYPES = ['House', 'Apartment', 'Lands', 'Commercial', 'Room', 'PG/Hostel', 'Other'] as const

const activeSubs = () => { const now = new Date(); return { where: { status: 'ACTIVE' as const, startsAt: { lte: now }, endsAt: { gt: now } }, include: { plan: true } } }
export const listingInclude = () => ({ category: { select: { id: true, name: true, slug: true, module: true } }, location: true, job: true, property: true, event: true, images: { orderBy: { sortOrder: 'asc' as const }, include: { media: true } }, subscriptions: activeSubs(), owner: { select: { ...faceSelect, createdAt: true, adminRoleId: true } } })
type Full = Prisma.ListingGetPayload<{ include: ReturnType<typeof listingInclude> }>
export const plan = (l: Pick<Full, 'subscriptions'>) => { const s = [...l.subscriptions].sort((a, b) => b.plan.pricePaise - a.plan.pricePaise)[0]; return s ? { name: s.plan.name, endsAt: s.endsAt, benefits: { ...noBenefits, ...json(s.benefits, {}) } as Benefits } : null }
export async function freeBenefits(): Promise<Benefits> { return { ...noBenefits, ...json((await db.subscriptionPlan.findUnique({ where: { key: 'free' } }))?.benefits, {}) } }

export function view(l: Full, o: { owner?: boolean; phonePublic?: boolean; free: Benefits }) {
  const p = plan(l), b = p?.benefits ?? o.free
  return {
    id: l.id, code: listingCode(l), slug: l.slug, title: l.title, description: l.description, module: l.module, category: l.category, location: l.location && { id: l.location.id, name: l.location.name, slug: l.location.slug }, contactName: l.contactName, address: l.address, mapUrl: l.mapUrl, website: l.website,
    hours: b.businessHours || o.owner ? json(l.hours, null) : null, social: b.socialLinks || o.owner ? json(l.social, null) : null, attributes: json<Record<string, unknown>>(l.attributes, {}), pricePaise: l.pricePaise == null ? null : Number(l.pricePaise),
    job: l.job, property: l.property, event: l.event, images: l.images.filter((i) => !isVideo(i.media)).map((i) => ({ id: i.mediaId, url: storage.url(i.media.key), thumb: storage.url(i.media.thumbKey ?? i.media.key), width: i.media.width, height: i.media.height })),
    /* A plan's videos are uploaded ones first, then YouTube. */
    ...(() => { const clips = l.images.filter((i) => isVideo(i.media)).map((i) => clipView(i.media)).slice(0, o.owner ? undefined : b.maxVideos); return { clips, videos: json<string[]>(l.videos, []).slice(0, o.owner ? undefined : Math.max(0, b.maxVideos - clips.length)) } })(),
    claimable: claimable(l), featured: !!l.featuredUntil && l.featuredUntil > new Date(), verified: !!l.verifiedAt, premium: !!p, rating: { average: l.ratingAvg, count: l.ratingCount }, owner: l.owner && { ...face(l.owner), memberSince: l.owner.createdAt },
    phoneMasked: l.phone && maskPhone(l.phone), hasWhatsapp: !!(b.whatsappButton && (l.whatsapp ?? l.phone)), phone: o.owner || o.phonePublic ? l.phone : undefined, seoTitle: l.seoTitle, seoDescription: l.seoDescription, publishedAt: l.publishedAt, createdAt: l.createdAt, updatedAt: l.updatedAt, expiresAt: l.expiresAt,
    ...(o.owner && { status: l.status, statusReason: l.statusReason, whatsapp: l.whatsapp, email: l.email, plan: p, benefits: b }),
  }
}
/* Added by our staff, so its real owner may ask for it. */
export const claimable = (l: { module: string; owner: { adminRoleId: string | null } | null }) => !!l.owner?.adminRoleId && ['BUSINESS', 'SERVICE'].includes(l.module)
export const publicWhere = (): Prisma.ListingWhereInput => ({ status: 'PUBLISHED', OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] })

async function descendants(table: 'location' | 'category', slug: string): Promise<string[]> {
  const root = await (db[table] as any).findUnique({ where: { slug } }); if (!root) return ['none']
  const ids = [root.id]; let level = ids
  while (level.length) { level = (await (db[table] as any).findMany({ where: { parentId: { in: level } }, select: { id: true } })).map((x: any) => x.id); ids.push(...level) }
  return ids
}
/* Without this, a % typed by a visitor would match everything. */
const like = (v: string) => v.replace(/[%_\\]/g, '\\$&')
const MODULES = ['BUSINESS', 'JOB', 'PROPERTY_SALE', 'PROPERTY_RENT', 'SERVICE', 'CLASSIFIED', 'EVENT', 'CANDIDATE'] as const
const Search = Page.extend({ q: z.string().trim().max(100).optional(), category: z.string().optional(), location: z.string().optional(), module: z.enum(MODULES).optional(), jobType: z.string().optional(), workMode: z.string().optional(), propertyType: z.string().optional(), bedrooms: z.coerce.number().int().optional(), minPrice: z.coerce.number().optional(), maxPrice: z.coerce.number().optional(), featured: z.enum(['1']).optional(), owner: z.string().optional(), near: z.string().max(100).optional(), sort: z.enum(['recent', 'title', 'rating', 'price-asc', 'price-desc']).default('recent') })
export const SearchQuery = Search
export async function searchWhere(q: z.infer<typeof Search>) {
  const words = like(q.q ?? '').split(/\s+/).filter(Boolean).slice(0, 6)
  const where: Prisma.ListingWhereInput = { AND: [publicWhere(), ...words.map((w) => ({ OR: [{ title: { contains: w } }, { description: { contains: w } }, { contactName: { contains: w } }, { category: { name: { contains: w } } }, { location: { name: { contains: w } } }, { job: { company: { contains: w } } }] }))],
    ...(q.category && { categoryId: { in: await descendants('category', q.category) } }), ...(q.location && { locationId: { in: await descendants('location', q.location) } }), ...(q.module && { module: q.module }), ...(q.owner && { owner: { slug: q.owner } }), ...(q.featured && { featuredUntil: { gt: new Date() } }),
    ...((q.jobType || q.workMode) && { job: { ...(q.jobType && { jobType: q.jobType }), ...(q.workMode && { workMode: q.workMode }) } }), ...((q.propertyType || q.bedrooms) && { property: { ...(q.propertyType && { propertyType: q.propertyType }), ...(q.bedrooms && { bedrooms: { gte: q.bedrooms } }) } }),
    ...((q.minPrice != null || q.maxPrice != null) && { pricePaise: { ...(q.minPrice != null && { gte: BigInt(Math.round(q.minPrice * 100)) }), ...(q.maxPrice != null && { lte: BigInt(Math.round(q.maxPrice * 100)) }) } }) }
  return where
}
export async function search(q: z.infer<typeof Search>, me?: string) {
  /* The usual order is: words that fit best, then what is closest to the person, then featured, then newest. */
  const found = q.q ? await find(q.q) : null, where = await searchWhere({ ...q, q: undefined }); if (found) where.id = { in: [...found.score.keys()] }
  /* Someone who is signed in does not see the listings of members they blocked. */
  if (me) where.NOT = { owner: { blockedBy: { some: { blockerId: me } } } }
  const from = q.near ? await nearness(q.near) : null, usual = q.sort === 'recent', orderBy: Prisma.ListingOrderByWithRelationInput[] = { recent: [{ featuredUntil: 'desc' as const }, { publishedAt: 'desc' as const }], title: [{ title: 'asc' as const }], rating: [{ ratingAvg: 'desc' as const }, { ratingCount: 'desc' as const }], 'price-asc': [{ pricePaise: 'asc' as const }], 'price-desc': [{ pricePaise: 'desc' as const }] }[q.sort]
  let ids: string[] | undefined, total: number
  if (usual && (from || found)) {
    const now = new Date(), all = await db.listing.findMany({ where, select: { id: true, locationId: true, featuredUntil: true, publishedAt: true } }), key = all.map((l) => ({ id: l.id, fit: Math.round((found?.score.get(l.id) ?? 0) / 4), band: from?.(l.locationId) ?? 0, top: l.featuredUntil && l.featuredUntil > now ? 1 : 0, at: l.publishedAt?.getTime() ?? 0 }))
    key.sort((a, b) => b.fit - a.fit || a.band - b.band || b.top - a.top || b.at - a.at || (a.id < b.id ? 1 : -1)); total = key.length; ids = key.slice((q.page - 1) * q.limit, q.page * q.limit).map((k) => k.id)
  } else total = await db.listing.count({ where })
  const [rows, free, cfg] = await Promise.all([ids ? db.listing.findMany({ where: { id: { in: ids } }, include: listingInclude() }) : db.listing.findMany({ where, orderBy: [...orderBy, { id: usual ? ('desc' as const) : ('asc' as const) }], ...skip(q), include: listingInclude() }), freeBenefits(), setting('listing')]), open = cfg.phoneVisibility === 'PUBLIC' && (!!me || !(await setting('site')).loginToOpen)
  const items = ids ? ids.map((id) => rows.find((r) => r.id === id)!).filter(Boolean) : rows
  return { ...paged(items.map((l) => view(l, { free, phonePublic: open })), total, q), ...(found?.meant && { meant: found.meant }), ...(found?.loose && { loose: true }) }
}
/* How far each place is from the one given, in steps: the same town, near, in reach, a trip, further. Inside a step the usual order holds. No place given counts as Kakinada, a little later. */
export async function nearness(slug: string) {
  const all = await db.location.findMany({ select: { id: true, slug: true, parentId: true, lat: true, lng: true } }), by = new Map(all.map((l) => [l.id, l]))
  const at = (l?: (typeof all)[number]): { lat: number; lng: number; town: string } | null => (!l ? null : l.lat != null && l.lng != null ? { lat: l.lat, lng: l.lng, town: l.id } : l.parentId ? at(by.get(l.parentId)) : null), me = at(all.find((l) => l.slug === slug)); if (!me) return null
  const home = at(all.find((l) => l.slug === 'kakinada')), step = (d: number) => (d <= 12 ? 1 : d <= 30 ? 2 : d <= 55 ? 3 : 4)
  const band = new Map(all.map((l) => { const a = at(l); return [l.id, a ? (a.town === me.town ? 0 : step(km(me, a)))  : null] as const })), other = home ? (home.town === me.town ? 0.5 : step(km(me, home)) + 0.5) : 5; return (id: string | null) => (id ? band.get(id) : null) ?? other
}
route('get', '/listings', { summary: 'Search published listings', access: 'public', query: Search, handler: ({ query, req }) => search(query, req.auth?.user.id) })
route('get', '/listings/suggest', { summary: 'Search suggestions', access: 'public', query: z.object({ q: z.string().trim().min(2).max(60) }), async handler({ query }) {
  const [c, p, hit] = await Promise.all([db.category.findMany({ where: { active: true }, select: { name: true, slug: true } }), db.location.findMany({ where: { active: true, type: { in: ['MANDAL', 'LOCALITY'] }, slug: { not: 'other' } }, select: { name: true, slug: true } }), find(query.q)])
  const ids = [...hit.score].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([id]) => id), l = await db.listing.findMany({ where: { id: { in: ids }, ...publicWhere() }, select: { id: true, title: true, slug: true } })
  return { categories: suggest(query.q, c, 4), listings: ids.map((id) => l.find((x) => x.id === id)).filter((x) => !!x).slice(0, 5).map(({ title, slug }) => ({ title, slug })), locations: suggest(query.q, p, 3) }
} })
route('get', '/listings/:slug', { summary: 'One published listing by slug', access: 'public', async handler({ req, params }) {
  const l = await db.listing.findFirst({ where: { slug: params.slug, ...publicWhere() }, include: listingInclude() }); if (!l) throw notFound('Listing')
  const [free, cfg, related, reviews] = await Promise.all([freeBenefits(), setting('listing'), db.listing.findMany({ where: { ...publicWhere(), categoryId: l.categoryId, id: { not: l.id } }, orderBy: [{ featuredUntil: 'desc' }, { publishedAt: 'desc' }], take: 4, include: listingInclude() }), db.review.findMany({ where: { listingId: l.id, status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 20, include: { user: { select: { name: true } } } })])
  const o = { free, phonePublic: cfg.phoneVisibility === 'PUBLIC' && (!!req.auth || !(await setting('site')).loginToOpen) }
  return { ...view(l, o), related: related.map((r) => view(r, o)), reviews: reviews.map((r) => ({ id: r.id, rating: r.rating, body: r.body, reply: r.reply, repliedAt: r.repliedAt, name: r.user.name, createdAt: r.createdAt })) }
} })
route('get', '/vendors/:slug', { summary: 'Public profile of a listing owner', access: 'public', async handler({ req, params }) { const u = await db.user.findFirst({ where: { slug: params.slug, status: 'ACTIVE' } }); const posts = u ? await db.listing.count({ where: { ownerId: u.id, ...publicWhere() } }) : 0; /* Someone who has posted nothing is shown only to other members. */ if (!u || (!posts && !req.auth)) throw notFound('Profile'); return { ...face(u), bio: u.bio, memberSince: u.createdAt, posts } } })

const opt = (n: number) => z.string().trim().max(n).nullish().transform((v) => v || null)
const url = z.union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Enter a full link starting with https://' })]).nullish().transform((v) => v || null)
const phone = z.string().nullish().transform((v, c) => { if (!v) return null; const p = parsePhone(v); if (!p) { c.addIssue({ code: 'custom', message: 'Enter a valid 10-digit phone number.' }); return z.NEVER } return p })
const when = z.coerce.date().nullish().transform((v) => v ?? null)
const num = (max: number) => z.number().int().min(0).max(max).nullish().transform((v) => v ?? null)
export const ListingInput = z.object({
  categoryId: z.string().min(1, 'Choose a category.'), title: z.string().trim().min(5, 'Use at least 5 characters.').max(150), description: z.string().trim().min(20, 'Describe it in at least 20 characters.').max(10_000), locationId: z.string().nullish().transform((v) => v || null),
  contactName: opt(100), phone, whatsapp: phone, email: z.union([z.literal(''), z.email()]).nullish().transform((v) => v || null), address: opt(500), mapUrl: url, website: url, pricePaise: z.number().int().min(0).max(1e13).nullish().transform((v) => v ?? null),
  hours: z.record(z.string(), z.string().max(60)).nullish(), social: z.record(z.string(), z.url({ protocol: /^https?$/ })).nullish(), attributes: z.record(z.string(), z.any()).optional(), imageIds: z.array(z.string()).max(30).default([]),
  /* Left out means unchanged, so an older app that does not know videos never removes them. */
  videos: z.array(z.string().max(300)).max(10).optional(), clipIds: z.array(z.string()).max(10).optional(),
  job: z.object({ company: opt(150), salaryMin: num(1e8), salaryMax: num(1e8), salaryPeriod: z.enum(['month', 'year', 'day', 'hour']).nullish(), jobType: z.enum(JOB_TYPES).nullish(), workMode: z.enum(WORK_MODES).nullish(), experience: opt(100), qualification: opt(200), vacancies: num(10000), applyMethod: opt(500), closingDate: when }).optional(),
  property: z.object({ propertyType: z.enum(PROPERTY_TYPES).nullish(), areaSqft: num(1e8), bedrooms: num(100), bathrooms: num(100), furnishing: opt(30), postedBy: z.enum(['Owner', 'Agent']).nullish(), available: z.boolean().default(true), availableFrom: when }).optional(),
  event: z.object({ startsAt: z.coerce.date(), endsAt: when, venue: opt(200) }).optional(),
})
export type Input = z.infer<typeof ListingInput>
export const invalid = (fields: Record<string, string>) => new ApiError(422, 'VALIDATION', 'Please check the highlighted fields.', { fields })

/* Turns checked input into columns, applying the rules of the chosen category. */
export async function prepare(b: Input, ownerId: string, listingId?: string, o: { draft?: boolean; uploaderId?: string } = {}) {
  const cat = await db.category.findFirst({ where: { id: b.categoryId, active: true }, include: { fields: true } }); if (!cat) throw invalid({ categoryId: 'Choose a category from the list.' })
  if (b.locationId && !(await db.location.findUnique({ where: { id: b.locationId } }))) throw invalid({ locationId: 'Choose a location from the list.' })
  const f: Record<string, string> = {}, m = cat.module as ListingModule
  if (!b.phone && !b.whatsapp && !b.email && !b.job?.applyMethod) f.phone = 'Add a phone number, WhatsApp number or email.'
  if (m === 'JOB') { const j = b.job; if (!j?.company) f['job.company'] = 'Enter the company or employer.'; if (j?.salaryMin && j.salaryMax && j.salaryMin > j.salaryMax) f['job.salaryMax'] = 'The highest salary is lower than the lowest.'; if (j?.closingDate && j.closingDate < new Date(Date.now() - 86400_000)) f['job.closingDate'] = 'The closing date has passed.' }
  if (m === 'PROPERTY_SALE' || m === 'PROPERTY_RENT') { if (b.pricePaise == null) f.pricePaise = m === 'PROPERTY_RENT' ? 'Enter the monthly rent.' : 'Enter the price.'; if (!b.property?.propertyType) f['property.propertyType'] = 'Choose the property type.' }
  if (m === 'EVENT' && !b.event) f['event.startsAt'] = 'Enter when the event starts.'
  /* A draft may still have gaps; what is filled in must be right. */
  if (o.draft) for (const k of Object.keys(f)) if (!['job.salaryMax', 'job.closingDate'].includes(k)) delete f[k]
  if (b.event?.endsAt && b.event.endsAt < b.event.startsAt) f['event.endsAt'] = 'The event ends before it starts.'
  const attributes: Record<string, unknown> = {}
  for (const x of cat.fields) {
    const v = b.attributes?.[x.key], empty = v == null || v === ''
    if (empty) { if (x.required && !o.draft) f[`attributes.${x.key}`] = `${x.label} is required.`; continue }
    if (x.type === 'number' ? typeof v !== 'number' : x.type === 'boolean' ? typeof v !== 'boolean' : typeof v !== 'string' || v.length > 500 || (x.type === 'select' && !json<string[]>(x.options, []).includes(v))) f[`attributes.${x.key}`] = `Check ${x.label}.`
    else attributes[x.key] = v
  }
  const links = b.videos?.map((v) => v.trim()).filter(Boolean), videos = links?.map(youtubeId); if (videos?.includes(null)) f.videos = 'Paste the link of one YouTube video, for example https://youtu.be/… A channel link does not play.'
  const kept = listingId ? await db.listingImage.findMany({ where: { listingId }, orderBy: { sortOrder: 'asc' }, include: { media: true } }) : []
  const imageIds = [...new Set(b.imageIds)], clipIds = [...new Set(b.clipIds ?? kept.filter((x) => isVideo(x.media)).map((x) => x.mediaId))], all = [...imageIds, ...clipIds]
  const media = await db.media.findMany({ where: { id: { in: all } }, include: { listingImage: true, diaryMedia: true } }), usable = (x: (typeof media)[number]) => !x.diaryMedia && (x.listingImage ? x.listingImage.listingId === listingId : x.ownerId === ownerId || (!!o.uploaderId && x.ownerId === o.uploaderId))
  for (const [ids, video, k] of [[imageIds, false, 'imageIds'], [clipIds, true, 'videos']] as const) if (ids.some((id) => { const x = media.find((y) => y.id === id); return !x || isVideo(x) !== video || !usable(x) })) f[k] = `One of the ${video ? 'videos' : 'photos'} could not be used. Please upload it again.`
  if (Object.keys(f).length) throw invalid(f)
  const { job, property, event, imageIds: _, clipIds: _c, attributes: __, videos: ___, hours, social, ...cols } = b
  return { m, imageIds, clipIds, mediaIds: all, cols: { ...cols, module: m, attributes: attributes as any, hours: (hours ?? undefined) as any, social: (social ?? undefined) as any, ...(videos && { videos: [...new Set(videos)] as string[] }) }, job: m === 'JOB' ? job : undefined, property: m.startsWith('PROPERTY') ? property : undefined, event: m === 'EVENT' ? event : undefined }
}
export async function limits(listingId?: string): Promise<Benefits> { const free = await freeBenefits(); if (!listingId) return free; const l = await db.listing.findUniqueOrThrow({ where: { id: listingId }, include: { subscriptions: activeSubs() } }); return plan(l as any)?.benefits ?? free }
export const checkMedia = (p: { imageIds: string[]; clipIds: string[]; cols: { videos?: string[] } }, b: Benefits) => {
  const n = p.imageIds.length, v = (p.cols.videos?.length ?? 0) + p.clipIds.length
  if (n > b.maxPhotos) throw invalid({ imageIds: `This plan allows ${b.maxPhotos} photos. Remove ${n - b.maxPhotos}, or upgrade the listing.` })
  if (v > b.maxVideos) throw invalid({ videos: b.maxVideos ? `This plan allows ${b.maxVideos} ${b.maxVideos === 1 ? 'video' : 'videos'}. Remove ${v - b.maxVideos}, or upgrade the listing.` : 'Videos come with a paid plan. Upgrade the listing to add one.' })
}

export async function setStatus(tx: any, l: { id: string; status: ListingStatus }, to: ListingStatus, actorId: string | null, reason?: string | null, extra: object = {}) {
  const n = await tx.listing.updateMany({ where: { id: l.id, status: l.status, deletedAt: null }, data: { status: to, statusReason: reason ?? null, ...extra } })
  if (!n.count) throw conflict('CHANGED', 'Someone else changed this listing. Reload and try again.')
  await tx.listingStatusHistory.create({ data: { listingId: l.id, from: l.status, to, reason, actorId } })
}
/* Staff hear at once that something waits for them. The line opens that listing in the admin panel. */
const WHAT: Partial<Record<ListingModule, string>> = { JOB: 'job', EVENT: 'event', PROPERTY_RENT: 'rental', PROPERTY_SALE: 'property', SERVICE: 'service' }
const waiting = async (id: string, how: 'New' | 'Changed' | 'Renewed') => { const l = await db.listing.findUnique({ where: { id }, include: { owner: { select: { name: true } } } }); if (!l) return; const c = listingCode(l); await notifyStaff('listings.moderate', { title: `${how} ${WHAT[l.module] ?? 'listing'} to check: ${l.title}`.slice(0, 120), body: `${l.owner.name} sent ${c}. It waits for your approval.`, link: `${env.ADMIN_URL}/listings?q=${c}`, dedupeKey: `wait:${id}:${Math.floor(Date.now() / 60_000)}` }) }
const mine = async (id: string, userId: string) => { const l = await db.listing.findFirst({ where: { id, ownerId: userId, deletedAt: null }, include: listingInclude() }); if (!l) throw notFound('Listing'); return l }

export const AREAS = { business: ['BUSINESS', 'SERVICE', 'CLASSIFIED', 'EVENT'], jobs: ['JOB', 'CANDIDATE'], property: ['PROPERTY_SALE', 'PROPERTY_RENT'] } as const
route('get', '/me/listings', { summary: 'My listings, in every status', access: 'user', query: Page.extend({ area: z.enum(['business', 'jobs', 'property']).optional(), status: z.enum(['DRAFT', 'PENDING', 'CHANGES_REQUESTED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'EXPIRED', 'ARCHIVED']).optional() }), async handler({ query, user }) { const where: Prisma.ListingWhereInput = { ownerId: user.id, deletedAt: null, ...(query.area && { module: { in: [...AREAS[query.area]] } }), ...(query.status && { status: query.status }) }; const [i, t, free] = await Promise.all([db.listing.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(query), include: { ...listingInclude(), _count: { select: { leads: true, visitors: true } } } }), db.listing.count({ where }), freeBenefits()]); return paged(i.map((l) => ({ ...view(l, { owner: true, free }), stats: { visitors: l._count.visitors, leads: l._count.leads } })), t, query) } })
route('get', '/me/listings/:id', { summary: 'One of my listings, with its history', access: 'user', async handler({ params, user }) { const l = await mine(params.id, user.id); return { ...view(l, { owner: true, free: await freeBenefits() }), locationId: l.locationId, categoryId: l.categoryId, history: await db.listingStatusHistory.findMany({ where: { listingId: l.id }, orderBy: { createdAt: 'desc' }, select: { from: true, to: true, reason: true, createdAt: true } }) } } })
route('post', '/me/listings', { summary: 'Submit a listing for approval', access: 'user', status: 201, body: ListingInput, async handler({ body, user }) {
  await hit(`listing:${user.id}`, 30, 3600)
  const cfg = await setting('listing'); if ((await db.listing.count({ where: { ownerId: user.id, status: 'PENDING' } })) >= cfg.maxPending) throw conflict('TOO_MANY_PENDING', 'You have too many listings waiting for approval.')
  if (cfg.maxFreeListings) { const now = new Date(), n = await db.listing.count({ where: { ownerId: user.id, status: { in: ['PENDING', 'PUBLISHED', 'CHANGES_REQUESTED'] }, subscriptions: { none: { status: 'ACTIVE', endsAt: { gt: now } } } } }); if (n >= cfg.maxFreeListings) throw conflict('FREE_LIMIT', `You can have ${cfg.maxFreeListings} free listings. Take one down or upgrade one to add another.`) }
  const p = await prepare(body, user.id); checkMedia(p, await limits())
  const slug = await uniqueSlug(body.title, (s) => db.listing.findUnique({ where: { slug: s } }))
  const l = await db.$transaction(async (tx) => { const l = await tx.listing.create({ data: { ...p.cols, slug, ownerId: user.id, status: 'PENDING', job: p.job && { create: p.job }, property: p.property && { create: p.property }, event: p.event && { create: p.event }, images: { create: p.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })) } } }); await tx.listingStatusHistory.create({ data: { listingId: l.id, to: 'PENDING', actorId: user.id } }); return l })
  await waiting(l.id, 'New')
  return { id: l.id, slug: l.slug, status: l.status }
} })
export async function saveEdit(id: string, body: Input, ownerId: string, o: { draft?: boolean; uploaderId?: string; benefits?: Benefits; also?: object } = {}) {
  const p = await prepare(body, ownerId, id, o); checkMedia(p, o.benefits ?? (await limits(id)))
  await db.$transaction(async (tx) => {
    await tx.jobDetails.deleteMany({ where: { listingId: id } }); await tx.propertyDetails.deleteMany({ where: { listingId: id } }); await tx.eventDetails.deleteMany({ where: { listingId: id } }); await tx.listingImage.deleteMany({ where: { listingId: id } })
    await tx.listing.update({ where: { id }, data: { ...p.cols, ...o.also, job: p.job && { create: p.job }, property: p.property && { create: p.property }, event: p.event && { create: p.event }, images: { create: p.mediaIds.map((mediaId, sortOrder) => ({ mediaId, sortOrder })) } } })
  })
}
route('put', '/me/listings/:id', { summary: 'Edit my listing; it goes back for approval', access: 'user', body: ListingInput, async handler({ params, body, user }) {
  const l = await mine(params.id, user.id); if (['SUSPENDED', 'ARCHIVED'].includes(l.status)) throw conflict('LOCKED', 'This listing cannot be edited in its current state.')
  await saveEdit(l.id, body, user.id); if (l.status !== 'PENDING') await db.$transaction((tx) => setStatus(tx, l, 'PENDING', user.id, 'Edited by owner')).then(() => waiting(l.id, 'Changed'))
  return { id: l.id, status: 'PENDING' }
} })
route('patch', '/me/listings/:id/quick', { summary: 'Change price or availability without a new review', access: 'user', body: z.object({ pricePaise: z.number().int().min(0).max(1e13).optional(), available: z.boolean().optional() }), async handler({ params, body, user }) { const l = await mine(params.id, user.id); if (body.pricePaise != null) await db.listing.update({ where: { id: l.id }, data: { pricePaise: body.pricePaise } }); if (body.available != null && l.property) await db.propertyDetails.update({ where: { listingId: l.id }, data: { available: body.available } }) } })
route('post', '/me/listings/:id/archive', { summary: 'Take my listing down', access: 'user', async handler({ params, user }) { const l = await mine(params.id, user.id); if (l.status === 'SUSPENDED') throw conflict('LOCKED', 'This listing is suspended.'); if (l.status !== 'ARCHIVED') await db.$transaction((tx) => setStatus(tx, l, 'ARCHIVED', user.id, 'Archived by owner')) } })
route('post', '/me/listings/:id/renew', { summary: 'Send an expired or archived listing for approval again', access: 'user', async handler({ params, user }) { const l = await mine(params.id, user.id); if (!['EXPIRED', 'ARCHIVED'].includes(l.status)) throw conflict('NOT_EXPIRED', 'Only expired or archived listings can be renewed.'); await db.$transaction((tx) => setStatus(tx, l, 'PENDING', user.id, 'Renewed by owner')); await waiting(l.id, 'Renewed') } })

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } })
export const single = (req: any, res: any, next: any) => upload.single('file')(req, res, (e: any) => next(e ? bad('UPLOAD', e.code === 'LIMIT_FILE_SIZE' ? 'The file is larger than 10 MB.' : 'The upload failed.') : undefined))

route('get', '/me/favourites', { summary: 'My saved listings', access: 'user', async handler({ user }) { const free = await freeBenefits(); return (await db.favourite.findMany({ where: { userId: user.id, listing: publicWhere() }, orderBy: { createdAt: 'desc' }, include: { listing: { include: listingInclude() } } })).map((f) => view(f.listing, { free })) } })
route('put', '/me/favourites/:id', { summary: 'Save a listing', access: 'user', async handler({ params, user }) { if (!(await db.listing.findFirst({ where: { id: params.id, ...publicWhere() } }))) throw notFound('Listing'); await db.favourite.createMany({ data: [{ userId: user.id, listingId: params.id }], skipDuplicates: true }) } })
route('delete', '/me/favourites/:id', { summary: 'Remove a saved listing', access: 'user', async handler({ params, user }) { await db.favourite.deleteMany({ where: { userId: user.id, listingId: params.id } }) } })
route('post', '/listings/:id/reviews', { summary: 'Write a review; it is checked before it shows', access: 'user', status: 201, body: z.object({ rating: z.number().int().min(1).max(5), body: opt(2000) }), async handler({ params, body, user }) {
  const l = await db.listing.findFirst({ where: { id: params.id, ...publicWhere() } }); if (!l) throw notFound('Listing'); if (l.ownerId === user.id) throw bad('OWN_LISTING', 'You cannot review your own listing.')
  await db.review.upsert({ where: { listingId_userId: { listingId: l.id, userId: user.id } }, create: { ...body, listingId: l.id, userId: user.id }, update: { ...body, status: 'PENDING' } }); await refreshRating(l.id); await notifyStaff('listings.moderate', { title: 'New review to check', body: `${user.name} gave “${l.title}” ${body.rating} of 5.`, link: `${env.ADMIN_URL}/reviews`, dedupeKey: `review:${l.id}:${user.id}:${Math.floor(Date.now() / 60_000)}` }); return { status: 'PENDING' }
} })
export async function refreshRating(listingId: string) { const a = await db.review.aggregate({ where: { listingId, status: 'APPROVED' }, _avg: { rating: true }, _count: true }); await db.listing.update({ where: { id: listingId }, data: { ratingAvg: a._avg.rating ?? 0, ratingCount: a._count } }) }
route('post', '/listings/:id/report', { summary: 'Report a listing to staff', access: 'public', status: 201, body: z.object({ reason: z.enum(['Fraud or scam', 'Wrong information', 'Already sold, rented or filled', 'Offensive', 'Duplicate', 'Other']), details: opt(1000) }), async handler({ req, params, body }) { await hit(`report:${req.ip}`, 10, 3600); if (!(await db.listing.findUnique({ where: { id: params.id } }))) throw notFound('Listing'); await db.listingReport.create({ data: { ...body, listingId: params.id, userId: req.auth?.user.id } }); return { ok: true } } })

// ───────────── Admin moderation ─────────────
const STATUSES = ['DRAFT', 'PENDING', 'CHANGES_REQUESTED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'EXPIRED', 'ARCHIVED'] as const
route('get', '/admin/listings', { tag: 'admin listings', summary: 'All listings', access: 'listings.read', query: Page.extend({ status: z.enum(STATUSES).optional(), module: z.enum(MODULES).optional(), q: z.string().optional() }), async handler({ query: q }) { const no = codeNo(q.q, 'listing'), where: Prisma.ListingWhereInput = { deletedAt: null, ...(q.status && { status: q.status }), ...(q.module && { module: q.module }), ...(q.q && { OR: [...(no ? [{ no }] : []), { title: { contains: q.q } }, { phone: { contains: q.q } }, { owner: { name: { contains: q.q } } }] }) }; const [i, t, free] = await Promise.all([db.listing.findMany({ where, orderBy: { createdAt: q.status === 'PENDING' ? 'asc' : 'desc' }, ...skip(q), include: listingInclude() }), db.listing.count({ where }), freeBenefits()]); return paged(i.map((l) => view(l, { owner: true, free })), t, q) } })
route('get', '/admin/listings/:id', { tag: 'admin listings', summary: 'One listing with history, payments and reports', access: 'listings.read', async handler({ params }) { const l = await db.listing.findUnique({ where: { id: params.id }, include: { ...listingInclude(), history: { orderBy: { createdAt: 'desc' } }, reports: { orderBy: { createdAt: 'desc' } } } }); if (!l || l.deletedAt) throw notFound('Listing'); const paid = await db.payment.findMany({ where: { subscription: { listingId: l.id } }, select: { status: true, amountPaise: true, paidAt: true, subscription: { select: { plan: { select: { name: true } } } } } }); return { ...view(l, { owner: true, free: await freeBenefits() }), locationId: l.locationId, categoryId: l.categoryId, ownerId: l.ownerId, history: l.history, reports: l.reports, payments: paid } } })
/* When a listing goes live, and until when. A job never outlives its closing date, nor an event its end. */
export async function goLive(l: { module: ListingModule; status?: ListingStatus; publishedAt?: Date | null; job?: { closingDate?: Date | null } | null; event?: { startsAt: Date; endsAt?: Date | null } | null }) {
  const days = (await setting('listing')).expiryDays[l.module], now = new Date(), end = l.job?.closingDate ? addDays(l.job.closingDate, 1) : l.event ? (l.event.endsAt ?? addDays(l.event.startsAt, 1)) : null
  if (end && end < now) throw conflict('DATE_PASSED', 'The closing or event date has passed. Update it first.')
  const e = days > 0 ? addDays(now, days) : null; return { publishedAt: l.publishedAt && l.status !== 'EXPIRED' ? l.publishedAt : now, expiresAt: end && (!e || end < e) ? end : e }
}
/* A draft was saved with gaps allowed, so everything is checked before it goes further. */
export async function complete(id: string) {
  const l = await db.listing.findUniqueOrThrow({ where: { id }, include: { job: true, property: true, event: true, images: { orderBy: { sortOrder: 'asc' }, include: { media: true } } } })
  const r = ListingInput.safeParse({ ...l, pricePaise: l.pricePaise == null ? null : Number(l.pricePaise), hours: json(l.hours, null), social: json(l.social, null), attributes: json(l.attributes, {}), videos: json<string[]>(l.videos, []).map((v) => `https://youtu.be/${v}`), imageIds: l.images.filter((i) => !isVideo(i.media)).map((i) => i.mediaId), clipIds: undefined, job: l.job ?? undefined, property: l.property ?? undefined, event: l.event ?? undefined })
  const say = (f: Record<string, string>) => conflict('NOT_COMPLETE', `This draft is not finished. Open Edit details: ${Object.values(f).join(' ')}`)
  if (!r.success) throw say(Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]))); try { await prepare(r.data, l.ownerId, id) } catch (e: any) { throw e.details?.fields ? say(e.details.fields) : e }
}
const FROM: Record<string, ListingStatus[]> = { approve: ['DRAFT', 'PENDING', 'CHANGES_REQUESTED', 'REJECTED', 'SUSPENDED', 'EXPIRED', 'ARCHIVED'], reject: ['PENDING', 'CHANGES_REQUESTED', 'PUBLISHED'], 'request-changes': ['PENDING', 'PUBLISHED'], suspend: ['PUBLISHED', 'PENDING', 'EXPIRED'], archive: ['DRAFT', 'PENDING', 'CHANGES_REQUESTED', 'PUBLISHED', 'REJECTED', 'SUSPENDED', 'EXPIRED'] }
const TO: Record<string, ListingStatus> = { approve: 'PUBLISHED', reject: 'REJECTED', 'request-changes': 'CHANGES_REQUESTED', suspend: 'SUSPENDED', archive: 'ARCHIVED' }
route('post', '/admin/listings/:id/status', { tag: 'admin listings', summary: 'Approve, reject, request changes, suspend or archive', access: 'listings.moderate', body: z.object({ action: z.enum(['approve', 'reject', 'request-changes', 'suspend', 'archive']), reason: opt(1000) }), async handler({ req, params, body, user }) {
  const l = await db.listing.findUnique({ where: { id: params.id }, include: { job: true, event: true } }); if (!l) throw notFound('Listing')
  if (!FROM[body.action].includes(l.status)) throw conflict('BAD_TRANSITION', `A ${l.status.toLowerCase().replace('_', ' ')} listing cannot be changed this way.`)
  if (['reject', 'request-changes', 'suspend'].includes(body.action) && !body.reason) throw invalid({ reason: 'Tell the owner why.' })
  const extra: any = {}
  if (body.action === 'approve') {
    if (l.status === 'DRAFT') await complete(l.id)
    Object.assign(extra, await goLive(l))
  }
  await db.$transaction(async (tx) => {
    await setStatus(tx, l, TO[body.action], user.id, body.reason, extra); await audit(req, `listing.${body.action}`, 'Listing', l.id, { reason: body.reason }, tx)
    const t: Record<string, string> = { approve: 'Your listing is live', reject: 'Your listing was not approved', 'request-changes': 'Your listing needs a change', suspend: 'Your listing was suspended', archive: 'Your listing was archived' }
    await notify({ userId: l.ownerId, type: 'LISTING', title: t[body.action], body: `“${l.title}”${body.reason ? `: ${body.reason}` : '.'}`, link: body.action === 'approve' ? `/listing/${l.slug}/` : `/dashboard/listings/` }, tx)
  })
} })
route('post', '/admin/listings/:id/flags', { tag: 'admin listings', summary: 'Feature or verify a listing', access: 'listings.moderate', body: z.object({ featuredDays: z.number().int().min(0).max(365).optional(), verified: z.boolean().optional() }), async handler({ req, params, body, user }) { await db.listing.update({ where: { id: params.id }, data: { ...(body.featuredDays != null && { featuredUntil: body.featuredDays ? addDays(new Date(), body.featuredDays) : null }), ...(body.verified != null && { verifiedAt: body.verified ? new Date() : null, verifiedById: body.verified ? user.id : null }) } }); await audit(req, 'listing.flags', 'Listing', params.id, body) } })
route('get', '/admin/reviews', { tag: 'admin listings', summary: 'Reviews to check', access: 'listings.read', query: Page.extend({ status: z.enum(['PENDING', 'APPROVED', 'REJECTED']).default('PENDING') }), async handler({ query: q }) { const where = { status: q.status }; const [i, t] = await Promise.all([db.review.findMany({ where, orderBy: { createdAt: 'asc' }, ...skip(q), include: { user: { select: { name: true } }, listing: { select: { title: true, slug: true } } } }), db.review.count({ where })]); return paged(i, t, q) } })
route('post', '/admin/reviews/:id', { tag: 'admin listings', summary: 'Approve or reject a review', access: 'listings.moderate', body: z.object({ status: z.enum(['APPROVED', 'REJECTED']) }), async handler({ req, params, body }) { const r = await db.review.update({ where: { id: params.id }, data: body }); await refreshRating(r.listingId); await audit(req, 'review.' + body.status.toLowerCase(), 'Review', r.id) } })
route('get', '/admin/reports', { tag: 'admin listings', summary: 'Listing reports', access: 'listings.read', query: Page.extend({ open: z.enum(['1', '0']).default('1') }), async handler({ query: q }) { const where = q.open === '1' ? { resolvedAt: null } : { resolvedAt: { not: null } }; const [i, t] = await Promise.all([db.listingReport.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: { listing: { select: { id: true, title: true, slug: true, status: true } } } }), db.listingReport.count({ where })]); return paged(i, t, q) } })
route('post', '/admin/reports/:id/resolve', { tag: 'admin listings', summary: 'Close a report', access: 'listings.moderate', async handler({ req, params, user }) { await db.listingReport.update({ where: { id: params.id }, data: { resolvedAt: new Date(), resolvedById: user.id } }); await audit(req, 'report.resolve', 'ListingReport', params.id) } })
