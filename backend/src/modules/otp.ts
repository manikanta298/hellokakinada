import type { Request } from 'express'
import type { OtpPurpose } from '../generated/enums.ts'
import { env } from '../config.ts'
import { db } from '../lib/db.ts'
import { hmac, otpCode, safeEqual, sha256, token } from '../lib/crypto.ts'
import { urlencoded } from 'express'
import { ApiError, bad } from '../lib/errors.ts'
import { api, Page, paged, route, skip } from '../lib/http.ts'
import { maskPhone } from '../lib/util.ts'
import { z } from 'zod'
import { hit } from '../lib/ratelimit.ts'
import { setting } from '../lib/settings.ts'
import { byEmail, emailOtp, outbox, sms } from '../providers/sms.ts'
/* What happened to each code. The code itself is never written anywhere. */
export const otpEvent = (event: string, mobile: string, o: { challengeId?: string; detail?: string; ip?: string } = {}) => db.otpEvent.create({ data: { event, mobile, challengeId: o.challengeId, detail: o.detail?.slice(0, 500), ip: o.ip?.slice(0, 64) } })
const hashCode = (id: string, code: string) => hmac(`${id}:${code}`)

export async function requestOtp(req: Request, mobile: string, purpose: OtpPurpose, send = true, to: { email?: string; userId?: string } = {}) {
  /* `mobile` names whom the limits count for. By email it is what the person typed, or a fingerprint of the address. */
  const cfg = await setting('otp')
  const recent = await db.otpChallenge.findMany({ where: { mobile, purpose, sendStatus: { not: 'FAILED' }, createdAt: { gt: new Date(Date.now() - 3600_000) } }, orderBy: { createdAt: 'desc' }, take: 10 })
  const blocked = async (e: any) => { await otpEvent('BLOCKED', mobile, { detail: `${purpose}: ${e.message}`, ip: req.ip }); throw e }
  if (recent[0]) {
    const wait = cfg.resendSec[Math.min(recent.length - 1, cfg.resendSec.length - 1)], left = Math.ceil(wait - (Date.now() - recent[0].createdAt.getTime()) / 1000)
    if (left > 0) throw new ApiError(429, 'OTP_COOLDOWN', `Please wait ${left} seconds before asking for another code.`, { retryAfterSec: left })
  }
  await hit(`otp:ip:${req.ip}`, cfg.perIpHour, 3600).catch(blocked)
  await hit(`otp:h:${mobile}`, cfg.perNumberHour, 3600, 'Too many codes were requested for this number. Try again in an hour.').catch(blocked)
  /* Staff have given the right password before this point, so a busy day must not lock them out until tomorrow. */
  const staff = purpose === 'ADMIN_LOGIN'; await hit(`otp:${staff ? 'da' : 'd'}:${mobile}`, staff ? Math.max(30, cfg.perNumberDay) : cfg.perNumberDay, 86400, 'Too many codes were requested for this number today.').catch(blocked)
  if (to.email) await hit(`otp:e:${to.email}`, cfg.perNumberHour, 3600, 'Too many codes were requested for this email address. Try again in an hour.').catch(blocked)
  await db.otpChallenge.updateMany({ where: { mobile, purpose, verifiedAt: null, expiresAt: { gt: new Date() } }, data: { expiresAt: new Date() } })
  const code = otpCode()
  const c = await db.otpChallenge.create({ data: { mobile, purpose, email: to.email, userId: to.userId, codeHash: '', expiresAt: new Date(Date.now() + cfg.expirySec * 1000), ip: req.ip?.slice(0, 64) } })
  await db.otpChallenge.update({ where: { id: c.id }, data: { codeHash: hashCode(c.id, code) } })
  if (send) {
    try { const providerRef = byEmail() ? await emailOtp(to.email!, mobile, code, Math.round(cfg.expirySec / 60)) : await sms.sendOtp(mobile, code); await db.otpChallenge.update({ where: { id: c.id }, data: { sendStatus: 'SENT', providerRef } }); await otpEvent('SENT', mobile, { challengeId: c.id, detail: byEmail() ? `${purpose} by email` : purpose, ip: req.ip }) }
    catch (e: any) {
      console.error('OTP send failed:', e.message)
      await db.otpChallenge.update({ where: { id: c.id }, data: { sendStatus: 'FAILED', expiresAt: new Date() } }); await otpEvent('SEND_FAILED', mobile, { challengeId: c.id, detail: e.message, ip: req.ip })
      throw new ApiError(502, 'SMS_FAILED', 'We could not send the code just now. Please try again.')
    }
  }
  return { challengeId: c.id, channel: byEmail() ? 'email' : 'sms', expiresInSec: cfg.expirySec, resendInSec: cfg.resendSec[Math.min(recent.length, cfg.resendSec.length - 1)], ...(env.NODE_ENV === 'development' && (env.OTP_PROVIDER === 'console' || (byEmail() && !env.SMTP_URL && !env.SMTP_USER)) && send && { devCode: outbox.at(-1)!.code }) }
}
export async function verifyOtp(challengeId: string, code: string) {
  const { maxAttempts } = await setting('otp')
  /* Count the attempt before comparing, so parallel guesses cannot exceed the limit. */
  const n = await db.otpChallenge.updateMany({ where: { id: challengeId, verifiedAt: null, expiresAt: { gt: new Date() }, attempts: { lt: maxAttempts } }, data: { attempts: { increment: 1 } } })
  if (!n.count) throw bad('OTP_EXPIRED', 'This code has expired or was tried too many times. Please ask for a new one.')
  const c = await db.otpChallenge.findUniqueOrThrow({ where: { id: challengeId } })
  if (!safeEqual(c.codeHash, hashCode(c.id, code))) { await otpEvent(c.attempts >= maxAttempts ? 'LOCKED' : 'WRONG_CODE', c.mobile, { challengeId: c.id, detail: `Attempt ${c.attempts} of ${maxAttempts}` }); throw bad('OTP_WRONG', 'That code is not correct.', { attemptsLeft: Math.max(0, maxAttempts - c.attempts) }) }
  const ticket = token()
  const done = await db.otpChallenge.updateMany({ where: { id: c.id, verifiedAt: null }, data: { verifiedAt: new Date(), ticketHash: sha256(ticket) } })
  if (!done.count) throw bad('OTP_EXPIRED', 'This code was already used.')
  await otpEvent('VERIFIED', c.mobile, { challengeId: c.id, detail: c.purpose })
  return { ticket, mobile: c.mobile, email: c.email, purpose: c.purpose }
}
export async function useTicket(ticket: string, purpose: OtpPurpose, consume = true) {
  const where = { ticketHash: sha256(ticket), purpose, consumedAt: null, verifiedAt: { gt: new Date(Date.now() - 15 * 60_000) } }
  const c = await db.otpChallenge.findFirst({ where })
  if (!c || (consume && !(await db.otpChallenge.updateMany({ where: { ...where, id: c.id }, data: { consumedAt: new Date() } })).count)) throw bad('MOBILE_NOT_VERIFIED', byEmail() ? 'Please confirm the code from your email first.' : 'Please verify your mobile number first.')
  return c
}

/* MSG91 delivery reports. The panel lets the owner add a header or put the token in the address; both are accepted. Reads the current format and the older “data=[…]” one. */
api.post('/webhooks/msg91', urlencoded({ extended: false, limit: '200kb' }), async (req, res) => {
  const given = req.get('x-webhook-secret') ?? String(req.query.token ?? '')
  if (!env.MSG91_WEBHOOK_SECRET || !safeEqual(given, env.MSG91_WEBHOOK_SECRET)) throw new ApiError(401, 'BAD_SIGNATURE', 'Signature check failed.')
  let b: any = req.body?.data ?? req.body ?? []; if (typeof b === 'string') try { b = JSON.parse(b) } catch { b = [] }
  const rows = (Array.isArray(b) ? b : [b]).flatMap((x: any) => (Array.isArray(x?.report) ? x.report.map((r: any) => ({ ...r, requestId: x.requestId })) : [x])).slice(0, 500)
  let matched = 0
  for (const r of rows) {
    const ref = String(r?.requestId ?? ''), tail = String(r?.number ?? r?.telNum ?? r?.mobile ?? '').replace(/\D/g, '').slice(-10), status = String(r?.desc || r?.status || '').toUpperCase().slice(0, 40); if (!ref || !status) continue
    const c = await db.otpChallenge.findFirst({ where: { providerRef: ref } }); if (!c || (tail && !c.mobile.endsWith(tail)) || c.deliveryStatus === status) continue
    const ok = /^DELIVERED$/.test(status), at = new Date(r.deliveryTime ?? r.date ?? ''); matched++
    await db.otpChallenge.update({ where: { id: c.id }, data: { deliveryStatus: status, deliveredAt: ok ? (isNaN(+at) ? new Date() : at) : null } }); await otpEvent(ok ? 'DELIVERED' : 'NOT_DELIVERED', c.mobile, { challengeId: c.id, detail: status })
  }
  res.json({ ok: true, matched })
})
route('get', '/admin/otp-events', { tag: 'admin system', summary: 'What happened to each code; the codes themselves are never stored', access: 'audit.read', query: Page.extend({ mobile: z.string().optional(), event: z.string().optional() }), async handler({ query: q }) {
  const where = { ...(q.mobile && { mobile: { contains: q.mobile.replace(/\D/g, '').slice(-10) } }), ...(q.event && { event: q.event }) }, since = new Date(Date.now() - 30 * 86400_000)
  const [i, t, g] = await Promise.all([db.otpEvent.findMany({ where, orderBy: { createdAt: 'desc' }, ...skip(q) }), db.otpEvent.count({ where }), db.otpEvent.groupBy({ by: ['event'], where: { createdAt: { gt: since } }, _count: true })])
  return { ...paged(i.map((e) => ({ ...e, mobile: e.mobile.startsWith('+') ? maskPhone(e.mobile) : 'Email address' })), t, q), last30Days: Object.fromEntries(g.map((x) => [x.event, x._count])) }
} })
