/* The file a hosting panel starts (Hostinger: entry file server.js). It applies new database migrations first, and then opens the port the host gives it.
   It runs the plain JavaScript that `npm run build` puts in dist/. Without a build it compiles the TypeScript code as it starts, which needs an extra process that shared hosts may stop. */
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
process.chdir(dirname(fileURLToPath(import.meta.url)))
process.env.NODE_ENV ??= 'production'
/* Hostinger loads this file with require(), which does not allow a top-level await. */
async function start() {
  try {
    const built = existsSync('dist/server.js'); if (!built) (await import('tsx/esm/api')).register()
    const load = (name, source) => import(built ? `./dist/${name}.js` : source)
    if (process.env.MIGRATE_ON_START !== '0') await (await load('apply-migrations', './scripts/apply-migrations.ts')).migrate()
    if (process.env.SEED_ON_START === '1') { await (await load('seed', './prisma/seed.ts')).seed(); console.log('Starting data is in place. Remove SEED_ON_START, ADMIN_MOBILE and ADMIN_PASSWORD now.') }
    await load('server', './src/server.ts')
  } catch (e) { console.error('The API could not start:', e); process.exit(1) }
}
start()
