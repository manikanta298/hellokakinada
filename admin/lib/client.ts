'use client'
export const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
export class ApiFail extends Error { constructor(public status: number, public code: string, message: string, public details?: any) { super(message) } get fields(): Record<string, string> { return this.details?.fields ?? {} } }
export async function api<T = any>(method: string, path: string, body?: any): Promise<T> {
  let r: Response; const form = body instanceof FormData
  try { r = await fetch(`${API}/v1${path}`, { method, credentials: 'include', headers: { 'x-client': 'web', ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) }) } catch { throw new ApiFail(0, 'OFFLINE', 'You seem to be offline. Check your connection and try again.') }
  if (r.status === 204) return undefined as T
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new ApiFail(r.status, j.error?.code ?? 'ERROR', j.error?.message ?? 'Something went wrong. Please try again.', j.error?.details); return j
}
/* Sends one file. The hosting puts the server to sleep and restarts it at each update, so a broken connection is tried again three times, over half a minute, before anyone is bothered. */
export async function upload(path: string, file: File, onProgress: (pct: number) => void): Promise<any> {
  for (let n = 1; ; n++) try { return await sendFile(path, file, onProgress) } catch (e: any) {
    if (e.code === 'UNAUTHENTICATED') throw new ApiFail(401, e.code, 'You have been signed out. Sign in again in another tab, then press Try again here.')
    if (e.code !== 'OFFLINE' || n === 4) throw e
    onProgress(0); await new Promise((r) => setTimeout(r, [2000, 8000, 20_000][n - 1])); await api('GET', '/admin/auth/me').catch((x: any) => { if (x.status === 401) throw new ApiFail(401, 'UNAUTHENTICATED', 'You have been signed out. Sign in again in another tab, then press Try again here.') })
  }
}
/* fetch cannot report how far a file is, so this uses the older way. */
function sendFile(path: string, file: File, onProgress: (pct: number) => void): Promise<any> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(), f = new FormData(); f.append('file', file); x.open('POST', `${API}/v1${path}`); x.withCredentials = true; x.setRequestHeader('x-client', 'web'); x.responseType = 'json'
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100))
    x.onload = () => { const e = x.response?.error; x.status < 300 ? ok(x.response) : no(new ApiFail(x.status, e?.code ?? 'ERROR', e?.message ?? (x.status === 413 ? 'The server does not accept a file this large.' : 'The upload failed. Please try again.'), e?.details)) }
    x.onerror = () => no(new ApiFail(0, 'OFFLINE', 'The upload was cut off. Check your connection and try again.')); x.send(f)
  })
}
export function visitorKey() { try { let k = localStorage.getItem('hk_visitor'); if (!k) { k = crypto.randomUUID(); localStorage.setItem('hk_visitor', k) } return k } catch { return 'session-' + Math.random().toString(36).slice(2, 12) } }
export const store = { get(k: string) { try { return localStorage.getItem(k) } catch { return null } }, set(k: string, v: string) { try { localStorage.setItem(k, v) } catch {} } }
