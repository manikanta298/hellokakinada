import type { NextFunction, Request, Response } from 'express'
import type { User } from '../generated/client.ts'
import { env, isProd } from '../config.ts'
import { db, json } from './db.ts'
import { sha256, token } from './crypto.ts'
import { ApiError } from './errors.ts'
import { addDays } from './util.ts'
export type AuthContext = { user: User; kind: 'USER' | 'ADMIN'; sessionId: string; permissions: Set<string> }
const COOKIE = { USER: 'hk_session', ADMIN: 'hk_admin' } as const
const cookieOpts = { httpOnly: true, secure: isProd, sameSite: 'lax' as const, path: '/', ...(env.COOKIE_DOMAIN && { domain: env.COOKIE_DOMAIN }) }

export async function startSession(req: Request, res: Response, userId: string, kind: 'USER' | 'ADMIN') {
  const t = token(), expiresAt = kind === 'ADMIN' ? new Date(Date.now() + 12 * 3600_000) : addDays(new Date(), 60)
  await db.session.create({ data: { tokenHash: sha256(t), userId, kind, expiresAt, userAgent: req.get('user-agent')?.slice(0, 300), ip: req.ip?.slice(0, 64) } })
  /* Mobile keeps the token in secure storage. Browsers only ever get an httpOnly cookie. */
  if (req.get('x-client') === 'mobile' && kind === 'USER') return { token: t }
  res.cookie(COOKIE[kind], t, { ...cookieOpts, expires: expiresAt })
  return {}
}
export const clearSession = (res: Response, kind: 'USER' | 'ADMIN') => res.clearCookie(COOKIE[kind], cookieOpts)

const origins = new Set([env.WEB_URL, env.ADMIN_URL, env.API_URL].map((u) => new URL(u).origin))
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const bearer = req.get('authorization')?.match(/^Bearer (.+)$/)?.[1]
  const want = req.path.startsWith('/admin') ? 'ADMIN' : 'USER'
  const raw = bearer ?? req.cookies?.[COOKIE[want]]
  if (!raw) return next()
  /* Cookies are sent by the browser on its own, so a change made with one must come from our own pages. */
  if (!bearer && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !origins.has(req.get('origin') ?? '')) throw new ApiError(403, 'BAD_ORIGIN', 'This request did not come from Hello Kakinada.')
  const s = await db.session.findUnique({ where: { tokenHash: sha256(raw) }, include: { user: { include: { adminRole: true } } } })
  /* The admin panel signs out by itself after two hours without use. */
  if (s?.kind === 'ADMIN' && Date.now() - s.lastSeenAt.getTime() > 2 * 3600_000) { await db.session.deleteMany({ where: { id: s.id } }); return next() }
  if (!s || s.expiresAt < new Date() || s.kind !== want || s.user.status !== 'ACTIVE' || (s.kind === 'ADMIN' && !s.user.adminRole)) return next()
  if (Date.now() - s.lastSeenAt.getTime() > 600_000) await db.session.update({ where: { id: s.id }, data: { lastSeenAt: new Date() } })
  const { adminRole, ...user } = s.user
  req.auth = { user, kind: s.kind, sessionId: s.id, permissions: new Set(s.kind === 'ADMIN' ? json<string[]>(adminRole!.permissions, []) : []) }
  next()
}
