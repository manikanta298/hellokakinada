'use client'
import { Pause, Play } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
export type Pic = { url: string; width: number; height: number } | null
export type Banners = { slider: boolean; seconds: number; items: { id: string; title: string; heading: string | null; subtitle: string | null; buttonText: string | null; targetUrl: string | null; desktop: Pic; tablet: Pic; mobile: Pic }[] }
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/* The banners from the admin panel stand behind the search. Without one, the harbour photo does. */
export function Hero({ headline, data, hints, children }: { headline: string; data: Banners | null; hints: string[]; children: ReactNode }) {
  const items = data?.items ?? [], n = items.length, [at, setAt] = useState(0), [run, setRun] = useState(true), box = useRef<HTMLElement>(null), b = items[at]
  useEffect(() => { if (still()) setRun(false) }, [])
  useEffect(() => { if (!run || n < 2) return; const t = setInterval(() => { if (!document.hidden) setAt((x) => (x + 1) % n) }, (data?.seconds ?? 6) * 1000); return () => clearInterval(t) }, [run, n, data?.seconds])
  /* The search box writes examples into itself until someone uses it. */
  useEffect(() => {
    const el = box.current?.querySelector<HTMLInputElement>('input[name=q]'); if (!el || still() || !hints.length) return
    const old = el.placeholder; let w = 0, c = 0, back = false, t: ReturnType<typeof setTimeout>
    const step = () => { if (document.activeElement === el || el.value) { el.placeholder = old; t = setTimeout(step, 1500); return } const word = hints[w % hints.length]; c += back ? -1 : 1; el.placeholder = `Search ${word.slice(0, c)}`; if (!back && c >= word.length) { back = true; t = setTimeout(step, 1700) } else if (back && c <= 0) { back = false; w++; t = setTimeout(step, 250) } else t = setTimeout(step, back ? 28 : 70) }
    t = setTimeout(step, 1600); return () => { clearTimeout(t); el.placeholder = old }
  }, [hints])
  const act = b?.targetUrl && (b.buttonText || b.heading) ? b.buttonText ?? 'See more' : null, cls = 'btn mt-4 rounded-full! border-white! bg-white/15! backdrop-blur-sm hover:bg-white/25!'
  return <section ref={box} className="hero2 relative isolate overflow-hidden bg-sea-deep text-white lg:-mt-[78px]">
    <div aria-hidden className="absolute inset-0 -z-10">{n ? items.map((x, i) => { const d = x.desktop ?? x.tablet ?? x.mobile!, t = x.tablet ?? x.desktop ?? x.mobile!, m = x.mobile ?? x.tablet ?? x.desktop!; return <picture key={x.id} className={`absolute inset-0 transition-opacity duration-1000 ${i === at ? 'opacity-100' : 'opacity-0'}`}><source media="(min-width: 1024px)" srcSet={d.url} /><source media="(min-width: 640px)" srcSet={t.url} /><img src={m.url} alt="" fetchPriority={i ? 'low' : 'high'} className="drift size-full object-cover object-[78%_100%] lg:object-[100%_100%]" /></picture> }) : <img src="/art/port.webp" alt="" className="drift size-full object-cover" />}<div className="veil absolute inset-0" /></div>
    <div className="wrap flex min-h-[430px] flex-col justify-start pb-28 pt-7 sm:min-h-[460px] lg:min-h-[max(560px,38.6vw)] lg:justify-center lg:pb-24 lg:pt-32">{b?.heading ? <><p className="rise max-w-[18ch] text-[1.9rem] font-bold leading-[1.08] tracking-[-.02em] lg:text-[3.5rem]">{b.heading}</p>{b.subtitle && <p className="rise mt-2 max-w-[46ch] lg:text-[1.15rem]">{b.subtitle}</p>}<h1 className="sr-only">Jobs, homes, shops and services in Kakinada</h1></> : <h1 className="rise max-w-[18ch] text-[1.9rem]! font-bold! leading-[1.08]! lg:text-[3.6rem]!">{headline}</h1>}
      <div className="rise mt-5 max-w-[820px] [animation-delay:.12s] lg:mt-7">{children}</div>{act && b?.targetUrl && <p className="rise [animation-delay:.24s]">{b.targetUrl.startsWith('/') ? <Link className={cls} href={b.targetUrl}>{act}</Link> : <a className={cls} href={b.targetUrl} target="_blank" rel="noopener">{act}</a>}</p>}
      {n > 1 && <div className="absolute bottom-20 right-4 flex items-center gap-1 rounded-full bg-black/35 px-2 lg:right-10">{items.map((x, i) => <button key={x.id} aria-label={`Banner ${i + 1}`} aria-current={i === at || undefined} onClick={() => setAt(i)} className="grid size-8 place-items-center"><span className={`h-2 rounded-full transition-[width] ${i === at ? 'w-5 bg-white' : 'w-2 bg-white/60'}`} /></button>)}<button aria-label={run ? 'Stop the banners from moving' : 'Let the banners move'} onClick={() => setRun(!run)} className="grid size-9 place-items-center">{run ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}</button></div>}</div>
  </section>
}
/* A card that leans towards the mouse. Fingers and people who want no motion get a plain card. */
export function Tilt({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  const move = (e: PointerEvent<HTMLAnchorElement>) => { if (e.pointerType !== 'mouse' || still()) return; const t = e.currentTarget, r = t.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height; t.style.setProperty('--ry', `${(x - 0.5) * 14}deg`); t.style.setProperty('--rx', `${(0.5 - y) * 14}deg`); t.style.setProperty('--gx', `${x * 100}%`); t.style.setProperty('--gy', `${y * 100}%`) }
  return <Link href={href} className={`tilt ${className ?? ''}`} onPointerMove={move} onPointerLeave={(e) => { e.currentTarget.style.setProperty('--ry', '0deg'); e.currentTarget.style.setProperty('--rx', '0deg') }}>{children}</Link>
}
/* Counts up once, when it comes into view. The real number is in the page from the start. */
export function Count({ to }: { to: number }) {
  const ref = useRef<HTMLSpanElement>(null), [v, set] = useState(to)
  useEffect(() => { const el = ref.current; if (!el || still() || to < 3) return; let f = 0; const o = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; o.disconnect(); const s = performance.now(), go = (t: number) => { const k = Math.min(1, (t - s) / 900); set(Math.round(to * (1 - (1 - k) ** 3))); if (k < 1) f = requestAnimationFrame(go) }; f = requestAnimationFrame(go) }, { threshold: 0.6 }); o.observe(el); return () => { o.disconnect(); cancelAnimationFrame(f) } }, [to])
  return <span ref={ref} className="tabular-nums">{v}</span>
}
