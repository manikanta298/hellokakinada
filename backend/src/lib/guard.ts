import { isIP } from 'node:net'
import type { NextFunction, Request, Response } from 'express'
import { env } from '../config.ts'
import { hmac, safeEqual } from './crypto.ts'
import { db, json } from './db.ts'
import { ApiError } from './errors.ts'
import { mailer, mailFrom } from './mail.ts'
import { notifyStaff } from './notify.ts'
import { setting } from './settings.ts'
/* The outer layer, in front of every other check: shuts out addresses that attack, slows floods, writes down what was tried and tells the owner at once. */
export const KINDS = { PROBE: 'Looking for weak spots', BLOCKED: 'Address shut out', FLOOD: 'Far too many requests', LOGIN_FAILED: 'Wrong password (member)', ADMIN_FAILED: 'Wrong password (admin panel)', ADMIN_CODE_FAILED: 'Right admin password, wrong code', ADMIN_NEW_DEVICE: 'Admin sign-in from a new device', BAD_SIGNATURE: 'Forged message from a payment or message company', DENIED: 'Staff member tried something their role does not allow', CHANGE: 'Important change in the admin panel', EMERGENCY: 'Emergency button used' } as const
export type Kind = keyof typeof KINDS
/* What the alert says to do. Written so that someone woken at night knows the first step. */
const ADVICE: Record<Kind, string> = {
  PROBE: 'Nothing was opened. No action is needed.', BLOCKED: 'It was shut out by itself for an hour. No action is needed unless this keeps happening.', FLOOD: 'The extra requests were refused. If the website feels slow, turn on “Visitors can only look” on the Security page.',
  LOGIN_FAILED: 'Someone may be guessing members’ passwords. Tries are limited. Watch the Security page.', ADMIN_FAILED: 'If it was not you or your staff, someone is trying to enter the admin panel. They still need the code sent to your email.', ADMIN_CODE_FAILED: 'Someone typed the CORRECT admin password but not the code. If it was not you, change that password now.',
  ADMIN_NEW_DEVICE: 'If it was not you or your staff, open the Security page, press “Sign out all staff”, then change the password.', BAD_SIGNATURE: 'It was refused. If payments or messages stop arriving, check the secret under Integrations.', DENIED: 'It was refused. Ask the staff member if this continues.', CHANGE: 'If nobody on your team did this, press “Sign out all staff” on the Security page.', EMERGENCY: 'You can undo it on the Security page.',
}
/* How many in 15 minutes before the owner is told. One is enough for the serious ones. */
const TELL_AFTER: Partial<Record<Kind, number>> = { LOGIN_FAILED: 40, ADMIN_FAILED: 5, ADMIN_CODE_FAILED: 3, BAD_SIGNATURE: 5, DENIED: 5, PROBE: Infinity }
export const alerts: { subject: string; text: string }[] = []
const ipOf = (req: Request | null) => (req?.ip ?? '').replace(/^::ffff:/, '').slice(0, 64) || null
/* An attacker must not be able to fill the database with notes about himself: small troubles are written down at most 30 times a minute from one address and 300 times in all. */
const written = new Map<string, number>(); let minute = 0
const noisy = (kind: Kind, ip: string | null) => { if (!['PROBE', 'LOGIN_FAILED', 'BAD_SIGNATURE', 'DENIED'].includes(kind)) return false; const m = Math.floor(Date.now() / 60_000); if (m !== minute) { minute = m; written.clear() } const a = (written.get(ip ?? '') ?? 0) + 1, all = (written.get('all') ?? 0) + 1; written.set(ip ?? '', a); written.set('all', all); return a > 30 || all > 300 }
/* Never throws and never delays the visitor. */
export async function security(kind: Kind, req: Request | null, detail?: string, userId?: string) { if (noisy(kind, ipOf(req))) return; return record(kind, ipOf(req), detail, userId).catch((e) => console.error('[security]', kind, e?.message)) }
async function record(kind: Kind, ip: string | null, detail?: string, userId?: string) {
  const need = TELL_AFTER[kind] ?? 1, e = await db.securityEvent.create({ data: { kind, serious: need === 1, ip, detail: detail?.slice(0, 300), userId } }); if (need === Infinity) return
  const since = new Date(Date.now() - 900_000), n = need === 1 ? 1 : await db.securityEvent.count({ where: { kind, createdAt: { gt: since } } }); if (n < need) return
  if (need > 1) await db.securityEvent.update({ where: { id: e.id }, data: { serious: true } })
  /* One mail an hour for each kind of trouble, except sign-ins and changes, which are each told. */
  const each = ['ADMIN_NEW_DEVICE', 'CHANGE', 'EMERGENCY'].includes(kind), key = `sec:${kind}:${each ? e.id : Math.floor(Date.now() / (kind === 'BLOCKED' ? 86400_000 : 3600_000))}`
  if (!(await db.setting.createMany({ data: [{ key, value: {} }], skipDuplicates: true })).count) return
  const when = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }), subject = `Hello Kakinada security: ${KINDS[kind]}`
  const text = [KINDS[kind] + (need > 1 ? ` (${n} times in 15 minutes)` : ''), detail ? `What: ${detail}` : null, ip ? `From address: ${ip}` : null, `When: ${when}`, '', ADVICE[kind], '', `Security page: ${env.ADMIN_URL}/security`].filter((x) => x != null).join('\n')
  if (env.NODE_ENV !== 'production') alerts.push({ subject, text })
  /* The owner wants alerts on the phone and not by mail. So mail goes only for real danger, and only to staff who have no phone connected: nobody may miss a break-in. */
  if (mailer && env.NODE_ENV !== 'test' && !['CHANGE', 'BLOCKED', 'DENIED'].includes(kind)) { const to = (await db.user.findMany({ where: { status: 'ACTIVE', adminRoleId: { not: null }, emailVerifiedAt: { not: null }, pushTokens: { none: {} } }, include: { adminRole: true } })).filter((u) => json<string[]>(u.adminRole!.permissions, []).includes('audit.read')).map((u) => u.email!); for (const x of to) await mailer.sendMail({ from: mailFrom, to: x, subject, text, priority: 'high' }).catch((err) => console.error('[security] mail:', err.message)) }
  await notifyStaff('audit.read', { title: subject, body: `${detail ?? ''} ${ADVICE[kind]}`.trim(), dedupeKey: key })
}

/* ── Shutting out ── */
let blocked = new Map<string, number>(), locked = false, loaded = 0, loading: Promise<void> | null = null
export async function reload() { const [b, s] = await Promise.all([db.blockedIp.findMany({ where: { until: { gt: new Date() } } }), db.setting.findUnique({ where: { key: 'security:lookonly' } })]); blocked = new Map(b.map((x) => [x.ip, x.until.getTime()])); locked = json<any>(s?.value, null)?.on === true; loaded = Date.now() }
export const lookOnly = () => locked
const local = (ip: string) => /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1$|f[cd]|fe80)/i.test(ip)
/* The website's own server asks for pages on behalf of every visitor, so it must never be slowed or shut out. It tells us its address itself: we call it at the address in our own settings, and it calls back. */
let ours = ''
export async function findOurs() { try { const r = await fetch(new URL('/server-address/', env.WEB_URL), { signal: AbortSignal.timeout(10_000) }), ip = r.ok ? String((await r.json() as any).ip ?? '').replace(/^::ffff:/, '') : ''; if (isIP(ip)) ours = ip } catch { /* the last one stays */ } return ours }
if (env.NODE_ENV !== 'test') { setTimeout(findOurs, 20_000).unref(); setInterval(findOurs, 600_000).unref() }
const friend = (ip: string) => !ip || ip === ours || local(ip)
/* Never shuts out our own people. It also guards against a mistake: if the host hides visitors' real addresses, everyone shares one, somebody is signed in from it, and so it is never shut out. */
export async function shutOut(ip: string, reason: string, hours = 1, byHand = false) {
  if (friend(ip)) return false; if (!byHand && !(await setting('security')).autoBlock) return false; if (!byHand && (await db.session.findFirst({ where: { ip: { in: [ip, `::ffff:${ip}`] }, lastSeenAt: { gt: new Date(Date.now() - 7 * 86400_000) } } }))) return false
  const until = new Date(Date.now() + hours * 3600_000); await db.blockedIp.upsert({ where: { ip }, create: { ip, reason, until }, update: { reason, until } }); blocked.set(ip, until.getTime()); return true
}
const strikes = new Map<string, { n: number; t: number }>()
export function strike(req: Request, why: string, max = 5) {
  const ip = ipOf(req); if (!ip || friend(ip)) return; const s = strikes.get(ip), now = Date.now(); if (!s || now - s.t > 900_000) { strikes.set(ip, { n: 1, t: now }); if (max > 1) return } else s.n++
  if (strikes.get(ip)!.n >= max) { strikes.delete(ip); void shutOut(ip, why).then(async (ok) => { if (ok) await record('BLOCKED', ip, why) }).catch(() => {}) }
}
/* Addresses that only attack tools ask for. Nothing of ours is called like this. */
const TRICK = /\.\.(\/|\\|%2f|%5c)|\0|%00/i, PROBE = /(^|\/)(wp-(login|admin|config|content|includes|json)|xmlrpc|phpmyadmin|pma(\/|$)|adminer|\.env|\.git|\.svn|\.aws|\.ssh|\.ds_store|cgi-bin|actuator|server-status|hnap1|solr|jenkins)|\.(php\d?|asp|aspx|jsp|cgi|sql|bak|old|swp)$|etc\/passwd/i
const PER_MINUTE = 3000, counts = new Map<string, { n: number; t: number }>()
setInterval(() => { const now = Date.now(); for (const m of [counts, strikes]) for (const [k, v] of m) if (now - v.t > 900_000) m.delete(k) }, 300_000).unref()
export async function guard(req: Request, _res: Response, next: NextFunction) {
  if (Date.now() - loaded > 15_000) { loading ??= reload().catch(() => { loaded = Date.now() }).finally(() => { loading = null }); if (!loaded) await loading }
  const ip = ipOf(req) ?? '', until = blocked.get(ip); if (until && !friend(ip) && until > Date.now()) return next(new ApiError(403, 'BLOCKED', 'Requests from your address are not accepted for now.'))
  let url = req.originalUrl; try { url = decodeURIComponent(url) } catch { /* as sent */ }
  /* Real addresses under /v1 and /media can hold any words, so there only tricks count. */
  const path = url.split('?')[0], raw = req.originalUrl.split('?')[0]; if (TRICK.test(path) || TRICK.test(raw) || (!/^\/(v1|media|docs)\//.test(path) && PROBE.test(path))) { void security('PROBE', req, `${req.method} ${req.originalUrl.slice(0, 200)}`); strike(req, 'Looked for weak spots'); return next(new ApiError(404, 'NOT_FOUND', 'There is nothing at this address.')) }
  const c = counts.get(ip), now = Date.now(); if (friend(ip)) { /* not counted */ } else if (!c || now - c.t > 60_000) counts.set(ip, { n: 1, t: now }); else if (++c.n > PER_MINUTE) { if (c.n === PER_MINUTE + 1) void security('FLOOD', req, `More than ${PER_MINUTE} requests in a minute`); return next(new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please wait a minute.', { retryAfterSec: 60 })) }
  if (locked && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !/^\/(v1\/admin|v1\/webhooks|internal)\//.test(req.path)) return next(new ApiError(503, 'LOOK_ONLY', 'You can look around, but sending and signing in are paused for a short while. Please try again later.'))
  next()
}
/* A browser that has completed a staff sign-in before carries this mark, so only a really new device raises the alarm. */
export const deviceMark = (userId: string) => `${userId}.${hmac(`device:${userId}`)}`
export const knownDevice = (userId: string, mark?: string) => !!mark && safeEqual(mark, deviceMark(userId))
