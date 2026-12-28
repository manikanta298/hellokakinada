import type { Request } from 'express'
import { db, type Tx } from './db.ts'
/* Each of these can hand the site to someone else, so the owner hears of it at once. */
const SENSITIVE: Record<string, string> = { 'user.role': 'A staff role was given or removed', 'role.create': 'A staff role was added', 'role.update': 'A staff role was changed', 'role.delete': 'A staff role was deleted', 'setting.update': 'Settings were changed', 'leads.export': 'All leads were downloaded', 'payment.refund': 'A payment was refunded' }
export const audit = (req: Request | null, action: string, entity: string, entityId: string | null, data?: object, tx: Tx | typeof db = db) => { if (SENSITIVE[action] && req?.auth) void import('./guard.ts').then((g) => g.security('CHANGE', req, `${SENSITIVE[action]} by ${req.auth!.user.name}${entity === 'Setting' && entityId ? ` (${entityId})` : ''}`, req.auth!.user.id)); return write(req, action, entity, entityId, data, tx) }
const write = (req: Request | null, action: string, entity: string, entityId: string | null, data?: object, tx: Tx | typeof db = db) =>
  tx.auditLog.create({ data: { actorId: req?.auth?.user.id ?? null, action, entity, entityId, data: data as any, ip: req?.ip?.slice(0, 64) } })
