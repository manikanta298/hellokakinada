import { existsSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { env } from '../config.ts'
import { audit } from '../lib/audit.ts'
import { db, json } from '../lib/db.ts'
import { ApiError, conflict } from '../lib/errors.ts'
import { route } from '../lib/http.ts'
import { importOldSite, type OldSite } from '../lib/wpimport.ts'
/* The old WordPress site, brought over from the admin panel. Nothing works until the owner sets one of these on the server:
     WP_ROOT                       the folder of the WordPress site on this same server. Its own wp-config.php says which database to read, so nobody types or sees a password.
     WP_DATABASE_URL + WP_UPLOADS  a restored copy.
   Either way the connection is read only. No answer here ever contains the address or password of the database. */
const phpString = (src: string, name: string) => { const m = src.match(new RegExp(`^[ \\t]*define\\(\\s*['"]${name}['"]\\s*,\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|"((?:[^"\\\\]|\\\\.)*)")`, 'm')); return m ? (m[1] ?? m[2]).replace(/\\(['"\\])/g, '$1') : undefined }
export function readWpConfig(src: string) {
  const [name, user, pass, host = 'localhost'] = ['DB_NAME', 'DB_USER', 'DB_PASSWORD', 'DB_HOST'].map((k) => phpString(src, k)); if (!name || !user || pass === undefined) throw new Error('wp-config.php has no readable database settings')
  const [h, port] = host.split(':'), e = encodeURIComponent
  /* "localhost" can mean IPv6 to Node.js, which the database may not accept. */
  return { url: `mysql://${e(user)}:${e(pass)}@${!h || h === 'localhost' ? '127.0.0.1' : h}:${/^\d+$/.test(port ?? '') ? port : 3306}/${e(name)}`, prefix: src.match(/^\s*\$table_prefix\s*=\s*['"](\w+)['"]/m)?.[1] ?? 'wp_' }
}
const configured = () => !!(env.WP_DATABASE_URL || env.WP_ROOT)
function source(): Pick<OldSite, 'url' | 'uploads' | 'prefix' | 'site'> {
  let s: { url: string; prefix: string }, uploads = env.WP_UPLOADS
  if (env.WP_DATABASE_URL) s = { url: env.WP_DATABASE_URL, prefix: env.WP_PREFIX || 'wp_' }
  else { const f = join(env.WP_ROOT, 'wp-config.php'); if (!existsSync(f)) throw new Error('No wp-config.php was found in the folder named in WP_ROOT'); s = readWpConfig(readFileSync(f, 'utf8')); uploads ||= join(env.WP_ROOT, 'wp-content/uploads') }
  if (new URL(s.url).pathname === new URL(env.DATABASE_URL).pathname) throw new Error('That is the new site’s own database')
  if (!uploads || !existsSync(uploads) || !statSync(uploads).isDirectory()) throw new Error('The photo folder (wp-content/uploads) was not found')
  return { ...s, uploads, site: env.WP_SITE || undefined }
}
type State = { doing: 'look' | 'import'; status: 'running' | 'done' | 'failed'; startedAt: string; at: string; step?: string; done?: number; total?: number; error?: string }
const get = async (key: string) => json<any>((await db.setting.findUnique({ where: { key: `oldsite:${key}` } }))?.value, null)
const put = (key: string, value: any) => db.setting.upsert({ where: { key: `oldsite:${key}` }, create: { key: `oldsite:${key}`, value }, update: { value } })
const alive = (s: State | null) => s?.status === 'running' && Date.now() - +new Date(s.at) < 120_000
/* Database errors can name the user and host, so only messages written here, or a short code, are shown. The full text goes to the server log. */
const plain = (e: any) => (e?.sqlState || e?.errno || e?.code ? `The database refused or lost the connection (${e.code ?? e.errno})` : String(e?.message ?? e).slice(0, 300))
let busy = false
async function run(doing: State['doing'], ownerId: string) {
  const startedAt = new Date().toISOString(), now: State = { doing, status: 'running', startedAt, at: startedAt }
  const save = () => put('state', { ...now, at: new Date().toISOString() }), beat = setInterval(() => void save().catch(() => {}), 5000)
  try {
    await save()
    const r = await importOldSite({ ...source(), inspect: doing === 'look', fallbackOwnerId: ownerId, log: () => {}, step: (step, done, total) => Object.assign(now, { step, done, total }) })
    /* Old code snippets can hold keys, so only their names are kept. */
    if (r.look) await put('look', { at: new Date().toISOString(), ...r.look, snippets: r.look.snippets.map((s) => ({ title: s.post_title, type: s.post_type, status: s.post_status })) })
    if (r.report) await put('report', r.report)
    now.status = 'done'
  } catch (e: any) { console.error('[oldsite]', e?.stack ?? e); now.status = 'failed'; now.error = plain(e) } finally { clearInterval(beat); await save().catch(() => {}) }
}
route('get', '/admin/old-site', { tag: 'admin system', summary: 'Where bringing over the old website stands', access: 'settings.write', async handler() {
  const [s, look, report] = await Promise.all([get('state'), get('look'), get('report')]); return { configured: configured(), state: s && { ...s, status: s.status === 'running' && !alive(s) ? 'stopped' : s.status }, look, report }
} })
route('post', '/admin/old-site', { tag: 'admin system', summary: 'Look at the old website, or bring its content over. Reads WordPress only. Safe to repeat', access: 'settings.write', status: 202, body: z.object({ doing: z.enum(['look', 'import']) }), async handler({ req, user, body }) {
  if (!configured()) throw conflict('NOT_SET_UP', 'Set WP_ROOT on the server first.')
  if (busy || alive(await get('state'))) throw conflict('ALREADY_RUNNING', 'This is already running. Wait until it ends.')
  try { source() } catch (e: any) { throw new ApiError(409, 'NOT_FOUND_THERE', plain(e)) }
  busy = true; const at = new Date().toISOString(); await put('state', { doing: body.doing, status: 'running', startedAt: at, at }); await audit(req, `oldsite.${body.doing}`, 'OldSite', null); void run(body.doing, user!.id).finally(() => { busy = false }); return { started: true }
} })
