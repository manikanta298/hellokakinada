import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { db } from '../lib/db.ts'
import { bad } from '../lib/errors.ts'
import { route } from '../lib/http.ts'
import { hit } from '../lib/ratelimit.ts'
import { storage } from '../providers/storage.ts'
import { openImage } from './media.ts'
/* A member's own picture. It is cut square, written anew and kept apart from listing photos. */
const receive = (req: any, res: any, next: any) => (!req.auth ? next() : multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024, files: 1 } }).single('file')(req, res, (e: any) => next(e ? bad('FILE', e.code === 'LIMIT_FILE_SIZE' ? 'The photo is larger than 8 MB. Please choose a smaller one.' : 'The photo could not be read. Please choose it again.') : undefined)))
/* Pictures from the old site belong to the media list, which looks after them itself. */
export const dropFace = async (key: string | null) => { if (key && !(await db.media.count({ where: { OR: [{ key }, { thumbKey: key }] } })) && !(await db.user.count({ where: { avatarKey: key } }))) await storage.remove(key).catch(() => {}) }
route('post', '/me/photo', { before: [receive], tag: 'auth', summary: 'Set my profile picture (field “file”)', access: 'user', multipart: true, async handler({ req, user }) {
  await hit(`face:${user.id}`, 20, 3600); if (!req.file) throw bad('FILE', 'Choose a photo.')
  const img = await openImage(req.file.buffer); let out: Buffer; try { out = await img.rotate().resize(480, 480, { fit: 'cover', position: 'attention' }).webp({ quality: 82 }).toBuffer() } catch { throw bad('FILE', 'This photo is damaged. Please try another.') }
  const key = `faces/${randomUUID()}.webp`, old = (await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { avatarKey: true } })).avatarKey
  await storage.put(key, out, 'image/webp'); await db.user.update({ where: { id: user.id }, data: { avatarKey: key } }); await dropFace(old); return { photo: storage.url(key) }
} })
route('delete', '/me/photo', { tag: 'auth', summary: 'Remove my profile picture', access: 'user', async handler({ user }) { const old = (await db.user.findUniqueOrThrow({ where: { id: user.id }, select: { avatarKey: true } })).avatarKey; await db.user.update({ where: { id: user.id }, data: { avatarKey: null } }); await dropFace(old) } })
