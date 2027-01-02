import multer from 'multer'
import { z } from 'zod'
import type { Prisma } from '../generated/client.ts'
import { leadCode, listingCode } from '../lib/code.ts'
import { db } from '../lib/db.ts'
import { face, faceSelect } from '../lib/face.ts'
import { bad, notFound } from '../lib/errors.ts'
import { route } from '../lib/http.ts'
import { notify } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
import { RESUME_MAX, resumeType, safeName } from '../lib/resume.ts'
import { publicWhere } from './listings.ts'
import { openImage } from './media.ts'
import { blockedBetween, blockedBy } from './safety.ts'
/* Conversations between two members, one for each listing. Text, photos and resumes only: no voice, video, stickers or GIFs. */
export const PHOTO_MAX = 5 * 1024 * 1024
const tag = 'messages', IMAGE = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], DOC = ['pdf', 'doc', 'docx'], ALLOWED = 'Send a photo (JPG, PNG, WebP or HEIC) or a resume (PDF, DOC or DOCX).'
export const between = (a: string, b: string): Prisma.MessageWhereInput => ({ OR: [{ senderId: a, recipientId: b }, { senderId: b, recipientId: a }] })
const inc = { file: { select: { kind: true, name: true, mime: true, bytes: true, width: true, height: true } }, lead: { select: { id: true, no: true, type: true, name: true, status: true, resume: { select: { name: true, bytes: true, mime: true } } } } } satisfies Prisma.MessageInclude
type Row = Prisma.MessageGetPayload<{ include: typeof inc }>
/* One line for a list of conversations. */
export const line = (m: { body: string; leadId?: string | null; file?: { kind: string; name: string } | null }) => (m.leadId ? 'Job application' : m.file ? (m.file.kind === 'IMAGE' ? 'Photo' : m.file.name) : '') + ((m.leadId || m.file) && m.body ? ': ' : '') + m.body
const about = { select: { id: true, no: true, module: true, title: true, slug: true, status: true, ownerId: true } }
const card = (l: Prisma.ListingGetPayload<typeof about> | null) => l && { id: l.id, code: listingCode(l), title: l.title, slug: l.slug, job: l.module === 'JOB', live: l.status === 'PUBLISHED' }

/* Their app or browser asked for news, so what was sent to them has arrived. */
export const arrived = (me: string) => db.message.updateMany({ where: { recipientId: me, deliveredAt: null }, data: { deliveredAt: new Date() } })
route('get', '/me/chats', { tag, summary: 'My conversations, one for each member and listing, newest first', access: 'user', async handler({ user }) {
  await arrived(user.id); const out = await blockedBy(user.id), rows = await db.message.findMany({ where: { OR: [{ senderId: user.id, recipientId: { notIn: out } }, { recipientId: user.id, senderId: { notIn: out } }] }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 3000, include: { ...inc, listing: about } }), t = new Map<string, any>()
  for (const m of rows) {
    const who = m.senderId === user.id ? m.recipientId : m.senderId, k = `${who}|${m.listingId ?? ''}`, mine = m.senderId === user.id
    const x = t.get(k) ?? { userId: who, listing: card(m.listing), owner: m.listing?.ownerId === user.id, last: { text: line(m).slice(0, 140), at: m.createdAt, mine, read: !!m.readAt, delivered: !!(m.deliveredAt ?? m.readAt) }, unread: 0 }; if (!mine && !m.readAt) x.unread++; t.set(k, x)
  }
  const who = new Map((await db.user.findMany({ where: { id: { in: [...new Set([...t.values()].map((x) => x.userId))] } }, select: faceSelect })).map((u) => [u.id, face(u)])); return [...t.values()].map((x) => ({ ...x, ...(who.get(x.userId) ?? { name: 'Member', slug: null, photo: null, verified: false }) }))
} })
const show = (m: Row, me: string, names: Record<string, string>) => ({
  id: m.id, body: m.body, mine: m.senderId === me, readAt: m.readAt, deliveredAt: m.deliveredAt ?? m.readAt, createdAt: m.createdAt, file: m.file,
  application: m.leadId ? { code: m.lead && leadCode(m.lead), status: m.senderId === me ? undefined : m.lead?.status, from: m.lead?.name ?? names[m.senderId], to: names[m.recipientId], resume: m.lead?.resume ?? null } : null,
})
/* Which listing a conversation is about: “none” is for the few old ones that never named one. */
const Which = z.string().max(40).optional()
async function pick(me: string, other: string, listing?: string) {
  if (listing) return listing === 'none' ? null : listing
  const m = await db.message.findFirst({ where: between(me, other), orderBy: { createdAt: 'desc' }, select: { listingId: true } }); if (!m) throw notFound('Conversation'); return m.listingId
}
route('get', '/me/chats/:userId', { tag, summary: 'One conversation; opening it marks it as read. Without a listing, the latest with this member', access: 'user', query: z.object({ listing: Which, limit: z.coerce.number().int().min(1).max(500).default(40) }), async handler({ params, query, user }) {
  const listingId = await pick(user.id, params.userId, query.listing), where = { ...between(user.id, params.userId), listingId }
  const [rows, total, who, l, blocked] = await Promise.all([db.message.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: query.limit, include: inc }), db.message.count({ where }), db.user.findUnique({ where: { id: params.userId }, select: { ...faceSelect, status: true } }), listingId ? db.listing.findUnique({ where: { id: listingId }, ...about }) : null, blockedBy(user.id)]); if (!total) throw notFound('Conversation')
  await db.message.updateMany({ where: { senderId: params.userId, recipientId: user.id, listingId, readAt: null }, data: { readAt: new Date() } }); await arrived(user.id)
  const names = { [user.id]: user.name, [params.userId]: who?.name ?? 'Member' }
  return { userId: params.userId, slug: null, photo: null, verified: false, ...(who && face(who)), name: names[params.userId], page: !!who && !!(await db.listing.findFirst({ where: { ownerId: params.userId, ...publicWhere() }, select: { id: true } })), active: who?.status === 'ACTIVE', blocked: blocked.includes(params.userId), listing: card(l), owner: l?.ownerId === user.id, total, items: rows.reverse().map((m) => show(m, user.id, names)) }
} })

const receive = (req: any, res: any, next: any) => multer({ storage: multer.memoryStorage(), limits: { fileSize: PHOTO_MAX, files: 1, fields: 5, fieldSize: 20_000 }, defParamCharset: 'utf8' }).single('file')(req, res, (e: any) => next(e ? bad('FILE', e.code === 'LIMIT_FILE_SIZE' ? 'The file is too large. A photo can be at most 5 MB and a resume at most 1 MB.' : 'The file could not be read. Please choose it again.') : undefined))
/* The content decides, not the name. Photos are written anew, which removes hidden details such as the place they were taken. */
async function readFile(f: Express.Multer.File): Promise<Omit<Prisma.MessageFileUncheckedCreateInput, 'messageId'>> {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(f.originalname)?.[1]?.toLowerCase() ?? '', name = safeName(f.originalname)
  if (DOC.includes(ext)) { if (f.size > RESUME_MAX) throw bad('FILE', 'The resume is larger than 1 MB. Please choose a smaller file.'); const mime = resumeType(f.buffer, f.originalname, f.mimetype); if (!mime) throw bad('FILE', 'This is not a proper PDF, DOC or DOCX file. Please save it again and retry.'); return { kind: 'DOC', name, mime, bytes: f.size, data: new Uint8Array(f.buffer) } }
  if (!IMAGE.includes(ext) || (f.mimetype && f.mimetype !== 'application/octet-stream' && !f.mimetype.startsWith('image/')) || f.mimetype === 'image/gif') throw bad('FILE', `This kind of file cannot be sent. ${ALLOWED}`)
  const img = await openImage(f.buffer); try {
    const full = await img.clone().rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true }), thumb = await img.clone().rotate().resize(560, 560, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 72 }).toBuffer()
    return { kind: 'IMAGE', name: name.replace(/\.[^.]+$/, '') + '.webp', mime: 'image/webp', bytes: full.data.length, width: full.info.width, height: full.info.height, data: new Uint8Array(full.data), thumb: new Uint8Array(thumb) }
  } catch { throw bad('FILE', 'This photo is damaged. Please try another.') }
}
/* Every way of writing goes through here: the website, the app and an answer from either. */
export async function say(user: { id: string; name: string }, b: { to?: string; listing?: string | null; body: string; file?: Express.Multer.File }) {
  await hit(`msg:${user.id}`, 240, 3600, 'You are sending messages very quickly. Please wait a little.'); let to = b.to, listingId: string | null
  if (!to) { const l = b.listing ? await db.listing.findFirst({ where: { id: b.listing, ...publicWhere() }, select: { id: true, ownerId: true } }) : null; if (!l) throw notFound('Listing'); to = l.ownerId; listingId = l.id }
  /* A conversation always starts from a published listing, so members cannot be messaged out of the blue. */
  else { listingId = await pick(user.id, to, b.listing === null ? 'none' : b.listing); if (!(await db.message.findFirst({ where: { ...between(user.id, to), listingId }, select: { id: true } }))) throw notFound('Conversation') }
  if (to === user.id) throw bad('SELF', 'This is your own listing.'); if (!(await db.user.findFirst({ where: { id: to, status: 'ACTIVE' } }))) throw bad('GONE', 'This member can no longer be messaged.')
  /* The same answer whoever did the blocking, except to the one who did it. */
  if ((await blockedBy(user.id)).includes(to)) throw bad('BLOCKED', 'You have blocked this member. Unblock them to write.'); if (await blockedBetween(user.id, to)) throw bad('GONE', 'This member can no longer be messaged.')
  if (b.file) await hit(`msgfile:${user.id}`, 40, 3600, 'You have sent many files. Please wait a little.'); const file = b.file && (await readFile(b.file))
  const m = await db.message.create({ data: { senderId: user.id, recipientId: to, listingId, body: b.body, ...(file && { file: { create: file } }) }, include: inc })
  /* One notice per ten minutes of a conversation, not one per line. */
  await notify({ userId: to, type: 'MESSAGE', title: `Message from ${user.name}`, body: line(m).slice(0, 140), link: `/dashboard/messages/?with=${user.id}&listing=${listingId ?? 'none'}`, dedupeKey: `msg:${user.id}:${to}:${listingId ?? ''}:${Math.floor(Date.now() / 600_000)}` })
  return { id: m.id, userId: to, listingId }
}
route('post', '/me/chats/:userId', { before: [receive], tag, summary: 'Answer in a conversation: text, a photo (5 MB) or a resume (1 MB) in the field “file”', access: 'user', status: 201, multipart: true, body: z.object({ listing: Which, body: z.string().trim().max(4000, 'A message can have at most 4,000 letters.').default('') }), async handler({ req, params, body, user }) {
  if (!body.body && !req.file) throw bad('EMPTY', 'Write a message or choose a file.'); return say(user, { to: params.userId, listing: body.listing, body: body.body, file: req.file })
} })
/* Only the two people in the conversation get the file. */
route('get', '/me/chats/files/:messageId', { tag, summary: 'A photo or resume from one of my conversations. small=1 for a small picture, view=1 to open a PDF in the browser', access: 'user', query: z.object({ small: z.enum(['1']).optional(), view: z.enum(['1']).optional() }), async handler({ params, query, res, user }) {
  const m = await db.message.findFirst({ where: { id: params.messageId, OR: [{ senderId: user.id }, { recipientId: user.id }] }, include: { file: true, lead: { include: { resume: true } } } }), f = m?.file ?? m?.lead?.resume; if (!f) throw notFound('File')
  const img = 'kind' in f && f.kind === 'IMAGE'; sendFile(res, { name: f.name, mime: f.mime, data: img && query.small && 'thumb' in f && f.thumb ? f.thumb : f.data }, img || !!query.view)
} })
/* Photos and PDFs may open in the browser; everything else is a download. Never kept by anything on the way. */
export function sendFile(res: any, f: { name: string; mime: string; data: Uint8Array }, open: boolean) {
  const inline = open && ['image/webp', 'application/pdf'].includes(f.mime); res.set({ 'content-type': f.mime, 'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]|["\\%]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16))}`, 'cache-control': f.mime === 'image/webp' ? 'private, max-age=86400' : 'private, no-store', 'x-content-type-options': 'nosniff', 'content-security-policy': inline ? "default-src 'none'; frame-ancestors 'none'" : "default-src 'none'; sandbox" }).send(Buffer.from(f.data))
}
