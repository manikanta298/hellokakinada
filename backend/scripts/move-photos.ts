/* Copies photos and videos from this server's disk to Cloudflare R2 before switching STORAGE_PROVIDER to s3. Checks each one, never deletes the local copy, and can be run again.
     Fill in the S3_* values, then: npm run photos:move */
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { env } from '../src/config.ts'
import { db } from '../src/lib/db.ts'
import { s3 } from '../src/providers/storage.ts'
export async function moveFiles(dir = env.UPLOAD_DIR) {
  const to = s3(), out = { copied: 0, already: 0, missing: [] as string[] }, keys = new Map<string, string>(); for (const m of await db.media.findMany()) for (const k of [m.key, m.thumbKey]) if (k) keys.set(k, m.mime)
  for (const [key, mime] of keys) { if (await to.has(key)) { out.already++; continue } const p = join(resolve(dir), key); if (!existsSync(p)) { out.missing.push(key); continue } await to.putFile(key, p, mime); if (!(await to.has(key))) throw new Error(`${key} was not saved`); out.copied++ }
  return out
}
if (process.argv[1]?.endsWith('move-photos.ts')) { const r = await moveFiles(); console.log(r); await db.$disconnect(); process.exit(r.missing.length ? 2 : 0) }
