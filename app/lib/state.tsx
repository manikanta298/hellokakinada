import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Notifications from 'expo-notifications'
import { AppState as Phone, Platform } from 'react-native'
import { api, ApiFail, loadToken, setToken, whenExpired } from './api'
import { dropPush, guestPush, keepPush } from './push'
type S = { me: any; ready: boolean; meta: any; metaError?: string; loadMeta: () => void; refresh: () => Promise<void>; signedIn: (r: any) => Promise<void>; signOut: () => Promise<void> }
const Ctx = createContext<S>(null as any); export const useApp = () => useContext(Ctx)
export function AppState({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<any>(null), [ready, setReady] = useState(false), [meta, setMeta] = useState<any>(), [metaError, setErr] = useState<string>()
  const refresh = useCallback(async () => { try { setMe(await api('GET', '/me')) } catch (e) { if ((e as ApiFail).status === 401) setMe(null) } }, []), loadMeta = useCallback(() => { setErr(undefined); api('GET', '/meta').then((m) => { setMeta(m); AsyncStorage.setItem('c:/meta', JSON.stringify(m)).catch(() => {}) }).catch(async (e) => { const m = await AsyncStorage.getItem('c:/meta').catch(() => null); if (m) setMeta(JSON.parse(m)); else setErr(e.message) }) }, [])
  useEffect(() => { whenExpired(() => setMe(null)); loadMeta(); (async () => { if (await loadToken()) await refresh(); setReady(true) })() }, [refresh, loadMeta])
  useEffect(() => { if (me?.id) keepPush(); else if (ready) guestPush() }, [me?.id, ready])
  /* The dot on the bell looks for news twice a minute, and follows an alert that arrives while the app is open, and the app coming back to the front. */
  useEffect(() => { if (!me?.id || Platform.OS === 'web') return; const a = Notifications.addNotificationReceivedListener(() => { refresh() }), b = Phone.addEventListener('change', (x) => { if (x === 'active') refresh() }), t = setInterval(() => { if (Phone.currentState === 'active') refresh() }, 30_000); return () => { a.remove(); b.remove(); clearInterval(t) } }, [me?.id, refresh])
  return <Ctx.Provider value={{ me, ready, meta, metaError, loadMeta, refresh, signedIn: async (r) => { await setToken(r.token); setMe(r.user) }, signOut: async () => { await dropPush(); await api('POST', '/auth/logout').catch(() => {}); await setToken(null); setMe(null) } }}>{children}</Ctx.Provider>
}
/* Public listings are kept on the phone, so the last ones seen can still be read without a connection. Nothing private is kept this way. */
const PUBLIC = /^\/(listings|meta|content|diaries)/
export function useLoad<T = any>(path: string | null) {
  const [data, set] = useState<T>(), [error, err] = useState<string>(), [loading, load] = useState(false), [old, setOld] = useState(false)
  const run = useCallback(async () => { if (!path) return; load(true); try { const d = await api<T>('GET', path); set(d); err(undefined); setOld(false); if (PUBLIC.test(path)) AsyncStorage.setItem('c:' + path, JSON.stringify(d)).catch(() => {}) } catch (e: any) { const kept = e.code === 'OFFLINE' && PUBLIC.test(path) ? await AsyncStorage.getItem('c:' + path).catch(() => null) : null; if (kept) { set(JSON.parse(kept)); setOld(true); err(undefined) } else err(e.message) } finally { load(false) } }, [path])
  useEffect(() => { run() }, [run]); return { data, error, loading, old, reload: run }
}
export function useAction() { const [busy, setBusy] = useState(false), [error, setError] = useState<ApiFail>(); return { busy, error, fields: error?.fields ?? {}, clear: () => setError(undefined), run: async <T,>(f: () => Promise<T>) => { setBusy(true); setError(undefined); try { return await f() } catch (e) { setError(e instanceof ApiFail ? e : new ApiFail(0, 'ERROR', 'Something went wrong. Please try again.')) } finally { setBusy(false) } } } }
