import { randomUUID } from 'node:crypto'
import { db, json, type Tx } from './db.ts'
/* Database-backed queue: works without Redis, and a job is written in the same transaction as the change that caused it. */
export const enqueue = async (type: string, payload: object, o: { runAt?: Date; uniqueKey?: string; maxAttempts?: number; tx?: Tx } = {}) => {
  await (o.tx ?? db).backgroundJob.createMany({ data: [{ type, payload: payload as any, runAt: o.runAt ?? new Date(), uniqueKey: o.uniqueKey, maxAttempts: o.maxAttempts ?? 5 }], skipDuplicates: true })
}
export type Handler = (payload: any, job: { last: boolean }) => Promise<void>
export async function runNext(handlers: Record<string, Handler>): Promise<boolean> {
  const me = randomUUID(), now = new Date()
  await db.$executeRaw`UPDATE BackgroundJob SET status = 'RUNNING', lockedBy = ${me}, lockedAt = ${now}, attempts = attempts + 1 WHERE status = 'QUEUED' AND runAt <= ${now} ORDER BY runAt LIMIT 1`
  const job = await db.backgroundJob.findFirst({ where: { lockedBy: me } })
  if (!job) return false
  try {
    const h = handlers[job.type]; if (!h) throw new Error(`No handler for ${job.type}`)
    await h(json(job.payload, {}), { last: job.attempts >= job.maxAttempts })
    await db.backgroundJob.update({ where: { id: job.id }, data: { status: 'DONE', lockedBy: null, uniqueKey: null } })
  } catch (e: any) {
    const dead = job.attempts >= job.maxAttempts || e?.permanent
    if (process.env.NODE_ENV !== 'test') console.error(`[jobs] ${job.type}, try ${job.attempts}${dead ? ' (given up)' : ''}: ${String(e?.message ?? e).replace(/[\w.+-]+@[\w.-]+/g, '(email)').replace(/ExponentPushToken\[[^\]]*\]/g, '(phone)').slice(0, 300)}`)
    await db.backgroundJob.update({ where: { id: job.id }, data: { status: dead ? 'DEAD' : 'QUEUED', lockedBy: null, lastError: String(e?.message ?? e).slice(0, 2000), runAt: new Date(Date.now() + 2 ** job.attempts * 5000) } })
  }
  return true
}
/* A worker that died mid-job leaves it RUNNING; hand it back after ten minutes. */
export const releaseStale = () => db.backgroundJob.updateMany({ where: { status: 'RUNNING', lockedAt: { lt: new Date(Date.now() - 600_000) } }, data: { status: 'QUEUED', lockedBy: null } })
