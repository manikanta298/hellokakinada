'use client'
import { Heart as Icon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'
import type { Listing } from '@/lib/types'
import { useMe } from './ui'
/* Saved listings are asked for once per visit and shared by every card on the page. */
let saved: Promise<Set<string>> | null = null, owner = ''
const load = (id: string) => { if (!saved || owner !== id) { owner = id; saved = api<Listing[]>('GET', '/me/favourites').then((f) => new Set(f.map((x) => x.id))).catch(() => new Set<string>()) } return saved }
export function Heart({ id, slug, title, className = '' }: { id: string; slug: string; title: string; className?: string }) {
  const { me } = useMe(), router = useRouter(), [on, set] = useState(false), [busy, setBusy] = useState(false)
  useEffect(() => { let live = true; if (me) load(me.id).then((s) => live && set(s.has(id))); return () => { live = false } }, [me, id])
  return <button type="button" aria-label={`Save ${title}`} aria-pressed={on} disabled={busy} className={`relative z-[1] grid size-10 shrink-0 place-items-center rounded-full ${className}`} onClick={async () => { if (!me) return router.push(`/login/?next=/listing/${slug}/`); setBusy(true); try { await api(on ? 'DELETE' : 'PUT', `/me/favourites/${id}`); const s = await load(me.id); if (on) s.delete(id); else s.add(id); set(!on) } catch {} setBusy(false) }}><Icon size={20} aria-hidden className={on ? 'fill-brick text-brick' : 'text-soft'} /></button>
}
