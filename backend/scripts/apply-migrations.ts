/* Applies prisma/migrations in order and records them in Prisma's own table, so `prisma migrate` and this script can be mixed.
   Runs when the API starts, and by hand with: npm run migrate:sql. A database lock lets only one process work at a time. */
import { readdirSync, readFileSync, existsSync } from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import mariadb from 'mariadb'
const dir = join(dirname(fileURLToPath(import.meta.url)), '../prisma/migrations')
/* Anything that can lose data waits for a person who has made a backup. */
export const losesData = (sql: string) => /\b(DROP\s+(TABLE|COLUMN|DATABASE)|TRUNCATE|DELETE\s+FROM|DROP\s+`)/i.test(sql.replace(/--.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, ''))
export async function migrate() {
  if (existsSync('.env') && process.env.NODE_ENV !== 'test') process.loadEnvFile('.env')
  const u = new URL(process.env.DATABASE_URL!), name = u.pathname.slice(1), lock = `hk:${name}:migrate`.slice(0, 64)
  const db = await mariadb.createConnection({ host: u.hostname, port: Number(u.port || 3306), user: decodeURIComponent(u.username), password: decodeURIComponent(u.password), database: name, multipleStatements: true, allowPublicKeyRetrieval: ['127.0.0.1', 'localhost'].includes(u.hostname) })
  try {
    const [{ got }] = await db.query('SELECT GET_LOCK(?, 60) got', [lock]); if (Number(got) !== 1) throw new Error('Another process has been changing the database for a minute')
    const [{ n }] = await db.query("SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name <> '_prisma_migrations'"), [{ ours }] = await db.query("SELECT COUNT(*) ours FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = '_prisma_migrations'")
    /* Protects against DATABASE_URL pointing at WordPress or another application by mistake. */
    if (Number(n) && !Number(ours)) throw new Error(`Database “${name}” already holds ${n} tables of something else. Use a new, empty database`)
    await db.query('CREATE TABLE IF NOT EXISTS `_prisma_migrations` (`id` VARCHAR(36) PRIMARY KEY NOT NULL, `checksum` VARCHAR(64) NOT NULL, `finished_at` DATETIME(3), `migration_name` VARCHAR(255) NOT NULL, `logs` TEXT, `rolled_back_at` DATETIME(3), `started_at` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), `applied_steps_count` INTEGER UNSIGNED NOT NULL DEFAULT 0) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci')
    const done = new Set((await db.query('SELECT migration_name n FROM _prisma_migrations WHERE finished_at IS NOT NULL')).map((r: any) => r.n))
    for (const d of readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort()) {
      if (done.has(d)) continue
      const sql = readFileSync(join(dir, d, 'migration.sql'), 'utf8'); if (losesData(sql) && process.env.ALLOW_DATA_LOSS !== d) throw new Error(`Migration ${d} removes data. Make a backup, then set ALLOW_DATA_LOSS=${d} for one start`)
      await db.query(sql); await db.query('INSERT INTO _prisma_migrations (id, checksum, finished_at, migration_name, applied_steps_count) VALUES (?,?,NOW(3),?,1)', [randomUUID(), createHash('sha256').update(sql).digest('hex'), d]); console.log('applied', d)
    }
  } finally { await db.query('SELECT RELEASE_LOCK(?)', [lock]).catch(() => {}); await db.end() }
}
if (/apply-migrations\.(ts|js)$/.test(process.argv[1] ?? '')) await migrate()
