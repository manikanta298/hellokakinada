import { storage } from '../providers/storage.ts'
import { OAuth2Client } from 'google-auth-library'
import { z } from 'zod'
import { env, isProd } from '../config.ts'
import { audit } from '../lib/audit.ts'
import { clearSession, startSession } from '../lib/auth.ts'
import { hashPassword, sha256, token, verifyPassword } from '../lib/crypto.ts'
import { db, json } from '../lib/db.ts'
import { ApiError, bad, conflict, notFound } from '../lib/errors.ts'
import { dropFace } from './faces.ts'
import { face, faceSelect } from '../lib/face.ts'
import { route } from '../lib/http.ts'
import { MAILED, NOTIFICATION_TYPES } from '../lib/notify.ts'
import { enqueue } from '../lib/queue.ts'
import { deviceMark, knownDevice, security, strike } from '../lib/guard.ts'
import { hit } from '../lib/ratelimit.ts'
import { byEmail } from '../providers/sms.ts'
import { mobile as mob, parseMobile, uniqueSlug, maskEmail, maskPhone } from '../lib/util.ts'
import { requestOtp, useTicket, verifyOtp } from './otp.ts'
import { linkContact } from './whatsapp.ts'

/* The passwords tried first by anyone who guesses. */
const COMMON = /^(.)\1+$|^(012|123|234|987|876)\d+$|^(pass(word)?|qwerty|welcome|admin|kakinada|hellokakinada|iloveyou|abc|india|krishna|letmein)[\W_]*\d*[\W_]*$/i
export const Password = z.string().min(8, 'Use at least 8 characters.').max(200).refine((p) => !COMMON.test(p), 'This password is easy to guess. Choose another.')
const Name = z.string().trim().min(2, 'Enter your name.').max(100)
const Email = z.email('Enter a valid email address.').transform((e) => e.toLowerCase())
const makeTicket = async (kind: string, data: object) => { const t = token(); await db.authTicket.create({ data: { tokenHash: sha256(t), kind, data: data as any, expiresAt: new Date(Date.now() + 20 * 60_000) } }); return t }
async function takeTicket<T>(t: string, kind: string): Promise<T> {
  const row = await db.authTicket.findUnique({ where: { tokenHash: sha256(t) } })
  if (!row || row.kind !== kind || !(await db.authTicket.updateMany({ where: { id: row.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } })).count) throw bad('TICKET_EXPIRED', 'This step has expired. Please start again.')
  return json<T>(row.data, {} as T)
}
export async function me(id: string) {
  const u = await db.user.findUniqueOrThrow({ where: { id }, include: { primaryProfileType: true, extraProfiles: { include: { profileType: true } }, location: true, _count: { select: { notifications: { where: { readAt: null } } } } } })
  return { id: u.id, ...face(u), mobile: u.mobile, mobileVerified: !!u.mobileVerifiedAt, email: u.email, emailVerified: !!u.emailVerifiedAt, bio: u.bio, primaryProfileType: u.primaryProfileType, extraProfileTypes: u.extraProfiles.map((e) => e.profileType), location: u.location, hasPassword: !!u.passwordHash, googleLinked: !!u.googleSub, unread: u._count.notifications, createdAt: u.createdAt }
}
const tag = 'auth'
/* By SMS an account needs a proven mobile. While codes go by email it needs a mobile on file and a proven email; the mobile is proven later, at the first sign-in after SMS starts. */
const incomplete = (u: { mobile: string | null; mobileVerifiedAt: Date | null; emailVerifiedAt: Date | null }) => !u.mobileVerifiedAt && !(byEmail() && u.mobile && u.emailVerifiedAt)
const linkAnswer = async (u: { id: string }) => ({ mobileVerificationRequired: true, channel: byEmail() ? 'email' : 'sms', linkTicket: await makeTicket('link', { userId: u.id }) })
type Proof = { mobile: string; email: string | null }
/* A number proven by SMS beats one that was only typed. A typed number never takes anything from anyone. */
async function numberHolder(p: Proof, self?: string) {
  const u = await db.user.findUnique({ where: { mobile: p.mobile } }); if (!u || u.id === self) return { taken: false, release: async () => {} }
  if (p.email || u.mobileVerifiedAt) return { taken: true, release: async () => {} }
  return { taken: false, release: async () => { await db.user.updateMany({ where: { id: u.id, mobile: p.mobile, mobileVerifiedAt: null }, data: { mobile: null } }); await audit(null, 'mobile.released', 'User', u.id) } }
}
/* What a used code proves about the account. */
async function proven(p: Proof, self: { id: string; email: string | null; emailVerifiedAt: Date | null }) {
  if (!p.email) return { mobile: p.mobile, mobileVerifiedAt: new Date() }
  if (self.emailVerifiedAt && self.email !== p.email) throw bad('EMAIL_MISMATCH', 'Use the email address of this account for the code.')
  const other = await db.user.findUnique({ where: { email: p.email } }); if (other && other.id !== self.id) throw conflict('EMAIL_TAKEN', 'This email address is already used by another account.')
  return { mobile: p.mobile, mobileVerifiedAt: null, email: p.email, emailVerifiedAt: new Date() }
}
route('get', '/auth/options', { tag, summary: 'How codes are sent now: by email or by SMS', access: 'public', handler: () => ({ channel: byEmail() ? 'email' : 'sms' }) })

route('post', '/auth/otp/request', { tag, summary: 'Send a code by SMS, or by email while SMS is not ready', access: 'public', body: z.object({ mobile: z.string().optional(), email: z.string().optional(), identifier: z.string().max(200).optional(), purpose: z.enum(['REGISTER', 'LOGIN', 'RESET_PASSWORD', 'LINK_MOBILE']) }), async handler({ req, body }) {
  const fresh = body.purpose === 'REGISTER' || body.purpose === 'LINK_MOBILE'
  if (byEmail()) {
    const fail = (field: string, m: string) => new ApiError(422, 'VALIDATION', 'Please check the highlighted fields.', { fields: { [field]: m } })
    if (fresh) {
      const mobile = parseMobile(body.mobile ?? ''), email = Email.safeParse(body.email?.trim())
      if (!mobile) throw fail('mobile', 'Enter a valid 10-digit Indian mobile number.'); if (!email.success) throw fail('email', 'Enter a valid email address.')
      return requestOtp(req, mobile, body.purpose, true, { email: email.data })
    }
    const typed = (body.identifier ?? body.email ?? body.mobile ?? '').trim().toLowerCase(), m = parseMobile(typed)
    if (!m && !Email.safeParse(typed).success) throw fail('identifier', 'Enter your mobile number or email.')
    /* The same answer for everyone; a code is sent only to an address the account has already proven. */
    const u = await db.user.findFirst({ where: { ...(m ? { mobile: m } : { email: typed }), status: 'ACTIVE', emailVerifiedAt: { not: null } } })
    return requestOtp(req, m ?? 'e:' + sha256(typed).slice(0, 18), body.purpose, !!u?.email, u?.email ? { email: u.email, userId: u.id } : {})
  }
  const mobile = mob(body.mobile ?? body.identifier ?? '')
  /* For sign-in and reset, an unknown number gets the same answer but no SMS, so the reply never reveals who has an account. */
  return requestOtp(req, mobile, body.purpose, fresh || !!(await db.user.findFirst({ where: { mobile, status: 'ACTIVE', mobileVerifiedAt: { not: null } } })))
} })
route('post', '/auth/otp/verify', { tag, summary: 'Check an OTP and receive a one-time ticket', access: 'public', body: z.object({ challengeId: z.string(), code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.') }), async handler({ req, body }) {
  await hit(`otpv:ip:${req.ip}`, 60, 3600)
  const c = await db.otpChallenge.findUnique({ where: { id: body.challengeId } })
  if (c?.purpose === 'ADMIN_LOGIN') throw bad('OTP_EXPIRED', 'Use the admin panel for this code.')
  const r = await verifyOtp(body.challengeId, body.code)
  return { ticket: r.ticket, accountExists: (await numberHolder(r)).taken || !!(r.email && (await db.user.findUnique({ where: { email: r.email } }))) }
} })
route('post', '/auth/register', { tag, summary: 'Create an account (needs a verified mobile ticket)', access: 'public', status: 201,
  body: z.object({ ticket: z.string(), name: Name, password: Password.optional(), email: Email.optional(), profileTypeId: z.string().min(1, 'Choose a profile type.'), locationId: z.string().optional(), googleTicket: z.string().optional(), terms: z.literal(true, 'Please accept the terms and privacy policy.') }),
  async handler({ req, res, body }) {
    if (!body.password && !body.googleTicket) throw new ApiError(422, 'VALIDATION', 'Please check the highlighted fields.', { fields: { password: 'Choose a password.' } })
    const pt = await db.profileType.findFirst({ where: { id: body.profileTypeId, active: true } }); if (!pt) throw bad('PROFILE_TYPE', 'Choose a profile type from the list.')
    if (body.locationId && !(await db.location.findUnique({ where: { id: body.locationId } }))) throw bad('LOCATION', 'Choose a location from the list.')
    const p = await useTicket(body.ticket, 'REGISTER', false), { mobile } = p, holder = await numberHolder(p)
    if (holder.taken) throw conflict('ACCOUNT_EXISTS', 'This mobile number already has an account. Please sign in.')
    if (p.email && !body.googleTicket && (await db.user.findUnique({ where: { email: p.email } }))) throw conflict('ACCOUNT_EXISTS', 'This email address already has an account. Please sign in.')
    if (body.email && !p.email && !body.googleTicket && (await db.user.findUnique({ where: { email: body.email } }))) throw conflict('EMAIL_TAKEN', 'This email address is already used by another account.')
    await useTicket(body.ticket, 'REGISTER'); await holder.release()
    const g = body.googleTicket ? await takeTicket<{ sub: string; email: string }>(body.googleTicket, 'google') : null
    const user = await db.user.create({ data: { name: body.name, mobile, termsAcceptedAt: new Date(), mobileVerifiedAt: p.email ? null : new Date(), email: g?.email ?? p.email ?? body.email, emailVerifiedAt: g || p.email ? new Date() : null, googleSub: g?.sub, passwordHash: body.password ? await hashPassword(body.password) : null, primaryProfileTypeId: pt.id, locationId: body.locationId, slug: await uniqueSlug(body.name, (slug) => db.user.findUnique({ where: { slug } })) } })
    await linkContact(user.id)
    return { user: await me(user.id), ...(await startSession(req, res, user.id, 'USER')) }
  } })
route('post', '/auth/login', { tag, summary: 'Sign in with mobile or email and password', access: 'public', body: z.object({ identifier: z.string().min(3, 'Enter your mobile number or email.'), password: z.string().min(1, 'Enter your password.').max(200) }), async handler({ req, res, body }) {
  const id = body.identifier.trim().toLowerCase(), m = parseMobile(id)
  await hit(`login:ip:${req.ip}`, 50, 900); await hit(`login:id:${m ?? id}`, 10, 900)
  const u = await db.user.findFirst({ where: m ? { mobile: m } : { email: id } })
  const v = await verifyPassword(body.password, u?.passwordHash ?? null)
  if (!u || !v.ok) { void security('LOGIN_FAILED', req, undefined, u?.id); strike(req, 'Guessed passwords', 30) }
  if (!u || !v.ok) throw new ApiError(401, 'BAD_LOGIN', 'The mobile number, email or password is not correct.')
  if (u.status !== 'ACTIVE') throw new ApiError(403, 'SUSPENDED', 'This account is suspended. Please contact support.')
  if (v.upgrade) await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(body.password) } })
  if (incomplete(u)) return linkAnswer(u)
  return { user: await me(u.id), ...(await startSession(req, res, u.id, 'USER')) }
} })
route('post', '/auth/login/otp', { tag, summary: 'Sign in with a verified mobile ticket', access: 'public', body: z.object({ ticket: z.string() }), async handler({ req, res, body }) {
  const p = await useTicket(body.ticket, 'LOGIN'), u = await db.user.findFirst({ where: { ...(p.email ? { id: p.userId!, email: p.email } : { mobile: p.mobile }), status: 'ACTIVE' } }); if (!u) throw notFound('Account')
  if (incomplete(u)) return linkAnswer(u)
  return { user: await me(u.id), ...(await startSession(req, res, u.id, 'USER')) }
} })
route('post', '/auth/link-mobile', { tag, summary: 'Finish sign-in for an older account by verifying a mobile', access: 'public', body: z.object({ linkTicket: z.string(), ticket: z.string() }), async handler({ req, res, body }) {
  const p = await useTicket(body.ticket, 'LINK_MOBILE', false), t = await db.authTicket.findUnique({ where: { tokenHash: sha256(body.linkTicket) } }), who = t?.kind === 'link' ? json<{ userId: string }>(t.data, {} as any).userId : undefined, holder = await numberHolder(p, who)
  if (holder.taken) throw conflict('MOBILE_TAKEN', 'This mobile number belongs to another account. Sign in to that account, or contact support to join them.')
  const self = who ? await db.user.findUnique({ where: { id: who } }) : null, data = self ? await proven(p, self) : null
  const { userId } = await takeTicket<{ userId: string }>(body.linkTicket, 'link'); await useTicket(body.ticket, 'LINK_MOBILE'); await holder.release()
  await db.user.update({ where: { id: userId }, data: data! }); await linkContact(userId)
  return { user: await me(userId), ...(await startSession(req, res, userId, 'USER')) }
} })
route('post', '/auth/password/reset', { tag, summary: 'Set a new password with a verified mobile ticket', access: 'public', body: z.object({ ticket: z.string(), password: Password }), async handler({ body }) {
  const p = await useTicket(body.ticket, 'RESET_PASSWORD'), u = await db.user.findFirst({ where: { ...(p.email ? { id: p.userId!, email: p.email } : { mobile: p.mobile }), status: 'ACTIVE' } }); if (!u) throw notFound('Account')
  await db.user.update({ where: { id: u.id }, data: { passwordHash: await hashPassword(body.password) } }); await db.session.deleteMany({ where: { userId: u.id } })
  await audit(null, 'password.reset', 'User', u.id)
} })
const google = new OAuth2Client()
export const googleVerifier = { verify: async (idToken: string) => { const t = await google.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_IDS.split(',').map((x) => x.trim()) }); const p = t.getPayload()!; return { sub: p.sub, email: p.email!, emailVerified: !!p.email_verified, name: p.name ?? '' } } }
route('post', '/auth/google', { tag, summary: 'Sign in with a Google ID token; new users must still verify a mobile', access: 'public', body: z.object({ idToken: z.string() }), async handler({ req, res, body }) {
  if (!env.GOOGLE_CLIENT_IDS && env.NODE_ENV !== 'test') throw new ApiError(503, 'GOOGLE_OFF', 'Google sign-in is not set up yet.')
  let g; try { g = await googleVerifier.verify(body.idToken) } catch { throw new ApiError(401, 'GOOGLE_INVALID', 'Google sign-in failed. Please try again.') }
  if (!g.emailVerified) throw new ApiError(401, 'GOOGLE_INVALID', 'This Google account has no verified email.')
  const email = g.email.toLowerCase()
  let u = await db.user.findUnique({ where: { googleSub: g.sub } })
  if (!u) {
    const same = await db.user.findUnique({ where: { email } })
    /* Joining by email is safe only when that email was proven before. Otherwise whoever typed it first could capture the account. */
    if (same && !same.emailVerifiedAt) throw conflict('LINK_REQUIRED', 'An account already uses this email. Sign in with your password or mobile OTP instead.')
    if (!same) return { registrationRequired: true, googleTicket: await makeTicket('google', { sub: g.sub, email }), name: g.name, email }
    u = await db.user.update({ where: { id: same.id }, data: { googleSub: g.sub } })
  }
  if (u.status !== 'ACTIVE') throw new ApiError(403, 'SUSPENDED', 'This account is suspended. Please contact support.')
  if (incomplete(u)) return linkAnswer(u)
  return { user: await me(u.id), ...(await startSession(req, res, u.id, 'USER')) }
} })
route('post', '/auth/logout', { tag, summary: 'Sign out', access: 'user', async handler({ req, res }) { await db.session.deleteMany({ where: { id: req.auth!.sessionId } }); clearSession(res, 'USER') } })

route('get', '/me', { summary: 'My profile', access: 'user', async handler({ user }) { await db.message.updateMany({ where: { recipientId: user.id, deliveredAt: null }, data: { deliveredAt: new Date() } }); return me(user.id) } })
route('patch', '/me', { summary: 'Update my profile and additional roles', access: 'user', body: z.object({ name: Name.optional(), email: Email.nullable().optional(), bio: z.string().max(1000).nullable().optional(), locationId: z.string().nullable().optional(), primaryProfileTypeId: z.string().optional(), extraProfileTypeIds: z.array(z.string()).max(12).optional() }), async handler({ body, user }) {
  const { extraProfileTypeIds: ex, ...d } = body
  if (d.email && d.email !== user.email && (await db.user.findUnique({ where: { email: d.email } }))) throw conflict('EMAIL_TAKEN', 'This email address is already used by another account.')
  const ids = [...new Set([...(ex ?? []), ...(d.primaryProfileTypeId ? [d.primaryProfileTypeId] : [])])]
  if (ids.length !== (await db.profileType.count({ where: { id: { in: ids }, active: true } }))) throw bad('PROFILE_TYPE', 'Choose profile types from the list.')
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { ...d, ...(d.email !== undefined && d.email !== user.email && { emailVerifiedAt: null }) } })
    if (ex) { await tx.userProfileType.deleteMany({ where: { userId: user.id } }); const primary = d.primaryProfileTypeId ?? user.primaryProfileTypeId; await tx.userProfileType.createMany({ data: [...new Set(ex)].filter((x) => x !== primary).map((profileTypeId) => ({ userId: user.id, profileTypeId })) }) }
  })
  await linkContact(user.id); return me(user.id)
} })
route('post', '/me/password', { summary: 'Change my password and sign out other devices', access: 'user', body: z.object({ current: z.string().optional(), password: Password }), async handler({ req, body, user }) {
  await hit(`pw:${user.id}`, 10, 900)
  if (user.passwordHash && !(await verifyPassword(body.current ?? '', user.passwordHash)).ok) throw bad('BAD_PASSWORD', 'Your current password is not correct.')
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(body.password) } }); await db.session.deleteMany({ where: { userId: user.id, id: { not: req.auth!.sessionId } } })
} })
route('post', '/me/mobile', { summary: 'Move my account to a new verified mobile number', access: 'user', body: z.object({ ticket: z.string(), password: z.string().optional() }), async handler({ req, body, user }) {
  await hit(`pw:${user.id}`, 10, 900)
  if (user.passwordHash && !(await verifyPassword(body.password ?? '', user.passwordHash)).ok) throw bad('BAD_PASSWORD', 'Your password is not correct.')
  const p = await useTicket(body.ticket, 'LINK_MOBILE', false), holder = await numberHolder(p, user.id)
  if (holder.taken) throw conflict('MOBILE_TAKEN', 'This mobile number belongs to another account.')
  const data = await proven(p, user); await useTicket(body.ticket, 'LINK_MOBILE'); await holder.release()
  await db.user.update({ where: { id: user.id }, data }); await db.session.deleteMany({ where: { userId: user.id, id: { not: req.auth!.sessionId } } })
  await linkContact(user.id); await audit(req, 'mobile.change', 'User', user.id); return me(user.id)
} })
route('get', '/me/sessions', { summary: 'Where I am signed in', access: 'user', async handler({ req, user }) { return (await db.session.findMany({ where: { userId: user.id, kind: 'USER', expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: 'desc' } })).map((s) => ({ id: s.id, userAgent: s.userAgent, lastSeenAt: s.lastSeenAt, current: s.id === req.auth!.sessionId })) } })
route('delete', '/me/sessions/:id', { summary: 'Sign out one device', access: 'user', async handler({ params, user }) { await db.session.deleteMany({ where: { id: params.id, userId: user.id } }) } })
route('delete', '/me', { summary: 'Delete my account and personal details', access: 'user', body: z.object({ confirm: z.literal('DELETE') }), async handler({ req, res, user }) {
  if (user.adminRoleId) throw bad('STAFF_ACCOUNT', 'Ask an administrator to remove your staff role first.')
  const files = await db.media.findMany({ where: { ownerId: user.id, diaryMedia: null }, select: { id: true, key: true, thumbKey: true } }), ids = files.map((f) => f.id)
  await db.$transaction(async (tx) => {
    await tx.listing.updateMany({ where: { ownerId: user.id }, data: { status: 'ARCHIVED', phone: null, whatsapp: null, email: null, contactName: null, address: null } })
    /* Payment and consent records stay for legal reasons, detached from the person's profile. */
    await tx.waContact.updateMany({ where: { userId: user.id }, data: { userId: null, name: null } })
    if (user.mobile) await tx.waSuppression.createMany({ data: [{ phone: user.mobile, reason: 'ACCOUNT_DELETED', source: 'account' }], skipDuplicates: true })
    await tx.lead.updateMany({ where: { userId: user.id }, data: { name: null, phone: null, message: null, userId: null, anonymisedAt: new Date() } })
    /* What they wrote privately and their photos go too: a deleted account must not leave personal things behind. */
    await tx.message.deleteMany({ where: { senderId: user.id } }); await tx.savedSearch.deleteMany({ where: { userId: user.id } }); await tx.listingClaim.deleteMany({ where: { userId: user.id } }); await tx.userBlock.deleteMany({ where: { OR: [{ blockerId: user.id }, { blockedId: user.id }] } })
    await tx.listingImage.deleteMany({ where: { mediaId: { in: ids } } }); await tx.media.deleteMany({ where: { id: { in: ids } } })
    await tx.pushToken.deleteMany({ where: { userId: user.id } }); await tx.favourite.deleteMany({ where: { userId: user.id } }); await tx.notification.deleteMany({ where: { userId: user.id } }); await tx.session.deleteMany({ where: { userId: user.id } })
    await tx.user.update({ where: { id: user.id }, data: { status: 'DELETED', name: 'Deleted user', slug: `deleted-${user.id}`, mobile: null, mobileVerifiedAt: null, email: null, passwordHash: null, googleSub: null, bio: null, locationId: null, avatarKey: null, verifiedAt: null } })
  })
  await dropFace(user.avatarKey)
  for (const f of files) for (const k of [f.key, f.thumbKey]) if (k) await storage.remove(k).catch((e) => console.error('[media] file not removed', k, e.message))
  await audit(req, 'account.delete', 'User', user.id); clearSession(res, 'USER')
} })
route('get', '/me/notifications', { summary: 'My notifications', access: 'user', async handler({ user }) {
  const n = await db.notification.findMany({ where: { userId: user.id }, orderBy: { createdAt: 'desc' }, take: 100 }), by = (x: { type: string; link: string | null }) => (x.type === 'MESSAGE' ? /[?&]with=([\w-]+)/.exec(x.link ?? '')?.[1] : undefined)
  /* A message shows who wrote it; everything else comes from Hello Kakinada itself. */
  const who = new Map((await db.user.findMany({ where: { id: { in: [...new Set(n.map(by).filter(Boolean) as string[])] } }, select: faceSelect })).map((u) => [u.id, face(u)])); return n.map((x) => ({ ...x, from: who.get(by(x) ?? '') ?? null }))
} })
route('post', '/me/notifications/read', { summary: 'Mark notifications as read', access: 'user', body: z.object({ ids: z.array(z.string()).optional() }), async handler({ body, user }) { await db.notification.updateMany({ where: { userId: user.id, readAt: null, ...(body.ids && { id: { in: body.ids } }) }, data: { readAt: new Date() } }) } })
route('get', '/me/notification-preferences', { summary: 'My notification settings', access: 'user', async handler({ user }) { const p = await db.notificationPreference.findMany({ where: { userId: user.id } }); return Object.entries(NOTIFICATION_TYPES).map(([type, label]) => ({ type, label, mailed: MAILED.includes(type), push: p.find((x) => x.type === type)?.push ?? true, email: p.find((x) => x.type === type)?.email ?? true })) } })
route('put', '/me/notification-preferences', { summary: 'Change one notification setting', access: 'user', body: z.object({ type: z.enum(Object.keys(NOTIFICATION_TYPES) as any), push: z.boolean(), email: z.boolean() }), async handler({ body, user }) { const b = body as any; await db.notificationPreference.upsert({ where: { userId_type: { userId: user.id, type: b.type } }, create: { userId: user.id, ...b }, update: { push: b.push, email: b.email } }) } })
route('post', '/me/push-tokens', { summary: 'Register this phone for push', access: 'user', body: z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[/).max(180), platform: z.enum(['android', 'ios']), quiet: z.boolean().default(false) }), async handler({ body: { quiet, ...body }, user }) { const had = await db.pushToken.findUnique({ where: { token: body.token } }); await db.pushToken.upsert({ where: { token: body.token }, create: { ...body, userId: user.id }, update: { userId: user.id, platform: body.platform } }); await db.guestPhone.deleteMany({ where: { token: body.token } }); if (had?.userId !== user.id && process.env.NODE_ENV !== 'test') console.log('[push] a phone was connected'); /* The app reports itself at every start; the first message is sent once, or when asked for. */ if (!quiet || had?.userId !== user.id) await enqueue('push.hello', { token: body.token }, { uniqueKey: `hello:${body.token}` }) } })
/* The app is on this phone but nobody is signed in: it hears of new posts, like everyone. Signing in turns it into that member's phone. */
route('post', '/push-tokens', { summary: 'Hear of new posts without an account', access: 'public', body: z.object({ token: z.string().regex(/^Expo(nent)?PushToken\[[\w-]{10,60}\]$/), platform: z.enum(['android', 'ios']) }), async handler({ req, body }) { await hit(`guestphone:${req.ip}`, 60, 3600); await db.pushToken.deleteMany({ where: { token: body.token } }); await db.guestPhone.upsert({ where: { token: body.token }, create: body, update: { platform: body.platform } }) } })
/* A phone that could not be connected says why, so that staff can see it in the server log. */
route('post', '/me/push-tokens/problem', { summary: 'The app could not turn on push; says why', access: 'user', body: z.object({ why: z.string().max(300), build: z.string().max(60).default('') }), async handler({ body, user }) { await hit(`pushwhy:${user.id}`, 20, 3600); console.warn(`[push] phone not connected (${body.build.replace(/[^\w .:-]/g, '')}): ${body.why.replace(/[\r\n]+/g, ' ').replace(/Expo\w*PushToken\[[^\]]*\]/g, '(phone)')}`) } })
route('post', '/me/push-tokens/remove', { summary: 'Stop push on this phone, at sign-out', access: 'user', body: z.object({ token: z.string().max(180) }), async handler({ body, user }) { await db.pushToken.deleteMany({ where: { token: body.token, userId: user.id } }) } })

/* Staff: password first, then a code to the registered mobile, or to the proven email while SMS is not ready. */
route('post', '/admin/auth/login', { tag: 'admin auth', summary: 'Admin sign-in, step 1', access: 'public', body: z.object({ identifier: z.string(), password: z.string().max(200) }), async handler({ req, body }) {
  const id = body.identifier.trim().toLowerCase(), m = parseMobile(id)
  await hit(`alogin:ip:${req.ip}`, 20, 900); await hit(`alogin:id:${m ?? id}`, 8, 900)
  const u = await db.user.findFirst({ where: { ...(m ? { mobile: m } : { email: id }), status: 'ACTIVE' } }), v = await verifyPassword(body.password, u?.passwordHash ?? null)
  if (!u?.adminRoleId || !u.mobile || !v.ok) { void security('ADMIN_FAILED', req, u?.adminRoleId ? `For ${u.name}` : 'For someone who is not staff'); strike(req, 'Guessed admin passwords', 10) }
  if (!u?.adminRoleId || !u.mobile || !v.ok) throw new ApiError(401, 'BAD_LOGIN', 'These sign-in details are not correct.')
  if (!byEmail()) return { ...(await requestOtp(req, u.mobile, 'ADMIN_LOGIN')), sentTo: maskPhone(u.mobile) }
  if (!u.email || !u.emailVerifiedAt) throw bad('NO_EMAIL', 'This staff account has no confirmed email for the code. The owner can set ADMIN_EMAIL on the server.')
  return { ...(await requestOtp(req, u.mobile, 'ADMIN_LOGIN', true, { email: u.email, userId: u.id })), sentTo: maskEmail(u.email) }
} })
route('post', '/admin/auth/verify', { tag: 'admin auth', summary: 'Admin sign-in, step 2', access: 'public', body: z.object({ challengeId: z.string(), code: z.string().regex(/^\d{6}$/) }), async handler({ req, res, body }) {
  await hit(`otpv:ip:${req.ip}`, 60, 3600)
  const r = await verifyOtp(body.challengeId, body.code).catch(async (e) => { const c = await db.otpChallenge.findUnique({ where: { id: body.challengeId } }); if (c?.purpose === 'ADMIN_LOGIN') void security('ADMIN_CODE_FAILED', req, e.code === 'OTP_EXPIRED' ? 'Code expired or tried too often' : 'Wrong code'); throw e }); if (r.purpose !== 'ADMIN_LOGIN') throw bad('OTP_EXPIRED', 'Please start again.')
  const u = await db.user.findFirst({ where: { mobile: (await useTicket(r.ticket, 'ADMIN_LOGIN')).mobile, status: 'ACTIVE', adminRoleId: { not: null } } }); if (!u) throw notFound('Account')
  if (!knownDevice(u.id, req.cookies?.hk_device)) void security('ADMIN_NEW_DEVICE', req, `${u.name}, ${(req.get('user-agent') ?? 'unknown device').slice(0, 200)}`, u.id)
  res.cookie('hk_device', deviceMark(u.id), { httpOnly: true, secure: isProd, sameSite: 'lax', path: '/v1/admin/auth', maxAge: 365 * 86400_000 })
  await startSession(req, res, u.id, 'ADMIN'); await db.auditLog.create({ data: { actorId: u.id, action: 'admin.login', entity: 'User', entityId: u.id, ip: req.ip } })
} })
route('get', '/admin/auth/me', { tag: 'admin auth', summary: 'Current staff member', access: 'admin', handler: ({ req, user }) => ({ id: user.id, name: user.name, permissions: [...req.auth!.permissions] }) })
route('post', '/admin/auth/logout', { tag: 'admin auth', summary: 'Admin sign-out', access: 'admin', async handler({ req, res }) { await db.session.deleteMany({ where: { id: req.auth!.sessionId } }); clearSession(res, 'ADMIN') } })
