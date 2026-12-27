'use client'
import { Briefcase, CircleUserRound, House, KeyRound, Menu, Plus, X } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useMe } from './ui'
const L = [['/jobs-in-kakinada/', 'Jobs'], ['/listing-category/rent/', 'Rent'], ['/listing-category/real-estate/', 'Property'], ['/search/', 'All listings'], ['/plans/', 'Advertise'], ['/blogs/', 'Local news']]
export const Logo = ({ light }: { light?: boolean }) => <span className="flex items-center gap-2.5"><img src="/art/mark.svg" alt="" width={46} height={46} className={`-my-1 size-[46px] ${light ? 'rounded-full bg-white p-0.5' : ''}`} /><span className={`text-[1.35rem] font-extrabold leading-none tracking-[-.01em] [font-stretch:88%] ${light ? 'text-white' : 'text-sea-deep'}`}>Hello Kakinada</span></span>
export function Header() {
  const { me } = useMe(), [open, set] = useState(false), p = usePathname(); useEffect(() => set(false), [p])
  return <header className="sticky top-0 z-30 border-b border-line bg-white"><div className="wrap flex min-h-[66px] flex-wrap items-center gap-x-5 py-2">
    <Link href="/" className="rounded-xl"><Logo /></Link>
    <button className="ml-auto grid size-12 place-items-center rounded-full bg-salt text-sea-deep lg:hidden" aria-label={open ? 'Close menu' : 'Menu'} aria-expanded={open} aria-controls="nav" onClick={() => set(!open)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
    <nav id="nav" aria-label="Main" className={`${open ? 'grid' : 'hidden'} w-full gap-1 py-2 lg:ml-auto lg:flex lg:w-auto lg:items-center lg:py-0`}>
      {L.map(([h, t]) => <Link key={h} href={h} aria-current={p === h ? 'page' : undefined} className="rounded-full px-3.5 pb-1.5 pt-2.5 font-semibold hover:bg-salt aria-[current]:bg-salt aria-[current]:text-sea-deep">{t}</Link>)}
      {me ? <Link href="/dashboard/" className="rounded-full px-3.5 pb-1.5 pt-2.5 font-semibold hover:bg-salt">My account{me.unread > 0 && <span className="ml-1 rounded-full bg-turmeric px-2 text-[.85rem]" aria-label={`${me.unread} unread`}>{me.unread}</span>}</Link> : me === null && <Link href="/login/" className="rounded-full px-3.5 pb-1.5 pt-2.5 font-semibold hover:bg-salt">Sign in</Link>}
      <Link href="/submit-listing/" className="btn btn-sm lg:ml-1"><Plus size={18} aria-hidden className="-mt-1" />Add a listing</Link></nav></div></header>
}
/* On phones the main places stay under the thumb. A listing page shows its own call and WhatsApp bar there instead. */
export function BottomNav() {
  const { me } = useMe(), p = usePathname(); if (p.startsWith('/listing/')) return null
  const T: [string, string, typeof House, boolean][] = [['/', 'Home', House, p === '/'], ['/jobs-in-kakinada/', 'Jobs', Briefcase, p.startsWith('/jobs')], ['/submit-listing/', 'Add', Plus, p.startsWith('/submit')], ['/listing-category/rent/', 'Rent', KeyRound, p.startsWith('/listing-category/rent')], [me ? '/dashboard/' : '/login/', me ? 'Account' : 'Sign in', CircleUserRound, /^\/(dashboard|login|register)/.test(p)]]
  return <nav aria-label="Quick links" className="fixed inset-x-3 bottom-3 z-30 mx-auto grid max-w-[460px] grid-cols-5 rounded-[26px] bg-ink p-1.5 text-white shadow-[0_10px_30px_rgb(6_32_54/.35)] lg:hidden">{T.map(([h, t, I, on]) => <Link key={t} href={h} aria-current={on ? 'page' : undefined} className="grid min-h-[54px] place-items-center content-center gap-0.5 rounded-[20px] text-[.82rem] font-semibold leading-none text-[#c9dbe8] aria-[current]:bg-white aria-[current]:text-sea-deep"><I size={22} aria-hidden strokeWidth={2} className={t === 'Add' && !on ? 'text-turmeric' : ''} /><span className="pt-1">{t}</span></Link>)}</nav>
}
