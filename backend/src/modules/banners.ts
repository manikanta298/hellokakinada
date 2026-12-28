import { z } from 'zod'
import type { Prisma } from '../generated/client.ts'
import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { ApiError, notFound } from '../lib/errors.ts'
import { route } from '../lib/http.ts'
import { setting, settingSchemas } from '../lib/settings.ts'
import { storage } from '../providers/storage.ts'
const T = 'admin banners', W = 'banners.write' as const, inc = { desktop: true, tablet: true, mobile: true } satisfies Prisma.HomeBannerInclude
type Full = Prisma.HomeBannerGetPayload<{ include: typeof inc }>
const pic = (m: Full['desktop']) => m && { id: m.id, url: storage.url(m.key), thumb: storage.url(m.thumbKey ?? m.key), width: m.width, height: m.height }
const now = () => { const d = new Date(); return { active: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: d } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: d } }] }, { OR: [{ desktopId: { not: null } }, { mobileId: { not: null } }, { tabletId: { not: null } }] }] } satisfies Prisma.HomeBannerWhereInput }
const state = (b: Full) => { const d = new Date(); return !b.active ? 'OFF' : b.startsAt && b.startsAt > d ? 'PLANNED' : b.endsAt && b.endsAt <= d ? 'ENDED' : 'LIVE' }
const full = (b: Full) => ({ ...b, desktop: pic(b.desktop), tablet: pic(b.tablet), mobile: pic(b.mobile), state: state(b) }), order = [{ sortOrder: 'asc' }, { createdAt: 'asc' }] satisfies Prisma.HomeBannerOrderByWithRelationInput[]
route('get', '/banners', { summary: 'Homepage banners to show now', access: 'public', async handler() {
  const o = await setting('banner'), items = await db.homeBanner.findMany({ where: now(), orderBy: order, include: inc, take: o.slider ? 10 : 1 })
  return { slider: o.slider, seconds: o.seconds, items: items.map((b) => ({ id: b.id, heading: b.heading, subtitle: b.subtitle, buttonText: b.buttonText, targetUrl: b.targetUrl, title: b.title, desktop: pic(b.desktop), tablet: pic(b.tablet), mobile: pic(b.mobile) })) }
} })
const text = (max: number) => z.string().trim().max(max, `At most ${max} letters.`).nullish().transform((v) => v || null), when = z.preprocess((v) => v || null, z.coerce.date().nullable()), file = z.string().nullish().transform((v) => v || null)
/* A page of our own (/jobs/) or a full web address. Nothing that could run code. */
const url = text(2000).refine((v) => !v || /^\/(?![/\\])/.test(v) || (/^https?:\/\//i.test(v) && URL.canParse(v)), 'Write a page such as /jobs-in-kakinada/ or a full address that starts with https://')
const In = z.object({ title: z.string().trim().min(2, 'Give the banner a name.').max(100), heading: text(100), subtitle: text(200), buttonText: text(40), targetUrl: url, desktopId: file, tabletId: file, mobileId: file, startsAt: when, endsAt: when, active: z.boolean().default(false) })
const field = (f: Record<string, string>) => new ApiError(422, 'VALIDATION', 'Please check the highlighted fields.', { fields: f })
async function check(b: Omit<z.infer<typeof In>, 'title'>) {
  if (b.startsAt && b.endsAt && b.endsAt <= b.startsAt) throw field({ endsAt: 'The end must be after the start.' }); if (b.buttonText && !b.targetUrl) throw field({ targetUrl: 'Say where the button leads.' })
  const ids = [...new Set([b.desktopId, b.tabletId, b.mobileId].filter(Boolean) as string[])]; if (b.active && !ids.length) throw field({ desktopId: 'Add a picture before switching the banner on.' })
  const ok = new Set((await db.media.findMany({ where: { id: { in: ids }, mime: { startsWith: 'image/' }, listingImage: null, diaryMedia: null }, select: { id: true } })).map((m) => m.id)); for (const k of ['desktopId', 'tabletId', 'mobileId'] as const) if (b[k] && !ok.has(b[k]!)) throw field({ [k]: 'Upload this picture again.' })
}
route('get', '/admin/banners', { tag: T, summary: 'All homepage banners, in the order they show', access: W, async handler() { return { options: await setting('banner'), items: (await db.homeBanner.findMany({ orderBy: order, include: inc })).map(full) } } })
route('post', '/admin/banners', { tag: T, summary: 'Add a banner at the end', access: W, status: 201, body: In, async handler({ req, body }) { await check(body); const last = await db.homeBanner.aggregate({ _max: { sortOrder: true } }), b = await db.homeBanner.create({ data: { ...body, sortOrder: (last._max.sortOrder ?? -1) + 1 }, include: inc }); await audit(req, 'banner.create', 'HomeBanner', b.id, { title: b.title, active: b.active }); return full(b) } })
route('put', '/admin/banners/order', { tag: T, summary: 'Set the order. Send every banner id once', access: W, body: z.object({ ids: z.array(z.string()).max(200) }), async handler({ req, body }) { const all = await db.homeBanner.findMany({ select: { id: true } }); if (all.length !== new Set(body.ids).size || all.some((x) => !body.ids.includes(x.id))) throw new ApiError(409, 'CHANGED', 'The banners have changed meanwhile. Reload the page and try again.'); await db.$transaction(body.ids.map((id, sortOrder) => db.homeBanner.update({ where: { id }, data: { sortOrder } }))); await audit(req, 'banner.order', 'HomeBanner', null, body) } })
route('put', '/admin/banners/options', { tag: T, summary: 'Slider on or off, and its speed', access: W, body: settingSchemas.banner, async handler({ req, body }) { await db.setting.upsert({ where: { key: 'banner' }, create: { key: 'banner', value: body }, update: { value: body } }); await audit(req, 'banner.options', 'HomeBanner', null, body) } })
route('put', '/admin/banners/:id', { tag: T, summary: 'Change a banner. Pictures can be replaced one at a time', access: W, body: In.partial(), async handler({ req, params, body }) {
  const o = await db.homeBanner.findUnique({ where: { id: params.id } }); if (!o) throw notFound('Banner'); const sent = Object.fromEntries(Object.entries(body).filter(([k]) => k in (req.body ?? {}))); await check({ ...o, ...sent } as any)
  const b = await db.homeBanner.update({ where: { id: o.id }, data: sent, include: inc }); await audit(req, 'banner.update', 'HomeBanner', b.id, { title: b.title, active: b.active }); return full(b)
} })
route('delete', '/admin/banners/:id', { tag: T, summary: 'Delete a banner. Its pictures stay in the media gallery', access: W, async handler({ req, params }) { const b = await db.homeBanner.findUnique({ where: { id: params.id } }); if (!b) throw notFound('Banner'); await db.homeBanner.delete({ where: { id: b.id } }); await audit(req, 'banner.delete', 'HomeBanner', b.id, { title: b.title }) } })
