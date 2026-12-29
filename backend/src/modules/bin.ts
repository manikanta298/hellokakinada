import type { Request } from 'express'
import { z } from 'zod'
import { audit } from '../lib/audit.ts'
import { code, codeNo, listingCode } from '../lib/code.ts'
import { db } from '../lib/db.ts'
import { conflict, forbidden, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import type { Permission } from '../lib/permissions.ts'
import { drop } from './gallery.ts'
import { eraseDiary } from './diaries.ts'
/* The recycle bin. Deleting takes something off the site and keeps it here, with its photos, enquiries and history. It stays until staff with the right to do so delete it for good; nothing goes by itself. */
const TYPES = ['listing', 'diary', 'page', 'banner'] as const
export type BinType = (typeof TYPES)[number]
const MAY: Record<BinType, Permission> = { listing: 'listings.moderate', diary: 'diaries.write', page: 'content.write', banner: 'banners.write' }, ENTITY = { listing: 'Listing', diary: 'DiaryPost', page: 'ContentPage', banner: 'HomeBanner' } as const
const gone = () => ({ deletedAt: new Date() }), back = { deletedAt: null, deletedById: null }
/* A listing in the bin counts as taken down, so no public page can show it. It remembers what it was. */
export async function binListing(id: string, actorId: string, reason: string) {
  await db.$transaction(async (tx) => {
    const l = await tx.listing.findFirst({ where: { id, deletedAt: null } }); if (!l) throw notFound('Listing')
    if (!(await tx.listing.updateMany({ where: { id, deletedAt: null, status: l.status }, data: { ...gone(), deletedById: actorId, binFrom: l.status, status: 'ARCHIVED' } })).count) throw conflict('CHANGED', 'Someone else changed this listing. Reload and try again.')
    await tx.listingStatusHistory.create({ data: { listingId: id, from: l.status, to: 'ARCHIVED', actorId, reason } })
  })
}
export async function restoreListing(id: string, actorId: string, owner?: string) {
  return db.$transaction(async (tx) => {
    const l = await tx.listing.findFirst({ where: { id, deletedAt: { not: null }, ...(owner && { ownerId: owner, deletedById: owner }) } }); if (!l) throw notFound('Listing')
    const was = l.binFrom ?? 'ARCHIVED', to = was === 'PUBLISHED' && l.expiresAt && l.expiresAt <= new Date() ? 'EXPIRED' : was
    await tx.listing.update({ where: { id }, data: { ...back, binFrom: null, status: to } }); await tx.listingStatusHistory.create({ data: { listingId: id, from: 'ARCHIVED', to, actorId, reason: 'Restored from the recycle bin' } }); return to
  })
}
export async function toBin(req: Request, type: BinType, id: string) {
  const by = { ...gone(), deletedById: req.auth!.user.id }, where = { id, deletedAt: null }
  if (type === 'listing') await binListing(id, by.deletedById, 'Moved to the recycle bin by staff')
  else { const n = type === 'diary' ? await db.diaryPost.updateMany({ where, data: { ...by, published: false } }) : type === 'page' ? await db.contentPage.updateMany({ where, data: { ...by, published: false } }) : await db.homeBanner.updateMany({ where, data: { ...by, active: false } }); if (!n.count) throw notFound() }
  await audit(req, 'bin.add', ENTITY[type], id)
}

// ───────────── For owners ─────────────
route('post', '/me/listings/:id/delete', { tag: 'dashboard', summary: 'Move my listing to my recycle bin', access: 'user', async handler({ params, user }) {
  const l = await db.listing.findFirst({ where: { id: params.id, ownerId: user.id, deletedAt: null } }); if (!l) throw notFound('Listing'); if (l.status === 'SUSPENDED') throw conflict('LOCKED', 'This listing is suspended.'); await binListing(l.id, user.id, 'Moved to the recycle bin by owner')
} })
route('get', '/me/bin', { tag: 'dashboard', summary: 'Listings I deleted', access: 'user', query: Page, async handler({ query, user }) {
  const where = { ownerId: user.id, deletedAt: { not: null }, deletedById: user.id }, [i, t] = await Promise.all([db.listing.findMany({ where, orderBy: { deletedAt: 'desc' }, ...skip(query), include: { category: { select: { name: true } } } }), db.listing.count({ where })])
  return paged(i.map((l) => ({ id: l.id, code: listingCode(l), title: l.title, category: l.category.name, was: l.binFrom, deletedAt: l.deletedAt })), t, query)
} })
route('post', '/me/bin/:id/restore', { tag: 'dashboard', summary: 'Bring my listing back as it was', access: 'user', async handler({ params, user }) { return { status: await restoreListing(params.id, user.id, user.id) } } })

// ───────────── For staff ─────────────
const T = 'admin recycle bin', One = z.object({ type: z.enum(TYPES), id: z.string() })
const need = (req: Request, t: BinType) => { if (!req.auth!.permissions.has(MAY[t])) throw forbidden() }
route('post', '/admin/bin', { tag: T, summary: 'Move a listing, diary post, page or banner to the recycle bin', access: 'admin', body: One, async handler({ req, body }) { need(req, body.type); await toBin(req, body.type, body.id) } })
route('get', '/admin/bin', { tag: T, summary: 'What is in the recycle bin, one kind at a time', access: 'admin', query: Page.extend({ type: z.enum(TYPES).optional(), q: z.string().max(100).optional() }), async handler({ req, query: q }) {
  const may = TYPES.filter((t) => req.auth!.permissions.has(MAY[t])), out = { deletedAt: { not: null } }; if (!may.length) throw forbidden()
  const counts = { listing: () => db.listing.count({ where: out }), diary: () => db.diaryPost.count({ where: out }), page: () => db.contentPage.count({ where: out }), banner: () => db.homeBanner.count({ where: out }) }, n = Object.fromEntries(await Promise.all(may.map(async (t) => [t, await counts[t]()] as const)))
  const type = q.type ?? may.find((t) => n[t]) ?? may[0]; need(req, type)
  const no = codeNo(q.q, type), where: any = { ...out, ...(q.q && { OR: [...(no ? [{ no }] : []), { title: { contains: q.q } }] }) }, a = { where, orderBy: { deletedAt: 'desc' as const }, ...skip(q) }
  const rows: any[] = type === 'listing' ? (await db.listing.findMany({ ...a, include: { category: { select: { name: true } }, owner: { select: { name: true } }, _count: { select: { leads: true, subscriptions: true } } } })).map((l) => ({ ...l, code: listingCode(l), about: `${l.category.name}, ${l.owner.name}`, was: l.binFrom, leads: l._count.leads, paid: l._count.subscriptions > 0 }))
    : type === 'diary' ? (await db.diaryPost.findMany({ ...a, include: { _count: { select: { media: true } } } })).map((p) => ({ ...p, code: code('diary', p.no), about: `${p._count.media} ${p._count.media === 1 ? 'file' : 'files'}` }))
    : type === 'page' ? (await db.contentPage.findMany(a)).map((p) => ({ ...p, code: code('page', p.no), about: `/${p.slug}/` })) : (await db.homeBanner.findMany(a)).map((b) => ({ ...b, code: code('banner', b.no), about: 'Homepage banner' }))
  const total = await ({ listing: db.listing, diary: db.diaryPost, page: db.contentPage, banner: db.homeBanner }[type] as any).count({ where }), who = new Map((await db.user.findMany({ where: { id: { in: rows.map((r) => r.deletedById).filter(Boolean) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]))
  return { ...paged(rows.map((r) => ({ id: r.id, type, code: r.code, title: r.title, about: r.about, was: r.was, leads: r.leads, paid: r.paid, deletedAt: r.deletedAt, deletedBy: who.get(r.deletedById) ?? null })), total, q), type, counts: n }
} })
route('post', '/admin/bin/restore', { tag: T, summary: 'Bring an item back. Listings return as they were; posts and pages as drafts; banners switched off', access: 'admin', body: One, async handler({ req, body: { type, id }, user }) {
  need(req, type); const where = { id, deletedAt: { not: null } }
  if (type === 'listing') await restoreListing(id, user.id); else if (!(type === 'diary' ? await db.diaryPost.updateMany({ where, data: back }) : type === 'page' ? await db.contentPage.updateMany({ where, data: back }) : await db.homeBanner.updateMany({ where, data: back })).count) throw notFound()
  await audit(req, 'bin.restore', ENTITY[type], id)
} })
route('post', '/admin/bin/erase', { tag: T, summary: 'Delete one item for good, with its photos and enquiries. This cannot be undone', access: 'bin.delete', body: One.extend({ confirm: z.literal(true) }), async handler({ req, body: { type, id } }) {
  need(req, type); const where = { id, deletedAt: { not: null } }; let title = '', files: string[] = []
  if (type === 'listing') {
    const l = await db.listing.findFirst({ where, include: { images: { include: { media: true } }, _count: { select: { subscriptions: true } } } }); if (!l) throw notFound('Listing'); if (l._count.subscriptions) throw conflict('HAS_PAYMENTS', 'This listing had a plan, so its payment records must be kept. It can stay in the recycle bin.')
    title = l.title; await db.$transaction([db.listing.delete({ where: { id } }), db.media.deleteMany({ where: { id: { in: l.images.map((i) => i.mediaId) } } })]); files = l.images.flatMap(({ media: m }) => [m.key, m.thumbKey]).filter(Boolean) as string[]
  } else if (type === 'diary') { const p = await db.diaryPost.findFirst({ where }); if (!p) throw notFound('Post'); title = p.title; files = await eraseDiary(id) }
  else if (type === 'page') { const p = await db.contentPage.findFirst({ where }); if (!p) throw notFound('Page'); title = p.title; await db.contentPage.delete({ where: { id } }) }
  else { const b = await db.homeBanner.findFirst({ where }); if (!b) throw notFound('Banner'); title = b.title; await db.homeBanner.delete({ where: { id } }) }
  await audit(req, 'bin.erase', ENTITY[type], id, { title }); await drop(files)
} })
