import express, { type NextFunction, type Request, type Response } from 'express'
import cookieParser from 'cookie-parser'
import cors from 'cors'
import helmet from 'helmet'
import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import { env, isProd } from './config.ts'
import { authenticate } from './lib/auth.ts'
import { db } from './lib/db.ts'
import { ApiError } from './lib/errors.ts'
import { guard, security } from './lib/guard.ts'
import { api, openapi } from './lib/http.ts'
import './modules/auth.ts'
import './modules/listings.ts'
import './modules/admin-listings.ts'
import './modules/diaries.ts'
import './modules/faces.ts'
import './modules/leads.ts'
import './modules/payments.ts'
import './modules/whatsapp.ts'
import './modules/admin.ts'
import './modules/owner.ts'
import './modules/chats.ts'
import './modules/bin.ts'
import './modules/oldsite.ts'
import './modules/security.ts'
import './modules/claims.ts'
import './modules/safety.ts'
import './modules/gallery.ts'
import './modules/banners.ts'
import { burst } from './jobs.ts'
import { safeEqual } from './lib/crypto.ts'
export const app = express()
app.set('trust proxy', env.TRUST_PROXY); app.disable('x-powered-by')
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' }, contentSecurityPolicy: { directives: { scriptSrc: ["'self'"], upgradeInsecureRequests: isProd ? [] : null } } }))
app.use((req, res, next) => { req.requestId = randomUUID(); res.set('x-request-id', req.requestId); if (env.NODE_ENV !== 'test') { const t = Date.now(); res.on('finish', () => console.log(JSON.stringify({ t: new Date().toISOString(), id: req.requestId, m: req.method, p: req.path, s: res.statusCode, ms: Date.now() - t }))) } next() })
app.use(cors({ origin: [env.WEB_URL, env.ADMIN_URL].map((u) => new URL(u).origin), credentials: true, exposedHeaders: ['x-request-id'] }))
app.get('/health', async (_q, res) => { try { await db.$queryRaw`SELECT 1`; res.json({ ok: true }) } catch { res.status(503).json({ ok: false }) } })
app.use(guard)
if (env.STORAGE_PROVIDER === 'local') app.use('/media', express.static(resolve(env.UPLOAD_DIR), { immutable: true, maxAge: '1y', index: false, dotfiles: 'deny' }))
app.use(express.json({ limit: '1mb', verify: (req: any, _r, buf) => { if (req.originalUrl.startsWith('/v1/webhooks/')) req.rawBody = Buffer.from(buf) } })); app.use(cookieParser())
/* Lets a hosting cron job that can only open a web address do the background work. */
app.post('/internal/burst', async (req, res) => { if (!env.CRON_SECRET || !safeEqual(req.get('x-cron-secret') ?? '', env.CRON_SECRET)) throw new ApiError(401, 'UNAUTHENTICATED', 'Not allowed.'); res.json(await burst(45_000)) })
/* The full list of addresses helps developers, and attackers too. On the live server it stays closed unless API_DOCS=1. */
if (!isProd || env.API_DOCS === '1') {
app.get('/v1/openapi.json', (_q, res) => { res.json(openapi()) })
const ui = dirname(createRequire(import.meta.url).resolve('swagger-ui-dist/package.json'))
app.get('/docs/init.js', (_q, res) => { res.type('js').send("window.ui=SwaggerUIBundle({url:'/v1/openapi.json',dom_id:'#ui'})") })
app.get('/docs', (_q, res) => { res.send('<!doctype html><title>Hello Kakinada API</title><link rel="stylesheet" href="/docs/swagger-ui.css"><div id="ui"></div><script src="/docs/swagger-ui-bundle.js"></script><script src="/docs/init.js"></script>') })
app.use('/docs', express.static(ui, { index: false }))
}
app.use('/v1', (_q, res, next) => { res.set('cache-control', 'no-store'); next() }, authenticate, api)
app.use((_q, _r, next) => next(new ApiError(404, 'NOT_FOUND', 'There is nothing at this address.')))
/* A refusal while a file is still on its way makes the browser say that the connection broke, and the real reason is lost. So the rest is read and thrown away first, within limits. */
app.use((e: any, req: Request, _r: Response, next: NextFunction) => {
  if (req.readableEnded || req.destroyed || !/^multipart\//i.test(req.get('content-type') ?? '') || Number(req.get('content-length') ?? 0) > 120 * 1024 * 1024) return next(e)
  let done = false; const go = () => { if (!done) { done = true; clearTimeout(t); next(e) } }, t = setTimeout(go, 60_000); req.once('end', go).once('close', go).once('error', go); req.resume()
})
app.use((e: any, req: Request, res: Response, _n: NextFunction) => {
  if (e instanceof ApiError && e.code === 'BAD_SIGNATURE') void security('BAD_SIGNATURE', req, req.path)
  if (e instanceof ApiError && e.code === 'FORBIDDEN' && req.auth?.kind === 'ADMIN') void security('DENIED', req, `${req.auth.user.name}: ${req.method} ${req.path}`, req.auth.user.id)
  if (e instanceof ApiError) return void res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details } })
  if (e?.code === 'P2002') return void res.status(409).json({ error: { code: 'DUPLICATE', message: 'This already exists.' } })
  if (e?.code === 'P2025') return void res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This was not found.' } })
  if (e?.code === 'P2003') return void res.status(409).json({ error: { code: 'IN_USE', message: 'This refers to something missing, or is still in use.' } })
  if (e?.type === 'entity.too.large' || e?.type === 'entity.parse.failed') return void res.status(e.status).json({ error: { code: 'BAD_BODY', message: 'The request could not be read.' } })
  console.error(JSON.stringify({ level: 'error', id: req.requestId, path: req.path, message: e?.message, stack: e?.stack })); res.status(500).json({ error: { code: 'SERVER', message: 'Something went wrong on our side. Please try again.', details: { requestId: req.requestId } } })
})
