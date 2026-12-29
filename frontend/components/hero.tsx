'use client'
import { MapPin, Pause, Play } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
export type Pic = { url: string; width: number; height: number } | null
export type Banners = { slider: boolean; seconds: number; items: { id: string; title: string; heading: string | null; subtitle: string | null; buttonText: string | null; targetUrl: string | null; desktop: Pic; tablet: Pic; mobile: Pic }[] }
/* The banners from the admin panel stand behind the search. Without one, the harbour photo does. */
export function Hero({ data, children }: { data: Banners | null; children: ReactNode }) {
  const items = data?.items ?? [], n = items.length, [at, setAt] = useState(0), [run, setRun] = useState(true), b = items[at]
  useEffect(() => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) setRun(false) }, [])
  useEffect(() => { if (!run || n < 2) return; const t = setInterval(() => { if (!document.hidden) setAt((x) => (x + 1) % n) }, (data?.seconds ?? 6) * 1000); return () => clearInterval(t) }, [run, n, data?.seconds])
  const act = b?.targetUrl ? b.buttonText ?? (b.heading ? 'See more' : null) : null, cls = 'btn mt-4 border-white! bg-black/30! hover:bg-black/45!', big = 'mb-4 mt-1 max-w-[15ch] text-white max-lg:max-w-none max-lg:text-[1.3rem]! max-lg:font-semibold! lg:mb-7 lg:mt-3 lg:text-[3.3rem]! lg:leading-[1.08]!'
  return <section className={`${n ? 'bg-sea-deep' : 'hero bg-sea'} relative isolate overflow-hidden rounded-b-[28px] text-white lg:-mt-[78px] lg:rounded-b-[40px]`}>
    {n > 0 && <div aria-hidden className="absolute inset-0 -z-10">{items.map((x, i) => { const d = x.desktop ?? x.tablet ?? x.mobile!, t = x.tablet ?? x.desktop ?? x.mobile!, m = x.mobile ?? x.tablet ?? x.desktop!; return <picture key={x.id} className={`absolute inset-0 transition-opacity duration-700 ${i === at ? 'opacity-100' : 'opacity-0'}`}><source media="(min-width: 1024px)" srcSet={d.url} /><source media="(min-width: 640px)" srcSet={t.url} /><img src={m.url} alt="" fetchPriority={i ? 'low' : 'high'} className="size-full object-cover object-[78%_100%] lg:object-[100%_100%]" /></picture> })}<div className="absolute inset-0 bg-linear-to-b from-[rgb(4_28_74/.6)] via-[rgb(4_28_74/.3)] to-transparent lg:bg-linear-to-r lg:from-[rgb(4_28_74/.7)] lg:to-70%" /></div>}
    <div className={`wrap pb-6 pt-1 lg:pb-[110px] lg:pt-[190px] ${n ? 'max-lg:min-h-[330px] max-lg:pt-4' : ''}`}><p className="flex items-center gap-1.5 text-[.95rem]"><MapPin size={16} aria-hidden />Kakinada, Andhra Pradesh</p>
      {b?.heading ? <><h1 className="sr-only">Jobs, homes, shops and services in Kakinada</h1><h2 className={big}>{b.heading}</h2>{b.subtitle && <p className="-mt-2 mb-4 max-w-[46ch] lg:-mt-4 lg:mb-7 lg:text-[1.1rem]">{b.subtitle}</p>}</> : <h1 className={big}>What do you need in Kakinada today?</h1>}
      <div className="max-w-[800px]">{children}</div>{act && b?.targetUrl && (b.targetUrl.startsWith('/') ? <Link className={cls} href={b.targetUrl}>{act}</Link> : <a className={cls} href={b.targetUrl} target="_blank" rel="noopener">{act}</a>)}
      {n > 1 && <div className="absolute bottom-4 right-4 flex items-center rounded-full bg-black/35 px-2 lg:bottom-6 lg:right-10">{items.map((x, i) => <button key={x.id} aria-label={`Banner ${i + 1}`} aria-current={i === at || undefined} onClick={() => setAt(i)} className="grid size-8 place-items-center"><span className={`h-2 rounded-full transition-[width] ${i === at ? 'w-5 bg-white' : 'w-2 bg-white/60'}`} /></button>)}<button aria-label={run ? 'Stop the banners from moving' : 'Let the banners move'} onClick={() => setRun(!run)} className="grid size-9 place-items-center">{run ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}</button></div>}</div>
  </section>
}
