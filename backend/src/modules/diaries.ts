import { z } from 'zod'
import type { Prisma } from '../generated/client.ts'
import { audit } from '../lib/audit.ts'
import { code, codeNo } from '../lib/code.ts'
import { db } from '../lib/db.ts'
import { ApiError, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { hit } from '../lib/ratelimit.ts'
import { addDays, parsePhone, uniqueSlug } from '../lib/util.ts'
import { toBin } from './bin.ts'
import { storage } from '../providers/storage.ts'
import { isVideo } from './media.ts'
/* Diaries: photos and videos of the town. Only staff with the permission post; everyone can watch, like and share. */
export const DIARY_CATEGORIES = [['events', 'Events & Festivals'], ['kakinada-life', 'Kakinada Life'], ['food', 'Food & Restaurants'], ['tourism', 'Tourism & Places'], ['business', 'Business Updates'], ['lifestyle', 'Lifestyle'], ['highlights', 'Local Highlights'], ['community', 'Community Stories']] as const
const KEYS = DIARY_CATEGORIES.map(([k]) => k) as [string, ...string[]], NAME = new Map<string, string>(DIARY_CATEGORIES), categories = DIARY_CATEGORIES.map(([key, name]) => ({ key, name }))
const inc = { media: { orderBy: { sortOrder: 'asc' as const }, include: { media: true } } }, show = () => ({ published: true, deletedAt: null, publishedAt: { lte: new Date() } })
type Full = Prisma.DiaryPostGetPayload<{ include: typeof inc }>
const view = (p: Full) => ({ id: p.id, code: code('diary', p.no), slug: p.slug, title: p.title, caption: p.caption, category: { key: p.category, name: NAME.get(p.category) ?? p.category }, featured: p.featured, publishedAt: p.publishedAt, views: p.views, likes: p.likes, credit: p.creditName || p.creditPhone || p.creditWebsite || p.creditNote ? { name: p.creditName, phone: p.creditPhone, website: p.creditWebsite, note: p.creditNote } : null, media: p.media.map(({ media: m }) => ({ id: m.id, kind: isVideo(m) ? 'video' as const : 'image' as const, url: storage.url(m.key), thumb: m.thumbKey ? storage.url(m.thumbKey) : null, width: m.width, height: m.height })) })
const full = (p: Full) => ({ ...view(p), credit: { name: p.creditName, phone: p.creditPhone, website: p.creditWebsite, note: p.creditNote }, published: p.published, createdAt: p.createdAt, updatedAt: p.updatedAt })

route('get', '/diaries', { tag: 'diaries', summary: 'Published posts. sort=trending puts the most liked and watched of the last 30 days first', access: 'public', query: Page.extend({ category: z.enum(KEYS).optional(), sort: z.enum(['recent', 'trending']).default('recent'), featured: z.enum(['1']).optional() }), async handler({ query: q }) {
  const where: Prisma.DiaryPostWhereInput = { ...show(), ...(q.category && { category: q.category }), ...(q.featured && { featured: true }), ...(q.sort === 'trending' && { publishedAt: { lte: new Date(), gte: addDays(new Date(), -30) } }) }
  const orderBy: Prisma.DiaryPostOrderByWithRelationInput[] = q.sort === 'trending' ? [{ likes: 'desc' }, { views: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }] : [{ featured: 'desc' }, { publishedAt: 'desc' }, { id: 'desc' }]
  const [i, t] = await Promise.all([db.diaryPost.findMany({ where, orderBy, ...skip(q), include: inc }), db.diaryPost.count({ where })]); return { ...paged(i.map(view), t, q), categories }
} })
route('get', '/diaries/:slug', { tag: 'diaries', summary: 'One published post', access: 'public', async handler({ params }) { const p = await db.diaryPost.findFirst({ where: { slug: params.slug, ...show() }, include: inc }); if (!p) throw notFound('Post'); return view(p) } })
const visitor = z.string().regex(/^[\w-]{8,64}$/)
/* Counts change only when a visitor's own row changes, so a repeated call adds nothing. */
async function mark(id: string, visitorKey: string, set: { viewed?: boolean; liked?: boolean }) {
  if (!(await db.diaryPost.findFirst({ where: { id, ...show() }, select: { id: true } }))) throw notFound('Post')
  await db.$transaction(async (tx) => {
    await tx.diaryVisitor.createMany({ data: [{ postId: id, visitorKey }], skipDuplicates: true }); const [k, v] = Object.entries(set)[0] as ['viewed' | 'liked', boolean], n = (await tx.diaryVisitor.updateMany({ where: { postId: id, visitorKey, [k]: !v }, data: { [k]: v } })).count
    /* updatedAt means "edited by staff", and stays as it is. */
    if (n) k === 'viewed' ? await tx.$executeRaw`UPDATE DiaryPost SET views = views + 1 WHERE id = ${id}` : await tx.$executeRaw`UPDATE DiaryPost SET likes = GREATEST(0, likes + ${v ? 1 : -1}) WHERE id = ${id}`
  }); return db.diaryPost.findUniqueOrThrow({ where: { id }, select: { views: true, likes: true } })
}
route('post', '/diaries/:id/view', { tag: 'diaries', summary: 'Count one visitor who saw the post', access: 'public', body: z.object({ visitorKey: visitor }), async handler({ req, params, body }) { await hit(`dview:${req.ip}`, 600, 3600); return mark(params.id, body.visitorKey, { viewed: true }) } })
route('post', '/diaries/:id/like', { tag: 'diaries', summary: 'Like a post, or take the like back', access: 'public', body: z.object({ visitorKey: visitor, liked: z.boolean() }), async handler({ req, params, body }) { await hit(`dlike:${req.ip}`, 200, 3600); return mark(params.id, body.visitorKey, { liked: body.liked }) } })

const line = (n: number) => z.string().trim().max(n).nullish().transform((v) => v || null)
const Post = z.object({ title: z.string().trim().min(3, 'Use at least 3 characters.').max(150), caption: z.string().trim().max(3000).nullish().transform((v) => v || null), /* The website no longer shows categories. The app still does, so a post keeps the one it has. */
  category: z.enum(KEYS).optional(), creditName: line(120), creditNote: line(500), creditPhone: z.string().trim().max(20).nullish().transform((v, c) => { if (!v) return null; const p = parsePhone(v); if (!p) c.addIssue({ code: 'custom', message: 'Enter a proper phone number.' }); return p }), creditWebsite: z.string().trim().max(300).nullish().transform((v, c) => { if (!v) return null; try { const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.')) throw 0; return u.href } catch { c.addIssue({ code: 'custom', message: 'Enter a proper website address.' }); return null } }), featured: z.boolean().default(false), published: z.boolean().default(false), mediaIds: z.array(z.string()).min(1, 'Add at least one photo or video.').max(20, 'Add at most 20 photos and videos.') })
async function check(ids: string[], userId: string, postId?: string) {
  const all = [...new Set(ids)], m = await db.media.findMany({ where: { id: { in: all } }, include: { listingImage: true, diaryMedia: true } })
  if (m.length !== all.length || m.some((x) => x.listingImage || (x.diaryMedia ? x.diaryMedia.postId !== postId : x.ownerId !== userId))) throw new ApiError(422, 'VALIDATION', 'Please check the highlighted fields.', { fields: { mediaIds: 'One of the files could not be used. Please upload it again.' } })
  return all.map((mediaId, sortOrder) => ({ mediaId, sortOrder }))
}
const T = 'admin diaries', W = 'diaries.write' as const
route('get', '/admin/diaries', { tag: T, summary: 'All posts, drafts included', access: W, query: Page.extend({ published: z.enum(['1', '0']).optional(), category: z.enum(KEYS).optional(), q: z.string().optional() }), async handler({ query: q }) { const no = codeNo(q.q, 'diary'), where: Prisma.DiaryPostWhereInput = { deletedAt: null, ...(q.published && { published: q.published === '1' }), ...(q.category && { category: q.category }), ...(q.q && { OR: [...(no ? [{ no }] : []), { title: { contains: q.q } }, { caption: { contains: q.q } }] }) }; const [i, t] = await Promise.all([db.diaryPost.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: inc }), db.diaryPost.count({ where })]); return { ...paged(i.map(full), t, q), categories } } })
route('post', '/admin/diaries', { tag: T, summary: 'Add a post', access: W, status: 201, body: Post, async handler({ req, body, user }) {
  const { mediaIds, ...d } = body, create = await check(mediaIds, user.id), slug = await uniqueSlug(body.title, (s) => db.diaryPost.findUnique({ where: { slug: s } }))
  const p = await db.diaryPost.create({ data: { ...d, category: d.category ?? 'highlights', slug, authorId: user.id, publishedAt: d.published ? new Date() : null, media: { create } }, include: inc }); await audit(req, 'diary.create', 'DiaryPost', p.id, { title: p.title, published: p.published }); return full(p)
} })
route('put', '/admin/diaries/:id', { tag: T, summary: 'Edit a post. Its address stays the same', access: W, body: Post, async handler({ req, params, body, user }) {
  const o = await db.diaryPost.findUnique({ where: { id: params.id, deletedAt: null } }); if (!o) throw notFound('Post'); const { mediaIds, ...d } = body, create = await check(mediaIds, user.id, o.id)
  const p = await db.$transaction(async (tx) => { await tx.diaryMedia.deleteMany({ where: { postId: o.id } }); return tx.diaryPost.update({ where: { id: o.id }, data: { ...d, publishedAt: o.publishedAt ?? (d.published ? new Date() : null), media: { create } }, include: inc }) }); await audit(req, 'diary.edit', 'DiaryPost', p.id, { published: p.published }); return full(p)
} })
route('patch', '/admin/diaries/:id', { tag: T, summary: 'Publish, take down or feature a post', access: W, body: z.object({ published: z.boolean().optional(), featured: z.boolean().optional() }), async handler({ req, params, body }) { const o = await db.diaryPost.findUnique({ where: { id: params.id, deletedAt: null } }); if (!o) throw notFound('Post'); await db.diaryPost.update({ where: { id: o.id }, data: { ...body, ...(body.published && !o.publishedAt && { publishedAt: new Date() }) } }); await audit(req, 'diary.flags', 'DiaryPost', o.id, body) } })
route('delete', '/admin/diaries/:id', { tag: T, summary: 'Move a post to the recycle bin. It is no longer shown', access: W, handler: ({ req, params }) => toBin(req, 'diary', params.id) })
/* Only from the recycle bin: the post goes for good, with its photos and videos. */
export async function eraseDiary(id: string) {
  const p = await db.diaryPost.findUniqueOrThrow({ where: { id }, include: inc })
  await db.$transaction([db.diaryPost.delete({ where: { id: p.id } }), db.media.deleteMany({ where: { id: { in: p.media.map((m) => m.mediaId) } } })]); return p.media.flatMap(({ media: m }) => [m.key, m.thumbKey]).filter(Boolean) as string[]
}
