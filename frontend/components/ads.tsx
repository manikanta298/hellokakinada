'use client'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { api } from '@/lib/client'
import { Dialog } from './ui'
type Ad = { id: string; title: string; targetUrl: string; imageUrl: string }
const count = (id: string, type: string) => { api('POST', `/ads/${id}/event`, { type }).catch(() => {}) }
const Pic = ({ ad }: { ad: Ad }) => <a href={ad.targetUrl} target="_blank" rel="sponsored noopener" onClick={() => count(ad.id, 'click')}><img src={ad.imageUrl} alt={ad.title} className="max-h-[60vh] w-full rounded-[20px] object-contain" /><span className="block py-1 text-[.9rem] text-soft">Advertisement: {ad.title}</span></a>
const useAd = (placement: string, on = true) => { const [ad, set] = useState<Ad>(); useEffect(() => { if (on) api<Ad[]>('GET', `/ads/active?placement=${placement}`).then((a) => { const x = a[Math.floor(Math.random() * a.length)]; if (x) { set(x); count(x.id, 'impression') } }).catch(() => {}) }, [placement, on]); return ad }
export function BannerAd() { const ad = useAd('HOME_BANNER'); return ad ? <aside className="wrap my-6"><Pic ad={ad} /></aside> : null }
/* Once per visit, only on the homepage, so an ad never covers a form or a phone number. */
export function PopupAd() { const p = usePathname(), [ok, setOk] = useState(false), [closed, close] = useState(false); useEffect(() => { try { if (p === '/' && !sessionStorage.getItem('hk_ad')) setOk(true) } catch {} }, [p]); const ad = useAd('POPUP', ok); if (!ad || closed || p !== '/') return null; const done = () => { try { sessionStorage.setItem('hk_ad', '1') } catch {} close(true) }; return <Dialog title={ad.title} onClose={done}><Pic ad={ad} /></Dialog> }
