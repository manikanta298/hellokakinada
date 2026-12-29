import multer from 'multer'
import sharp from 'sharp'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { open, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { db, json } from '../lib/db.ts'
import { bad } from '../lib/errors.ts'
import { isHeic, readHeic } from '../lib/heic.ts'
import { route } from '../lib/http.ts'
import { hit } from '../lib/ratelimit.ts'
import { setting } from '../lib/settings.ts'
import { checkVideo, NotVideo } from '../lib/video.ts'
import { storage } from '../providers/storage.ts'
const PIXELS = 50_000_000, TYPES_TEXT = 'Upload JPG, PNG or HEIC photos, or MP4 or MOV videos.'
export const isVideo = (m: { mime: string }) => m.mime.startsWith('video/')
/* Who sent a file and what it was called. Kept apart from ownerId, which moves with the listing. */
export type By = { uploaderId?: string | null; as: 'USER' | 'ADMIN' | 'IMPORT'; name?: string }
const stamp = (by?: By) => ({ uploaderId: by?.uploaderId ?? null, uploadedAs: by?.as ?? null, originalName: by?.name?.normalize('NFC').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e]/g, '').slice(0, 255) || null })
/* Every photo is decoded and written again: this proves it is an image and drops hidden data such as GPS position. */
export async function openImage(buf: Buffer) {
  /* Only real photo bytes reach the image library, whatever the file is called. */
  const no = () => bad('NOT_IMAGE', 'Upload a JPG, PNG or HEIC photo.'), known = buf.subarray(0, 3).toString('hex') === 'ffd8ff' || buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' || (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP'), heic = isHeic(buf); if (!known && !heic) throw no()
  let img: ReturnType<typeof sharp>; try { if (heic) { const r = await readHeic(buf, PIXELS); img = sharp(r.data, { raw: { width: r.width, height: r.height, channels: 4 }, limitInputPixels: PIXELS }).removeAlpha() } else { img = sharp(buf, { limitInputPixels: PIXELS, failOn: 'error' }); if (!['jpeg', 'png', 'webp'].includes((await img.metadata()).format ?? '')) throw 0 } } catch { throw heic ? bad('NOT_IMAGE', 'This iPhone photo could not be opened. Please try another, or save it as JPG.') : no() }
  return img
}
export async function storeImage(buf: Buffer, ownerId: string | null, by?: By, side = 1600) {
  const img = await openImage(buf)
  let full, thumb; try { full = await img.clone().rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true }); thumb = await img.clone().rotate().resize(480, 360, { fit: 'cover' }).webp({ quality: 75 }).toBuffer() } catch { throw bad('NOT_IMAGE', 'This photo is damaged. Please try another.') }
  const base = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}`, key = `${base}.webp`, thumbKey = `${base}-t.webp`
  await storage.put(key, full.data, 'image/webp'); await storage.put(thumbKey, thumb, 'image/webp')
  return db.media.create({ data: { ...stamp(by), ownerId, key, thumbKey, mime: 'image/webp', bytes: full.data.length, width: full.info.width, height: full.info.height } })
}
/* MOV and MP4 are the same kind of container, and browsers play both when they are served as MP4. */
export async function storeVideo(path: string, bytes: number, ownerId: string | null, by?: By) {
  let v; try { v = await checkVideo(path) } catch (e) { if (e instanceof NotVideo) throw bad('NOT_VIDEO', e.message === 'incomplete' ? 'This video is damaged or incomplete. Please try another.' : 'Upload an MP4 or MOV video.'); throw e }
  const key = `${new Date().toISOString().slice(0, 7)}/${randomUUID()}.mp4`; await storage.putFile(key, path, 'video/mp4')
  const m = await db.media.create({ data: { ...stamp(by), ownerId, key, mime: 'video/mp4', bytes, width: v.width || null, height: v.height || null } })
  return { ...m, note: /^(hvc1|hev1|dv)/.test(v.codec) ? 'This video uses HEVC, which some older phones and computers cannot play.' : undefined }
}
export const clipView = (m: { id: string; key: string; width: number | null; height: number | null }) => ({ id: m.id, url: storage.url(m.key), width: m.width, height: m.height })

const dir = join(tmpdir(), 'hk-incoming'); mkdirSync(dir, { recursive: true })
const EXT = { image: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], video: ['mp4', 'mov', 'm4v'] }
const kind = (name: string, mime: string): 'image' | 'video' | null => {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase(), byExt = ext && (EXT.image.includes(ext) ? 'image' : EXT.video.includes(ext) ? 'video' : null), byMime = /^image\/(jpeg|jpg|pjpeg|png|webp|heic|heif)(-sequence)?$/.test(mime) ? 'image' : /^video\/(mp4|quicktime|x-m4v)$/.test(mime) ? 'video' : null
  if (ext && !byExt) return null; if (mime && mime !== 'application/octet-stream' && !byMime) return null; if (byExt && byMime && byExt !== byMime) return null; return byExt || byMime
}
/* Refused by name and type before anything is written; what is written waits outside the public folder until its content has been checked. */
const receive = async (req: any, res: any, next: any) => {
  if (!req.auth) return next()
  const { videoMb } = await setting('uploads'); let refused: string | undefined
  multer({ defParamCharset: 'utf8', storage: multer.diskStorage({ destination: dir, filename: (_r, _f, cb) => cb(null, randomUUID()) }), limits: { fileSize: videoMb * 1024 * 1024, files: 20 }, fileFilter: (_r, f, cb) => { const ok = !!kind(f.originalname, f.mimetype); if (!ok) refused ??= f.originalname; cb(null, ok) } }).array('file', 20)(req, res, (e: any) => {
    if (refused || e) { void Promise.all(((req.files ?? []) as any[]).map((f) => rm(f.path, { force: true }))); return next(refused ? bad('FILE_TYPE', `“${refused.slice(0, 80)}” cannot be used. ${TYPES_TEXT}`) : bad('UPLOAD', e.code === 'LIMIT_FILE_SIZE' ? `The file is larger than ${videoMb} MB.` : 'The upload failed. Please try again.')) }
    next()
  })
}
/* Videos are heavy, so only people whose plan includes one may send them. Which listing gets it is checked again when the listing is saved. */
async function mayVideo(userId: string) {
  const on = (b: any) => Number(json<any>(b, {}).maxVideos ?? 0) > 0, now = new Date(); if (on((await db.subscriptionPlan.findUnique({ where: { key: 'free' } }))?.benefits)) return true
  return (await db.subscription.findMany({ where: { status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gt: now }, listing: { ownerId: userId } }, select: { benefits: true } })).some((s) => on(s.benefits))
}
const take = async ({ req, user }: { req: any; user: { id: string } }) => {
  const files = (req.files ?? []) as Express.Multer.File[], staff = req.auth!.kind === 'ADMIN'
  try {
    if (!files.length) throw bad('NO_FILE', 'Choose a photo or video.')
    const by = (f: Express.Multer.File): By => ({ uploaderId: user.id, as: staff ? 'ADMIN' : 'USER', name: f.originalname }), side = staff && req.query?.for === 'banner' ? 2400 : 1600, { photoMb } = await setting('uploads'), save = async (f: Express.Multer.File) => {
      await hit(`upload:${user.id}`, staff ? 2000 : 200, 3600)
      const h = await open(f.path), start = Buffer.alloc(16); await h.read(start, 0, 16, 0).finally(() => h.close())
      if (kind(f.originalname, f.mimetype) === 'video') { if (isHeic(start)) throw bad('NOT_VIDEO', 'Upload an MP4 or MOV video.'); if (!staff && !(await mayVideo(user.id))) throw bad('NO_VIDEO_PLAN', 'Videos come with a paid plan. Upgrade the listing to add one.'); await hit(`video:${user.id}`, staff ? 300 : 20, 3600); const m = await storeVideo(f.path, f.size, user.id, by(f)); return { ...clipView(m), kind: 'video', note: m.note } }
      if (f.size > photoMb * 1024 * 1024) throw bad('TOO_LARGE', `A photo can be at most ${photoMb} MB.`)
      const m = await storeImage(await readFile(f.path), user.id, by(f), side); return { id: m.id, kind: 'image', key: m.key, url: storage.url(m.key), thumb: storage.url(m.thumbKey!), width: m.width, height: m.height }
    }
    if (files.length === 1) return await save(files[0])
    const items: any[] = []; for (const f of files) try { items.push(await save(f)) } catch (e: any) { if (!e.status) throw e; items.push({ name: f.originalname, error: { code: e.code, message: e.message } }) }
    return { items }
  } finally { await Promise.all(files.map((f) => rm(f.path, { force: true }))) }
}
const what = 'Upload photos (JPG, PNG, WebP, HEIC) and videos (MP4, MOV), one or several in the field “file”. One file answers with that file; several answer with items in the same order'
route('post', '/media', { tag: 'listings', summary: what, access: 'user', status: 201, multipart: true, before: [receive], handler: take })
/* The admin panel has a sign-in of its own, which only opens /admin addresses. */
route('post', '/admin/media', { tag: 'admin listings', summary: what, access: 'admin', status: 201, multipart: true, before: [receive], handler: take })
