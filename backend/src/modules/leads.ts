import { sendFile } from './chats.ts'
import { codeNo, leadCode, listingCode } from '../lib/code.ts'
import multer from 'multer'
import { blockedBetween } from './safety.ts'
import { z } from 'zod'
import type { Engagement } from '../generated/enums.ts'
import { audit } from '../lib/audit.ts'
import { db } from '../lib/db.ts'
import { ApiError, bad, notFound } from '../lib/errors.ts'
import { Page, paged, route, skip } from '../lib/http.ts'
import { notify } from '../lib/notify.ts'
import { hit } from '../lib/ratelimit.ts'
import { RESUME_MAX, resumeType, safeName } from '../lib/resume.ts'
import { setting, type Settings } from '../lib/settings.ts'
import { istDay, mobile } from '../lib/util.ts'
import { env } from '../config.ts'
import { conflict } from '../lib/errors.ts'
import { enqueue } from '../lib/queue.ts'
import { forwarder } from '../providers/sheets.ts'
import { freeBenefits, listingInclude, plan, publicWhere } from './listings.ts'

/* The rules as described by the owner: first appearance = View; again within one minute = Normal; a return after five minutes, or a ten-second stay = Engaged.
   The brief does not say what a return between one and five minutes is. It is treated as Normal. A level never goes down. */
export function classify(prev: { engagement: Engagement; lastSeenAt: Date } | null, now: Date, staySec: number, c: Settings['lead']): Engagement {
  if (staySec >= c.engagedStaySec || prev?.engagement === 'ENGAGED') return 'ENGAGED'
  if (!prev) return 'VIEW'
  if ((now.getTime() - prev.lastSeenAt.getTime()) / 1000 >= c.engagedReturnSec) return 'ENGAGED'
  return 'NORMAL'
}
const visitor = z.string().regex(/^[\w-]{8,64}$/), source = z.enum(['web', 'android', 'ios']).default('web')
const live = async (id: string) => { const l = await db.listing.findFirst({ where: { id, ...publicWhere() }, include: listingInclude() }); if (!l) throw notFound('Listing'); return l }

route('post', '/listings/:id/track', { tag: 'leads', summary: 'Record a view or a stay', access: 'public', body: z.object({ visitorKey: visitor, staySec: z.number().min(0).max(86400).optional() }), async handler({ req, params, body }) {
  await hit(`track:${req.ip}`, 600, 3600); const l = await live(params.id), c = await setting('lead')
  if (req.auth?.user.id === l.ownerId) return { engagement: null }
  const key = { listingId_visitorKey: { listingId: l.id, visitorKey: body.visitorKey } }, now = new Date(), prev = await db.listingVisitor.findUnique({ where: key })
  /* A stay report belongs to the visit already counted; it is not a new appearance. */
  const isStay = body.staySec != null
  const engagement = isStay ? (body.staySec! >= c.engagedStaySec ? 'ENGAGED' : prev?.engagement ?? 'VIEW') : classify(prev, now, 0, c)
  await db.listingVisitor.upsert({ where: key, create: { listingId: l.id, visitorKey: body.visitorKey, engagement }, update: { engagement, lastSeenAt: now, ...(!isStay && { visits: { increment: 1 } }) } })
  if (!isStay) { const day = istDay(now); await db.listingDaily.upsert({ where: { listingId_day: { listingId: l.id, day } }, create: { listingId: l.id, day, views: 1 }, update: { views: { increment: 1 } } }) }
  return { engagement }
} })
route('get', '/leads/config', { summary: 'Popup timing and consent wording', access: 'public', async handler() { const c = await setting('lead'); return { popupEnabled: c.popupEnabled, popupDelaySec: c.popupDelaySec, popupReappearSec: c.popupReappearSec, engagedStaySec: c.engagedStaySec, consentText: c.consentText } } })
/* A form with a file comes as multipart, one without as JSON. The file stays in memory until its content was checked, then goes to the database. */
const withResume = (req: any, res: any, next: any) => multer({ storage: multer.memoryStorage(), limits: { fileSize: RESUME_MAX, files: 1, fields: 20, fieldSize: 20_000 }, defParamCharset: 'utf8' }).single('resume')(req, res, (e: any) => next(e ? bad('RESUME', e.code === 'LIMIT_FILE_SIZE' ? 'The resume is larger than 1 MB. Please choose a smaller file.' : 'The resume could not be read. Please choose it again.') : undefined))
route('post', '/listings/:id/leads', { before: [withResume], tag: 'leads', summary: 'Send an enquiry, popup form or job application', access: 'public', status: 201, body: z.object({ type: z.enum(['ENQUIRY', 'POPUP', 'JOB_APPLICATION']), visitorKey: visitor, source, name: z.string().trim().min(2, 'Enter your name.').max(100), phone: z.string(), message: z.string().trim().max(2000).optional(), consent: z.preprocess((v) => (v === 'true' ? true : v), z.literal(true, 'Please agree before sending.')) }), async handler({ req, params, body }) {
  await hit(`lead:${req.ip}`, 20, 3600); const l = await live(params.id), phone = mobile(body.phone), c = await setting('lead'), file = req.file
  if (file && body.type !== 'JOB_APPLICATION') throw bad('RESUME', 'A resume can only be sent with a job application.')
  const mime = file && resumeType(file.buffer, file.originalname, file.mimetype); if (file && !mime) throw bad('RESUME', 'Upload the resume as a PDF, DOC or DOCX file.')
  if (req.auth && (await blockedBetween(req.auth.user.id, l.ownerId))) throw bad('GONE', 'You cannot send an enquiry to this member.')
  await hit(`lead:${phone}:${l.id}`, 3, 86400, 'You have already contacted this listing today.')
  const v = await db.listingVisitor.findUnique({ where: { listingId_visitorKey: { listingId: l.id, visitorKey: body.visitorKey } } })
  const lead = await db.$transaction(async (tx) => {
    const lead = await tx.lead.create({ data: { listingId: l.id, ownerId: l.ownerId, userId: req.auth?.user.id, visitorKey: body.visitorKey, type: body.type, source: body.source, name: body.name, phone, message: body.message, engagement: v?.engagement ?? 'VIEW', consentText: c.consentText, forwardState: forwarder ? 'PENDING' : 'NOT_CONFIGURED' } })
    if (file && mime) await tx.resume.create({ data: { leadId: lead.id, name: safeName(file.originalname), mime, bytes: file.size, data: new Uint8Array(file.buffer) } })
    if (forwarder) await queueForward(lead.id, tx)
    await tx.leadActivity.create({ data: { leadId: lead.id, action: 'CREATED' } })
    /* A signed-in applicant and the employer get a conversation about this job, with the application and its resume in it. */
    if (body.type === 'JOB_APPLICATION' && req.auth && req.auth.user.id !== l.ownerId) await tx.message.create({ data: { senderId: req.auth.user.id, recipientId: l.ownerId, listingId: l.id, leadId: lead.id, body: body.message ?? '' } })
    await notify({ userId: l.ownerId, type: 'LEAD', title: body.type === 'JOB_APPLICATION' ? 'New job application' : 'New enquiry', body: `${body.name} is interested in “${l.title}”.`, link: '/dashboard/leads/', dedupeKey: `lead:${lead.id}` }, tx)
    return lead
  })
  return { id: lead.id }
} })
route('post', '/listings/:id/contact', { tag: 'leads', summary: 'Reveal the phone number or WhatsApp link, and log it', access: 'public', body: z.object({ type: z.enum(['CALL', 'WHATSAPP', 'PHONE_REVEAL']), visitorKey: visitor, source }), async handler({ req, params, body }) {
  /* The same rule as on the screens, kept here as well: a number is given only to people who signed in, while staff keep that switch on. */
  if (!req.auth && (await setting('site')).loginToOpen) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in to see the contact number.')
  await hit(`contact:${req.ip}`, 40, 3600, 'You have opened many contacts. Please try again later.'); const l = await live(params.id)
  const b = plan(l)?.benefits ?? (await freeBenefits()), num = body.type === 'WHATSAPP' ? (b.whatsappButton ? l.whatsapp ?? l.phone : null) : l.phone
  if (!num) throw notFound('Contact number')
  const dup = await db.lead.findFirst({ where: { listingId: l.id, visitorKey: body.visitorKey, type: body.type, createdAt: { gt: new Date(Date.now() - 86400_000) } } })
  if (!dup && req.auth?.user.id !== l.ownerId) { const v = await db.listingVisitor.findUnique({ where: { listingId_visitorKey: { listingId: l.id, visitorKey: body.visitorKey } } }); await db.lead.create({ data: { listingId: l.id, ownerId: l.ownerId, userId: req.auth?.user.id, visitorKey: body.visitorKey, type: body.type, source: body.source, engagement: v?.engagement ?? 'VIEW', forwardState: 'NOT_NEEDED' } }) }
  return { phone: num, url: body.type === 'WHATSAPP' ? `https://wa.me/${num.slice(1)}?text=${encodeURIComponent(`Hello, I saw your ${l.title} listing on HelloKakinada.in and I am interested. Please share more details.`)}` : `tel:${num}` }
} })
/* Copies one lead to the owner's Google Sheet. It is FORWARDED only after Google confirmed the row; until then it waits, and after the last try it shows as FAILED with the reason. */
const queueForward = (id: string, tx?: any) => enqueue('lead.forward', { id }, { tx, uniqueKey: `lead:${id}`, maxAttempts: 8 })
export async function forwardLead({ id }: { id: string }, job: { last: boolean }) {
  const l = await db.lead.findUnique({ where: { id }, include: { listing: { include: { category: true, owner: { select: { name: true } } } } } })
  if (!l || l.forwardState === 'FORWARDED' || l.forwardState === 'NOT_NEEDED') return
  if (l.anonymisedAt) { await db.lead.update({ where: { id }, data: { forwardState: 'NOT_NEEDED', forwardError: 'Personal details were already erased' } }); return }
  if (!forwarder) { await db.lead.update({ where: { id }, data: { forwardState: 'NOT_CONFIGURED' } }); return }
  try {
    await forwarder.send({ id: l.id, date: new Date(l.createdAt.getTime() + 330 * 60_000).toISOString().slice(0, 19).replace('T', ' '), listing: l.listing.title, listingUrl: `${env.WEB_URL}/listing/${l.listing.slug}/`, category: l.listing.category.name, owner: l.listing.owner.name, type: l.type, name: l.name ?? '', phone: l.phone ?? '', message: l.message ?? '', engagement: l.engagement, source: l.source })
    await db.lead.update({ where: { id }, data: { forwardState: 'FORWARDED', forwardedAt: new Date(), forwardError: null, forwardAttempts: { increment: 1 } } })
  } catch (e: any) { await db.lead.update({ where: { id }, data: { forwardState: job.last ? 'FAILED' : 'PENDING', forwardError: String(e.message).slice(0, 1000), forwardAttempts: { increment: 1 } } }); throw e }
}
const AREA = { business: ['BUSINESS', 'SERVICE', 'CLASSIFIED', 'EVENT'], jobs: ['JOB', 'CANDIDATE'], property: ['PROPERTY_SALE', 'PROPERTY_RENT'] } as const
const LeadQ = Page.extend({ q: z.string().max(100).optional(), resume: z.enum(['1']).optional(), area: z.enum(['business', 'jobs', 'property']).optional(), forward: z.enum(['PENDING', 'FORWARDED', 'FAILED', 'NOT_CONFIGURED', 'NOT_NEEDED']).optional(), status: z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED', 'SPAM']).optional(), listingId: z.string().optional(), type: z.enum(['ENQUIRY', 'POPUP', 'WHATSAPP', 'CALL', 'PHONE_REVEAL', 'JOB_APPLICATION']).optional() })
const inc = { listing: { select: { id: true, no: true, module: true, title: true, slug: true, owner: { select: { name: true } } } }, activities: { orderBy: { createdAt: 'desc' as const } }, resume: { select: { name: true, bytes: true, mime: true } } }
const find = async (where: any, q: any) => { const [i, t] = await Promise.all([db.lead.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q), include: inc }), db.lead.count({ where })]); return paged(i.map(({ visitorKey, consentText, no, listing: { no: n, module, ...o }, ...l }) => ({ ...l, code: leadCode({ type: l.type, no }), listing: { ...o, code: listingCode({ module, no: n }) } })), t, q) }
/* Owners see their lead, not how it travels to the office sheet. */
const own = async (where: any, q: any) => { const r = await find(where, q); return { ...r, items: r.items.map(({ forwardState, forwardedAt, forwardAttempts, forwardError, ...l }) => l) } }
const filters = (q: z.infer<typeof LeadQ>) => ({ ...(q.q && { OR: [...[codeNo(q.q, 'enquiry')].filter(Boolean).map((no) => ({ no: no! })), ...[codeNo(q.q, 'listing')].filter(Boolean).map((no) => ({ listing: { no: no! } })), { name: { contains: q.q } }, { phone: { contains: q.q } }, { listing: { title: { contains: q.q } } }] }), ...(q.resume && { resume: { isNot: null } }), ...(q.status && { status: q.status }), ...(q.type && { type: q.type }), ...(q.forward && { forwardState: q.forward }), ...(q.area && { listing: { module: { in: [...AREA[q.area]] } } }), ...(q.listingId && { listingId: q.listingId }) })
route('get', '/me/leads', { tag: 'leads', summary: 'Enquiries on my listings', access: 'user', query: LeadQ, handler: ({ query, user }) => own({ ...filters({ ...query, forward: undefined }), ownerId: user.id }, query) })
/* Only the listing's owner and staff who may see leads get the file, never at a public address. */
const View = z.object({ view: z.enum(['1']).optional() })
async function sendResume(res: any, where: any, open: boolean) { const l = await db.lead.findFirst({ where, include: { resume: true } }); if (!l?.resume) throw notFound('Resume'); sendFile(res, l.resume, open) }
route('get', '/me/leads/:id/resume', { tag: 'leads', summary: 'Download the resume sent to my listing, or open a PDF with view=1', access: 'user', query: View, handler: ({ params, query, res, user }) => sendResume(res, { id: params.id, ownerId: user.id }, !!query.view) })
route('get', '/admin/leads/:id/resume', { tag: 'admin leads', summary: 'Download a resume (logged)', access: 'leads.read', query: View, async handler({ req, params, query, res }) { await audit(req, 'lead.resume', 'Lead', params.id); await sendResume(res, { id: params.id }, !!query.view) } })
const LeadPatch = z.object({ status: z.enum(['NEW', 'CONTACTED', 'CONVERTED', 'CLOSED', 'SPAM']).optional(), note: z.string().trim().max(1000).optional() })
async function patchLead(where: any, b: z.infer<typeof LeadPatch>, actorId: string) { const l = await db.lead.findFirst({ where }); if (!l) throw notFound('Enquiry'); await db.$transaction([...(b.status ? [db.lead.update({ where: { id: l.id }, data: { status: b.status } })] : []), db.leadActivity.create({ data: { leadId: l.id, actorId, action: b.status ? `STATUS_${b.status}` : 'NOTE', note: b.note } })]) }
route('patch', '/me/leads/:id', { tag: 'leads', summary: 'Update the follow-up status or add a note', access: 'user', body: LeadPatch, handler: ({ params, body, user }) => patchLead({ id: params.id, ownerId: user.id }, body, user.id) })
/* Cells starting with = + - @ are formulas to a spreadsheet; the quote mark keeps them as text. */
export const csv = (rows: Record<string, unknown>[], cols: string[]) => '\ufeff' + [cols.join(','), ...rows.map((r) => cols.map((c) => { let v = r[c] instanceof Date ? (r[c] as Date).toISOString() : String(r[c] ?? ''); if (/^[=+\-@\t\r]/.test(v) && !/^\+\d+$/.test(v)) v = "'" + v; return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v }).join(','))].join('\r\n')
const cols = ['createdAt', 'listing', 'type', 'name', 'phone', 'message', 'engagement', 'status', 'source']
const sendCsv = async (res: any, where: any) => { const l = await db.lead.findMany({ where, orderBy: { createdAt: 'desc' }, take: 20_000, include: { listing: { select: { title: true } } } }); res.type('text/csv').attachment('leads.csv').send(csv(l.map((x) => ({ ...x, listing: x.listing.title })), cols)) }
route('get', '/me/leads.csv', { tag: 'leads', summary: 'Download my enquiries', access: 'user', handler: ({ res, user }) => sendCsv(res, { ownerId: user.id }) })
route('get', '/admin/leads', { tag: 'admin leads', summary: 'All leads', access: 'leads.read', query: LeadQ, async handler({ query }) { const g = await db.lead.groupBy({ by: ['forwardState'], _count: true }); return { ...(await find(filters(query), query)), forwarding: { connected: !!forwarder, provider: forwarder?.name ?? null, counts: Object.fromEntries(g.map((x) => [x.forwardState, x._count])) } } } })
route('get', '/admin/leads.csv', { tag: 'admin leads', summary: 'Download all leads (logged)', access: 'leads.read', async handler({ req, res }) { await audit(req, 'leads.export', 'Lead', null); await sendCsv(res, {}) } })
/* Starts over for one lead, or for everything that is still waiting: used after the sheet is first connected or repaired. */
async function requeue(where: any) {
  if (!forwarder) throw conflict('SHEET_OFF', 'Google Sheets is not connected yet. Set LEAD_FORWARD_PROVIDER on the server first.')
  const l = await db.lead.findMany({ where: { ...where, forwardState: { in: ['FAILED', 'NOT_CONFIGURED', 'PENDING'] }, anonymisedAt: null }, select: { id: true }, take: 5000 }), keys = l.map((x) => `lead:${x.id}`)
  await db.backgroundJob.deleteMany({ where: { uniqueKey: { in: keys }, status: { in: ['DEAD', 'QUEUED'] } } })
  await db.lead.updateMany({ where: { id: { in: l.map((x) => x.id) } }, data: { forwardState: 'PENDING', forwardError: null } })
  for (const x of l) await queueForward(x.id)
  return { queued: l.length }
}
route('post', '/admin/leads/forward', { tag: 'admin leads', summary: 'Send every waiting or failed lead to the Google Sheet', access: 'settings.write', async handler({ req }) { const r = await requeue({}); await audit(req, 'leads.forward', 'Lead', null, r); return r } })
route('post', '/admin/leads/:id/forward', { tag: 'admin leads', summary: 'Send one lead to the Google Sheet again', access: 'leads.read', async handler({ req, params }) { const r = await requeue({ id: params.id }); if (!r.queued) throw conflict('NOTHING_TO_SEND', 'This lead does not need sending.'); await audit(req, 'lead.forward', 'Lead', params.id); return r } })
