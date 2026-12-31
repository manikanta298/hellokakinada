import mariadb, { type Connection } from 'mariadb'
import { env } from './config.ts'
import { db } from './lib/db.ts'
import { deliver } from './lib/notify.ts'
import { checkReceipt, pushGuests, pushHello } from './lib/push.ts'
import { runNext, type Handler } from './lib/queue.ts'
import { fetchListingImages } from './modules/bulk.ts'
import { forwardLead } from './modules/leads.ts'
import { maintenance } from './modules/maintenance.ts'
import { broadcast } from './modules/ops.ts'
import { removeFiles } from './modules/gallery.ts'
import { reconcile } from './modules/payments.ts'
import { sendTick, syncTemplates } from './modules/whatsapp.ts'
import { whatsapp } from './providers/whatsapp.ts'
/* Background work, written once and run in one of two ways: a permanent worker (VPS), or short bursts started by a cron job (shared hosting). */
export const handlers: Record<string, Handler> = { 'notification.deliver': deliver, 'media.remove': removeFiles, 'push.hello': pushHello, 'push.guests': pushGuests, 'push.receipt': checkReceipt, 'notification.broadcast': broadcast, 'lead.forward': forwardLead, 'listing.images': fetchListingImages }
export const safe = async (n: string, f: () => Promise<unknown>) => { try { return await f() } catch (e: any) { console.error(`[jobs] ${n}: ${e.stack ?? e}`); return false } }
/* Named database locks keep each kind of work to one runner, however many are started. They need a connection of their own. */
const u = new URL(env.DATABASE_URL)
/* Some hosts close a quiet connection after 20 seconds. A small question every few seconds keeps it, and a break is only noted: without a listener it would stop the whole server. */
export const lockConnection = async () => { const c = await mariadb.createConnection({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), allowPublicKeyRetrieval: ['127.0.0.1', 'localhost'].includes(u.hostname) }); const t = setInterval(() => { c.ping().catch(() => clearInterval(t)) }, 5000).unref(); c.on('error', (e: Error) => { clearInterval(t); console.error(`[jobs] database connection closed: ${e.message}`) }); c.on('end', () => clearInterval(t)); return c }
/* The database name is part of the lock, so a test copy on the same server never blocks the real one. */
const lockName = (n: string) => `hk:${u.pathname.slice(1)}:${n}`.slice(0, 64)
export async function withLock(c: Connection, name: string, f: () => Promise<unknown>) { const [{ got }] = await c.query('SELECT GET_LOCK(?, 0) got', [lockName(name)]); if (Number(got) !== 1) return false; try { await f(); return true } finally { await c.query('SELECT RELEASE_LOCK(?)', [lockName(name)]).catch(() => { /* a closed connection has let go already */ }) } }
export const beat = async (mode: 'worker' | 'cron') => { const value = { at: new Date().toISOString(), mode }; await db.setting.upsert({ where: { key: 'runtime:worker' }, create: { key: 'runtime:worker', value }, update: { value } }) }
export const housekeeping = async () => { await maintenance(); await reconcile() }
/* On shared hosting nothing runs beside the API, so the API does the work itself: waiting messages every few seconds, the rest every minute.
   Safe with several copies and next to a real worker: every job is taken by one runner only. */
export function workInside() {
  let stop = false, last = 0; const nap = (ms: number) => new Promise((r) => setTimeout(r, ms).unref())
  void (async () => { while (!stop) {
    if (Date.now() - last > 60_000) { last = Date.now(); await safe('burst', () => burst(45_000)) }
    let n = 0; while (!stop && (await safe('jobs', () => runNext(handlers)))) n++; if (n && env.NODE_ENV !== 'test') console.log(`[jobs] ${n} done`)
    await nap(3000)
  } })()
  return () => { stop = true }
}
/* One burst. Stops by itself before the time is up, so a web request or cron slot is never cut off in the middle of a message. */
export async function burst(ms = 50_000) {
  const end = Date.now() + ms, c = await lockConnection(), done = { jobs: 0, messages: 0 }
  try {
    const ran = await withLock(c, 'burst', async () => {
      await beat('cron'); await safe('housekeeping', housekeeping)
      if (whatsapp) { const last = await db.waTemplate.findFirst({ orderBy: { syncedAt: 'desc' }, select: { syncedAt: true } }); if (!last || Date.now() - last.syncedAt.getTime() > 900_000) await safe('templates', syncTemplates) }
      let idle = false
      while (Date.now() < end && !idle) {
        idle = true; for (let i = 0; i < 50 && Date.now() < end; i++) { if (!(await safe('jobs', () => runNext(handlers)))) break; done.jobs++; idle = false }
        if (Date.now() < end - 15_000) await withLock(c, 'whatsapp', async () => { const n = Number(await safe('whatsapp', () => sendTick())); if (n) { done.messages += n; idle = false } })
      }
    })
    if (done.jobs && env.NODE_ENV !== 'test') console.log(`[jobs] ${done.jobs} done`)
    return { ran, ...done }
  } finally { await c.end().catch(() => {}) }
}
