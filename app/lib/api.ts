import * as SecureStore from 'expo-secure-store'
import { Platform } from 'react-native'
export const API = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000', WEB = process.env.EXPO_PUBLIC_WEB_URL ?? 'http://localhost:3000', SOURCE = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web'
/* Phones keep secrets in the system keychain. The browser branch exists only for development previews. */
export const secret = { get: async (k: string) => (Platform.OS === 'web' ? localStorage.getItem(k) : SecureStore.getItemAsync(k)), set: async (k: string, v: string | null) => { if (Platform.OS === 'web') v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); else if (v == null) await SecureStore.deleteItemAsync(k); else await SecureStore.setItemAsync(k, v) } }
let token: string | null = null; export const setToken = async (t: string | null) => { token = t; await secret.set('hk_token', t) }; export const loadToken = async () => (token = await secret.get('hk_token'))
export const signedIn = () => !!token
export const authHeader = (): Record<string, string> => (token ? { authorization: `Bearer ${token}` } : {})
let onExpired = () => {}; export const whenExpired = (f: () => void) => { onExpired = f }
export class ApiFail extends Error { constructor(public status: number, public code: string, message: string, public details?: any) { super(message) } get fields(): Record<string, string> { return this.details?.fields ?? {} } }
export async function api<T = any>(method: string, path: string, body?: any, wait?: number): Promise<T> {
  const form = body instanceof FormData, sent = token, c = new AbortController(), timer = setTimeout(() => c.abort(), wait ?? (form ? 60_000 : 20_000)); let r: Response
  try { r = await fetch(`${API}/v1${path}`, { method, signal: c.signal, headers: { 'x-client': 'mobile', ...(token && { authorization: `Bearer ${token}` }), ...(body && !form && { 'content-type': 'application/json' }) }, body: form ? body : body && JSON.stringify(body) }) } catch { throw new ApiFail(0, 'OFFLINE', form ? 'The file could not be sent. Check your internet and try again.' : 'No connection. Check your internet and try again.') } finally { clearTimeout(timer) }
  if (r.status === 401 && sent && sent === token) { await setToken(null); onExpired() }
  if (r.status === 204) return undefined as T; const j = await r.json().catch(() => ({})); if (!r.ok) throw new ApiFail(r.status, j.error?.code ?? 'ERROR', j.error?.message ?? 'Something went wrong. Please try again.', j.error?.details); return j
}
/* Saves a private file, such as a resume, only for as long as it is being opened. */
export async function openPrivate(path: string, name: string) {
  if (Platform.OS === 'web') { const r = await fetch(`${API}/v1${path}`, { headers: { authorization: `Bearer ${token}` } }); if (!r.ok) throw new ApiFail(r.status, 'ERROR', 'The file could not be opened.'); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click(); return }
  const { File, Paths } = await import('expo-file-system'), { shareAsync } = await import('expo-sharing'), to = new File(Paths.cache, name.replace(/[^\p{L}\p{N}\p{M}._ -]/gu, '_'))
  try { const f = await File.downloadFileAsync(`${API}/v1${path}`, to, { headers: { authorization: `Bearer ${token}`, 'x-client': 'mobile' }, idempotent: true }); await shareAsync(f.uri, { dialogTitle: name }) } catch { throw new ApiFail(0, 'ERROR', 'The file could not be opened. Check your internet and try again.') }
}
let vk: string | null = null; export async function visitorKey() { if (vk) return vk; vk = await secret.get('hk_visitor'); if (!vk) { vk = 'app-' + Array.from({ length: 24 }, () => Math.floor(Math.random() * 36).toString(36)).join(''); await secret.set('hk_visitor', vk) } return vk }
