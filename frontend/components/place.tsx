'use client'
import { LocateFixed, MapPin } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { api } from '@/lib/client'
import { closest } from '@/lib/closest'
import type { Location } from '@/lib/types'
import { Dialog, Note, useMe } from './ui'
/* Whose neighbourhood comes first. Kept in a cookie, so that the page arrives in the right order. Nobody is asked for a position until they press the button. */
export function PlaceButton({ places, now, className, empty }: { places: Location[]; now?: string; className?: string; empty: string }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [bad, setBad] = useState(''), [q, setQ] = useState(''), { me, refresh } = useMe(), r = useRouter(), cur = places.find((p) => p.slug === now), towns = places.filter((p) => ['MANDAL', 'LOCALITY'].includes(p.type) && p.slug !== 'other' && p.name.toLowerCase().includes(q.trim().toLowerCase()))
  const pick = (slug: string) => { document.cookie = `hk_place=${slug}; path=/; max-age=${slug ? 31536000 : 0}; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`; const l = places.find((p) => p.slug === slug); if (me && l) api('PATCH', '/me', { locationId: l.id }).then(refresh).catch(() => {}); setOpen(false); r.refresh() }
  const here = () => { setBad(''); if (!navigator.geolocation) return setBad('This browser cannot tell where you are. Choose your place below.'); setBusy(true); navigator.geolocation.getCurrentPosition((p) => { setBusy(false); const s = closest(places, p.coords.latitude, p.coords.longitude); if (s) pick(s); else setBad('You are far from the places we cover. Choose one below.') }, (e) => { setBusy(false); setBad(e.code === 1 ? 'You did not allow your location. That is fine: choose your place below.' : 'Your location could not be found. Choose your place below.') }, { timeout: 12_000, maximumAge: 600_000 }) }
  return <><button type="button" onClick={() => { setBad(''); setQ(''); setOpen(true) }} className={className}><MapPin size={17} aria-hidden className="shrink-0" /><span>{cur ? <>Near {cur.name}</> : empty}</span></button>
    {open && <Dialog title="Your place" onClose={() => setOpen(false)}><p>Jobs, homes, shops and services near you are shown first. You still see everything.</p>{bad && <Note>{bad}</Note>}<button type="button" className="btn mt-4 w-full" disabled={busy} onClick={here}><LocateFixed size={19} aria-hidden />{busy ? 'Finding your place' : 'Use my location'}</button><p className="mt-1.5 text-[.9rem] text-soft">We only keep the name of the town, never where you are.</p>
      <input type="search" className="field mt-4" aria-label="Search your town" placeholder="Search your town" value={q} onChange={(e) => setQ(e.target.value)} /><ul className="mt-2 max-h-[38vh] overflow-y-auto">{cur && !q && <li><button type="button" className="w-full border-b border-line py-3 text-left font-semibold text-sea" onClick={() => pick('')}>All areas, no order by place</button></li>}{towns.map((p) => <li key={p.id}><button type="button" aria-current={p.slug === now || undefined} className="w-full border-b border-line py-3 text-left aria-[current]:font-bold aria-[current]:text-sea" onClick={() => pick(p.slug)}>{p.name}</button></li>)}{!towns.length && <li className="py-3 text-soft">Nothing found.</li>}</ul></Dialog>}</>
}
