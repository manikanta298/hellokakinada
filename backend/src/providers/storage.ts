import { createReadStream } from 'node:fs'
import { access, copyFile, mkdir, readdir, stat, writeFile, rm } from 'node:fs/promises'
import { dirname, join, relative, resolve } from 'node:path'
import { S3Client, PutObjectCommand, DeleteObjectCommand, HeadObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3'
import { env } from '../config.ts'
export interface Storage { put(key: string, data: Buffer, mime: string): Promise<void>; /* For large files: never holds the whole file in memory. */ putFile(key: string, path: string, mime: string): Promise<void>; remove(key: string): Promise<void>; has(key: string): Promise<boolean>; /* Every file that is really there, for the check in the media gallery. */ list(): Promise<{ key: string; bytes: number; at: Date }[]>; url(key: string): string }
const local: Storage = {
  async put(key, data) { const p = join(resolve(env.UPLOAD_DIR), key); await mkdir(dirname(p), { recursive: true }); await writeFile(p, data) },
  async putFile(key, path) { const p = join(resolve(env.UPLOAD_DIR), key); await mkdir(dirname(p), { recursive: true }); await copyFile(path, p) },
  async remove(key) { await rm(join(resolve(env.UPLOAD_DIR), key), { force: true }) },
  async has(key) { try { await access(join(resolve(env.UPLOAD_DIR), key)); return true } catch { return false } },
  async list() { const root = resolve(env.UPLOAD_DIR), out: { key: string; bytes: number; at: Date }[] = []; for (const f of await readdir(root, { recursive: true, withFileTypes: true }).catch(() => [])) if (f.isFile()) { const p = join(f.parentPath, f.name), s = await stat(p).catch(() => null); if (s) out.push({ key: relative(root, p).replaceAll('\\', '/'), bytes: s.size, at: s.mtime }) } return out },
  url: (key) => `${env.API_URL}/media/${key}`,
}
export function s3(): Storage {
  const c = new S3Client({ region: 'auto', endpoint: env.S3_ENDPOINT, credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY }, forcePathStyle: true })
  return {
    async put(Key, Body, ContentType) { await c.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key, Body, ContentType, CacheControl: 'public, max-age=31536000, immutable' })) },
    async putFile(Key, path, ContentType) { await c.send(new PutObjectCommand({ Bucket: env.S3_BUCKET, Key, Body: createReadStream(path), ContentLength: (await stat(path)).size, ContentType, CacheControl: 'public, max-age=31536000, immutable' })) },
    async remove(Key) { await c.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key })) },
    async has(Key) { try { await c.send(new HeadObjectCommand({ Bucket: env.S3_BUCKET, Key })); return true } catch (e: any) { if (e?.$metadata?.httpStatusCode === 404) return false; throw e } },
    async list() { const out: { key: string; bytes: number; at: Date }[] = []; let ContinuationToken: string | undefined; do { const r = await c.send(new ListObjectsV2Command({ Bucket: env.S3_BUCKET, ContinuationToken })); for (const o of r.Contents ?? []) out.push({ key: o.Key!, bytes: Number(o.Size ?? 0), at: o.LastModified ?? new Date(0) }); ContinuationToken = r.NextContinuationToken } while (ContinuationToken); return out },
    url: (key) => `${env.S3_PUBLIC_URL.replace(/\/$/, '')}/${key}`,
  }
}
export const storage: Storage = env.STORAGE_PROVIDER === 's3' ? s3() : local
/* Writes a file, reads it back the way a visitor would, and removes it. */
export async function checkStorage(t: Storage = storage) {
  const key = `health/${Date.now()}.txt`, want = `ok ${key}`; await t.put(key, Buffer.from(want), 'text/plain')
  try { if (!(await t.has(key))) throw new Error('The test file was not saved'); const r = await fetch(t.url(key), { signal: AbortSignal.timeout(10_000) }); if (!r.ok || (await r.text()) !== want) throw new Error(`Files are saved but cannot be opened at ${new URL(t.url(key)).origin} (HTTP ${r.status}). Turn on public access for the bucket.`) } finally { await t.remove(key) }
  return env.STORAGE_PROVIDER === 's3' ? `Wrote, opened and removed a test file in ${env.S3_BUCKET}` : 'Photos are kept on this server’s own disk'
}
