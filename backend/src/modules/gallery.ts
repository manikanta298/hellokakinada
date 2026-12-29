import { z } from 'zod'
import { env } from '../config.ts'
import { Prisma } from '../generated/client.ts'
import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { ApiError, notFound } from '../lib/errors.ts'
import { Page, paged, route } from '../lib/http.ts'
import { enqueue } from '../lib/queue.ts'
import { storage } from '../providers/storage.ts'
/* One view over every file people have sent: photos and videos (table Media, bytes in the storage) and resumes (table Resume, bytes in the database, never public). */
const T = 'admin media', { sql, join, empty } = Prisma, DB = 'Database (private)', PLACE = env.STORAGE_PROVIDER === 's3' ? `Cloud storage (${env.S3_BUCKET})` : 'This server'
const sees = (req: any) => req.auth!.permissions.has('leads.read') as boolean
const FILES = (resumes: boolean) => sql`(
  SELECT 'media' src, m.id, m.originalName name, m.mime, m.bytes, m.width, m.height, m.\`key\` path, m.thumbKey, m.uploadedAs, m.createdAt, u.id userId, u.name userName, u.email userEmail, l.id listingId, l.title listingTitle, l.slug listingSlug, l.module,
    d.postId diaryId, p.title diaryTitle, (SELECT a.id FROM User a WHERE a.avatarKey IN (m.\`key\`, m.thumbKey) LIMIT 1) avatarOf
  FROM Media m LEFT JOIN User u ON u.id = m.uploaderId LEFT JOIN ListingImage i ON i.mediaId = m.id LEFT JOIN Listing l ON l.id = i.listingId LEFT JOIN DiaryMedia d ON d.mediaId = m.id LEFT JOIN DiaryPost p ON p.id = d.postId
  ${resumes ? sql`UNION ALL SELECT 'resume', r.leadId, r.name, r.mime, r.bytes, NULL, NULL, NULL, NULL, 'APPLICANT', r.createdAt, u.id, COALESCE(e.name, u.name), u.email, l.id, l.title, l.slug, l.module, NULL, NULL, NULL
  FROM Resume r JOIN Lead e ON e.id = r.leadId LEFT JOIN User u ON u.id = e.userId LEFT JOIN Listing l ON l.id = e.listingId` : empty}) f`
const KINDS = { image: sql`f.mime LIKE 'image/%'`, video: sql`f.mime LIKE 'video/%'`, pdf: sql`f.mime = 'application/pdf'`, resume: sql`f.src = 'resume'`, document: sql`f.mime NOT LIKE 'image/%' AND f.mime NOT LIKE 'video/%'`, profile: sql`f.avatarOf IS NOT NULL`, business: sql`f.mime LIKE 'image/%' AND f.module IN ('BUSINESS', 'SERVICE')`, property: sql`f.mime LIKE 'image/%' AND f.module IN ('PROPERTY_SALE', 'PROPERTY_RENT')`, job: sql`(f.src = 'resume' OR f.module = 'JOB')`, unused: sql`1 = 1` } as const
const ORDER = { newest: sql`f.createdAt DESC, f.id`, oldest: sql`f.createdAt ASC, f.id`, largest: sql`f.bytes DESC, f.id`, smallest: sql`f.bytes ASC, f.id` } as const
const day = z.string().regex(/^\d{4}-\d\d-\d\d$/).optional(), word = z.string().trim().max(120).optional(), mb = z.coerce.number().min(0).max(100_000).optional()
const Q = Page.extend({ kind: z.enum(Object.keys(KINDS) as [keyof typeof KINDS]).optional(), q: word, user: word, listing: word, type: word, from: day, to: day, minMb: mb, maxMb: mb, sort: z.enum(Object.keys(ORDER) as [keyof typeof ORDER]).default('newest'), limit: z.coerce.number().int().min(1).max(100).default(24) })
const like = (v: string) => `%${v.replace(/[\\%_]/g, (c) => '\\' + c)}%`
function where(q: z.infer<typeof Q>) {
  const w: Prisma.Sql[] = [sql`1 = 1`]; if (q.kind === 'unused') w.push(sql`f.src = 'media' AND f.listingId IS NULL AND f.diaryId IS NULL AND f.avatarOf IS NULL AND NOT EXISTS (SELECT 1 FROM HomeBanner b WHERE f.id IN (b.desktopId, b.tabletId, b.mobileId)) AND NOT EXISTS (SELECT 1 FROM Advertisement a WHERE a.imageKey = f.path) AND NOT EXISTS (SELECT 1 FROM ContentPage c WHERE c.html LIKE CONCAT('%', SUBSTRING_INDEX(f.path, '.', 1), '%'))`); else if (q.kind) w.push(KINDS[q.kind])
  if (q.q) w.push(sql`(f.name LIKE ${like(q.q)} OR f.path LIKE ${like(q.q)} OR f.id = ${q.q})`); if (q.user) w.push(sql`(f.userName LIKE ${like(q.user)} OR f.userEmail LIKE ${like(q.user)} OR f.userId = ${q.user})`); if (q.listing) w.push(sql`(f.listingTitle LIKE ${like(q.listing)} OR f.listingId = ${q.listing})`)
  if (q.type) w.push(sql`(f.mime LIKE ${like(q.type)} OR f.name LIKE ${'%.' + q.type.replace(/^\./, '').replace(/[\\%_]/g, '')} OR f.path LIKE ${'%.' + q.type.replace(/^\./, '').replace(/[\\%_]/g, '')})`)
  /* Days are days in India. */
  if (q.from) w.push(sql`f.createdAt >= ${new Date(q.from + 'T00:00:00+05:30')}`); if (q.to) w.push(sql`f.createdAt < ${new Date(+new Date(q.to + 'T00:00:00+05:30') + 86400_000)}`); if (q.minMb != null) w.push(sql`f.bytes >= ${Math.round(q.minMb * 1048576)}`); if (q.maxMb != null) w.push(sql`f.bytes <= ${Math.round(q.maxMb * 1048576)}`)
  return join(w, ' AND ')
}
type Row = { src: 'media' | 'resume'; id: string; name: string | null; mime: string; bytes: number; width: number | null; height: number | null; path: string | null; thumbKey: string | null; uploadedAs: string | null; createdAt: Date; userId: string | null; userName: string | null; userEmail: string | null; listingId: string | null; listingTitle: string | null; listingSlug: string | null; module: string | null; diaryId: string | null; diaryTitle: string | null; avatarOf: string | null }
type Use = { where: string; title: string; id: string; block?: string }
/* Every place that shows a file. `block` means it cannot be taken away here without breaking something. */
async function uses(rows: Row[]) {
  const ids = rows.filter((r) => r.src === 'media').map((r) => r.id), keys = rows.map((r) => r.path).filter(Boolean) as string[], out = new Map<string, Use[]>(rows.map((r) => [r.id, []]))
  const [banners, ads, pages] = await Promise.all([db.homeBanner.findMany({ where: { OR: [{ desktopId: { in: ids } }, { tabletId: { in: ids } }, { mobileId: { in: ids } }] } }), db.advertisement.findMany({ where: { imageKey: { in: keys } }, select: { id: true, title: true, imageKey: true } }), ids.length ? db.contentPage.findMany({ where: { html: { contains: '/20' } }, select: { id: true, title: true, html: true } }) : []])
  for (const r of rows) {
    const u = out.get(r.id)!; if (r.src === 'resume') { u.push({ where: 'Job application', title: r.listingTitle ?? 'A listing that is gone', id: r.id }); continue }
    if (r.listingId) u.push({ where: 'Listing', title: r.listingTitle!, id: r.listingId }); if (r.diaryId) u.push({ where: 'HK Diaries', title: r.diaryTitle!, id: r.diaryId }); if (r.avatarOf) u.push({ where: 'Profile picture', title: r.avatarOf, id: r.avatarOf })
    for (const b of banners) if ([b.desktopId, b.tabletId, b.mobileId].includes(r.id)) u.push({ where: 'Homepage banner', title: b.title, id: b.id })
    for (const a of ads) if (a.imageKey === r.path) u.push({ where: 'Paid ad', title: a.title, id: a.id, block: 'A customer’s ad uses this picture, so it cannot be deleted here.' })
    const stem = r.path!.replace(/\.\w+$/, ''); for (const p of pages) if (p.html.includes(stem)) u.push({ where: 'Page', title: p.title, id: p.id, block: 'A page shows this picture. Take it out of the page first, under Pages and redirects.' })
  }
  return out
}
const view = (r: Row, u: Use[], there: boolean) => ({ src: r.src, id: r.id, name: r.name, mime: r.mime, ext: (r.name ?? r.path ?? '').match(/\.([a-z0-9]{1,8})$/i)?.[1]?.toLowerCase() ?? null, kind: r.mime.startsWith('image/') ? 'image' : r.mime.startsWith('video/') ? 'video' : 'document', bytes: Number(r.bytes), width: r.width, height: r.height, createdAt: r.createdAt,
  url: r.path && storage.url(r.path), thumb: r.path && storage.url(r.thumbKey ?? r.path), storage: r.src === 'resume' ? DB : PLACE, path: r.path, uploadedAs: r.uploadedAs, uploader: r.userId || r.userName ? { id: r.userId, name: r.userName, email: r.userEmail } : null, listing: r.listingId ? { id: r.listingId, title: r.listingTitle, slug: r.listingSlug } : null, uses: u, status: !there ? 'MISSING' : u.length ? 'IN_USE' : 'UNUSED' })
const show = async (rows: Row[]) => { const u = await uses(rows); return Promise.all(rows.map(async (r) => view(r, u.get(r.id)!, !r.path || (await storage.has(r.path).catch(() => true))))) }
route('get', '/admin/media', { tag: T, summary: 'Every uploaded file, with filters. Resumes only for staff who may see leads', access: 'media.read', query: Q, async handler({ req, query: q }) {
  const F = FILES(sees(req)), w = where(q), [rows, [{ n }]] = await Promise.all([db.$queryRaw<Row[]>`SELECT f.* FROM ${F} WHERE ${w} ORDER BY ${ORDER[q.sort]} LIMIT ${q.limit} OFFSET ${(q.page - 1) * q.limit}`, db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*) n FROM ${F} WHERE ${w}`]); return paged(await show(rows), Number(n), q)
} })
route('get', '/admin/media/stats', { tag: T, summary: 'Counts and sizes of all files', access: 'media.read', async handler({ req }) {
  const F = FILES(sees(req)), g = await db.$queryRaw<{ k: string; n: bigint; b: any }[]>`SELECT CASE WHEN f.mime LIKE 'image/%' THEN 'image' WHEN f.mime LIKE 'video/%' THEN 'video' ELSE 'document' END k, COUNT(*) n, SUM(f.bytes) b FROM ${F} GROUP BY k`, [p] = await db.$queryRaw<{ people: bigint; unknown: any }[]>`SELECT COUNT(DISTINCT f.userId) people, SUM(f.userId IS NULL) unknown FROM ${F}`
  const t = (k: string) => { const x = g.find((y) => y.k === k); return { files: Number(x?.n ?? 0), bytes: Number(x?.b ?? 0) } }, by = { image: t('image'), video: t('video'), document: t('document') }, sum = (k: 'files' | 'bytes') => by.image[k] + by.video[k] + by.document[k]
  const top = await db.$queryRaw<Row[]>`SELECT f.* FROM ${F} ORDER BY f.bytes DESC, f.id LIMIT 5`; return { files: sum('files'), bytes: sum('bytes'), by, uploaders: Number(p.people), unknown: Number(p.unknown ?? 0), largest: await show(top), resumes: sees(req), storage: PLACE }
} })
/* Compares the storage itself with the database. Files that an upload is writing right now are left out. */
async function compare() {
  const [files, rows, faces, ads, pages] = await Promise.all([storage.list(), db.media.findMany({ select: { key: true, thumbKey: true } }), db.user.findMany({ where: { avatarKey: { not: null } }, select: { avatarKey: true } }), db.advertisement.findMany({ select: { imageKey: true } }), db.contentPage.findMany({ select: { html: true } })])
  const known = new Set([...rows.flatMap((r) => [r.key, r.thumbKey]), ...faces.map((f) => f.avatarKey), ...ads.map((a) => a.imageKey)]), text = pages.map((p) => p.html).join('\n'), there = new Set(files.map((f) => f.key))
  return { files, lost: rows.filter((r) => !there.has(r.key)).length, extra: files.filter((f) => !known.has(f.key) && !text.includes(f.key) && +f.at < Date.now() - 3600_000) }
}
route('get', '/admin/media/check', { tag: T, summary: 'Compare the storage with the records: files nobody recorded, and records whose file is gone', access: 'media.read', async handler() { const c = await compare(); return { files: c.files.length, bytes: c.files.reduce((n, f) => n + f.bytes, 0), missing: c.lost, unrecorded: c.extra.length, unrecordedBytes: c.extra.reduce((n, f) => n + f.bytes, 0), items: c.extra.sort((a, b) => b.bytes - a.bytes).slice(0, 100).map((f) => ({ key: f.key, bytes: f.bytes, at: f.at, url: storage.url(f.key) })), storage: PLACE } } })
route('post', '/admin/media/check/delete', { tag: T, summary: 'Delete files that have no record', access: 'media.delete', body: z.object({ keys: z.array(z.string().max(400)).min(1).max(100) }), async handler({ req, body }) { const ok = new Set((await compare()).extra.map((f) => f.key)), keys = body.keys.filter((k) => ok.has(k)); if (!keys.length) throw new ApiError(409, 'CHANGED', 'These files are in use now, or already gone. Check again.'); await drop(keys); await audit(req, 'media.delete', 'Storage', null, { keys }); return { deleted: keys.length } } })
const Pick = z.object({ items: z.array(z.object({ src: z.enum(['media', 'resume']), id: z.string().max(191) })).min(1).max(100) })
async function pick(req: any, items: z.infer<typeof Pick>['items']) { const ids = (s: string) => items.filter((i) => i.src === s).map((i) => i.id), m = ids('media'), r = sees(req) ? ids('resume') : [], or = [...(m.length ? [sql`(f.src = 'media' AND f.id IN (${join(m)}))`] : []), ...(r.length ? [sql`(f.src = 'resume' AND f.id IN (${join(r)}))`] : [])]; return or.length ? db.$queryRaw<Row[]>`SELECT f.* FROM ${FILES(sees(req))} WHERE ${join(or, ' OR ')}` : [] }
/* The database goes first, so nothing on the site points at a file that is about to go. A file the storage does not let go of now is tried again later. */
export async function removeFiles({ keys }: { keys: string[] }) { for (const k of keys) await storage.remove(k) }
export async function drop(keys: string[]) { const left: string[] = []; for (const k of keys) await storage.remove(k).catch((e) => { console.error('[media] file not removed yet', k, e.message); left.push(k) }); if (left.length) await enqueue('media.remove', { keys: left }, { runAt: new Date(Date.now() + 60_000), maxAttempts: 8 }); return left }
route('post', '/admin/media/delete', { tag: T, summary: 'Delete files. Without confirm=true, files in use are not touched and their uses are listed', access: 'media.delete', body: Pick.extend({ confirm: z.boolean().default(false) }), async handler({ req, body }) {
  const rows = await pick(req, body.items), u = await uses(rows), done: string[] = [], kept: { id: string; name: string | null; reason: string; uses: Use[] }[] = [], late: string[] = []
  for (const r of rows) {
    const x = u.get(r.id)!, stop = x.find((y) => y.block); if (stop || (x.length && !body.confirm)) { kept.push({ id: r.id, name: r.name ?? r.path, reason: stop?.block ?? 'This file is in use.', uses: x }); continue }
    try {
      await db.$transaction(async (tx) => {
        if (r.src === 'resume') await tx.resume.delete({ where: { leadId: r.id } })
        else {
          await tx.listingImage.deleteMany({ where: { mediaId: r.id } }); await tx.diaryMedia.deleteMany({ where: { mediaId: r.id } }); await tx.user.updateMany({ where: { avatarKey: { in: [r.path!, r.thumbKey ?? r.path!] } }, data: { avatarKey: null } }); await tx.media.delete({ where: { id: r.id } })
          /* A diary post or a banner with nothing left to show is taken down instead of standing empty. */
          if (r.diaryId) await tx.diaryPost.updateMany({ where: { id: r.diaryId, media: { none: {} } }, data: { published: false } }); await tx.homeBanner.updateMany({ where: { active: true, desktopId: null, tabletId: null, mobileId: null }, data: { active: false } })
        }
        await audit(req, 'media.delete', r.src === 'resume' ? 'Resume' : 'Media', r.id, { name: r.name, path: r.path, uses: x.map((y) => `${y.where}: ${y.title}`) }, tx)
      }); done.push(r.id); if (r.path) late.push(...(await drop([r.path, r.thumbKey].filter(Boolean) as string[])))
    } catch (e: any) { console.error('[media] delete', r.id, e.message); kept.push({ id: r.id, name: r.name ?? r.path, reason: 'The file could not be deleted. Please try again.', uses: x }) }
  }
  const gone = body.items.length - rows.length; return { deleted: done, kept, gone, later: late.length }
} })
route('get', '/admin/media/:src/:id', { tag: T, summary: 'One file with everything known about it', access: 'media.read', async handler({ req, params }) { const s = z.enum(['media', 'resume']).safeParse(params.src); const [r] = s.success ? await pick(req, [{ src: s.data, id: params.id }]) : []; if (!r) throw notFound('File'); return (await show([r]))[0] } })
