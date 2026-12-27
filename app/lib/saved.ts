import { useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { api } from './api'
import { useApp } from './state'
/* Saved listings are asked for once and shared, so a heart changed on one screen changes on every other. */
let owner = '', set = new Set<string>(), ask: Promise<void> | null = null; const seen = new Set<() => void>(), tell = () => seen.forEach((f) => f())
export function useSaved(id: string) {
  const { me } = useApp(), r = useRouter(), [, bump] = useState(0), [busy, setBusy] = useState(false)
  useEffect(() => { const f = () => bump((n) => n + 1); seen.add(f); return () => { seen.delete(f) } }, [])
  useEffect(() => { if (!me) { if (owner) { owner = ''; set = new Set(); ask = null; tell() } return } if (owner !== me.id || !ask) { owner = me.id; ask = api('GET', '/me/favourites').then((x: any[]) => { set = new Set(x.map((y) => y.id)); tell() }).catch(() => { ask = null }) } }, [me])
  const on = !!me && set.has(id)
  return { on, toggle: async () => { if (!me) return r.push('/login'); if (busy) return; setBusy(true); try { await api(on ? 'DELETE' : 'PUT', `/me/favourites/${id}`); if (on) set.delete(id); else set.add(id); tell() } catch {} setBusy(false) } }
}
