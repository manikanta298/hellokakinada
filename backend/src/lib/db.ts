import { PrismaMariaDb } from '@prisma/adapter-mariadb'
import { PrismaClient } from '../generated/client.ts'
import { env } from '../config.ts'
const u = new URL(env.DATABASE_URL)
export const db = new PrismaClient({ adapter: new PrismaMariaDb({
  host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password),
  database: u.pathname.slice(1), connectionLimit: 10,
  collation: 'UTF8MB4_UNICODE_CI', allowPublicKeyRetrieval: u.hostname === '127.0.0.1' || u.hostname === 'localhost',
  /* Hostinger's database gives a prepared value another collation than the text around it, and then refuses every text search (error 1267). Sending the values inside the statement, escaped by the driver, avoids that. */
}, { useTextProtocol: true }) })
export type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0]
/* MariaDB stores JSON as text and some drivers hand it back unparsed. */
export const json = <T>(v: unknown, fallback: T): T => { if (v == null) return fallback; if (typeof v === 'string') { try { return JSON.parse(v) as T } catch { return fallback } } return v as T }
(BigInt.prototype as any).toJSON = function () { return Number(this) }
