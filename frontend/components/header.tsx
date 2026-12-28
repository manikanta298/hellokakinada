'use client'
import { Bell, Briefcase, Building2, Camera, CircleUserRound, House, KeyRound, LayoutGrid, Megaphone, Menu, Newspaper, Plus, X, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { useMe } from './ui'
const L: [string, string, LucideIcon][] = [['/jobs-in-kakinada/', 'Jobs', Briefcase], ['/listing-category/rent/', 'Rent', KeyRound], ['/listing-category/real-estate/', 'Property', Building2], ['/search/', 'All listings', LayoutGrid], ['/diaries/', 'Diaries', Camera], ['/plans/', 'Advertise', Megaphone], ['/blogs/', 'Local news', Newspaper]]
export const Logo = ({ light }: { light?: boolean }) => <span className="flex items-center gap-2.5"><img src="/art/mark.svg" alt="" width={40} height={40} className="size-10 rounded-full bg-white p-[2px]" /><span className={`whitespace-nowrap text-[1.2rem] font-bold leading-none tracking-[-.02em] ${light ? 'text-white' : 'text-white lg:text-ink'}`}>Hello<span className={light ? 'text-[#a9d6f7]' : 'text-[#b5dcf9] lg:text-sea'}>Kakinada</span></span></span>
/* Phones: a blue bar that runs into the search on the homepage. Wide screens: a floating bar over the photo. */
export function Header() {
  const { me } = useMe(), [open, set] = useState(false), p = usePathname(); useEffect(() => set(false), [p])
  const item = 'inline-flex min-h-[44px] items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[.92rem] lg:px-2 lg:text-[.84rem] xl:px-2.5 xl:text-[.88rem] font-medium transition-colors hover:bg-white/15 aria-[current]:bg-white/20 lg:hover:bg-salt lg:aria-[current]:bg-sea lg:aria-[current]:text-white', ic = 'lg:max-[1439px]:hidden'
  return <header className="sticky top-0 z-30 lg:top-3 lg:mt-3"><div className="wrap flex min-h-[64px] min-[1440px]:w-[min(1340px,calc(100%-2rem))]! min-[1440px]:max-w-none! flex-wrap items-center gap-x-2 max-lg:w-full! max-lg:bg-sea max-lg:px-4 max-lg:py-2 max-lg:text-white lg:rounded-[32px] lg:border lg:border-white lg:bg-white/95 lg:py-2 lg:pl-3 lg:pr-2 lg:shadow-[0_14px_36px_-10px_rgb(6_44_74/.28)]">
    <Link href="/" className="rounded-full"><Logo /></Link>
    <Link href="/dashboard/notifications/" aria-label={me?.unread ? `Notifications, ${me.unread} unread` : 'Notifications'} className="relative ml-auto grid size-11 place-items-center rounded-full bg-white/15 lg:hidden"><Bell size={21} aria-hidden />{!!me?.unread && <span aria-hidden className="absolute right-2.5 top-2.5 size-2.5 rounded-full bg-turmeric" />}</Link>
    <button className="grid size-11 place-items-center rounded-full bg-white/15 lg:hidden" aria-label={open ? 'Close menu' : 'Menu'} aria-expanded={open} aria-controls="nav" onClick={() => set(!open)}>{open ? <X aria-hidden /> : <Menu aria-hidden />}</button>
    <nav id="nav" aria-label="Main" className={`${open ? 'grid' : 'hidden'} w-full gap-0.5 py-2 lg:ml-auto lg:flex lg:w-auto lg:items-center lg:p-0`}>
      {L.map(([h, t, I]) => <Link key={h} href={h} aria-current={p === h ? 'page' : undefined} className={`${item} ${h === '/blogs/' ? 'lg:max-[1099px]:hidden' : ''}`}><I size={18} aria-hidden className={`${ic} ${p === h ? '' : 'lg:text-sea'}`} />{t}</Link>)}
      {me ? <Link href="/dashboard/" className={item}><CircleUserRound size={18} aria-hidden className={`${ic} lg:text-sea`} />My account{me.unread > 0 && <span className="rounded-full bg-turmeric px-2 text-[.8rem] text-ink" aria-label={`${me.unread} unread`}>{me.unread}</span>}</Link> : me === null && <Link href="/login/" className={item}><CircleUserRound size={18} aria-hidden className={`${ic} lg:text-sea`} />Sign in</Link>}
      <Link href="/submit-listing/" className="btn rounded-full! border-turmeric! bg-turmeric! px-4! text-ink! hover:brightness-95 lg:ml-1 lg:px-3.5! lg:text-[.9rem]"><Plus size={18} aria-hidden />Add a listing</Link></nav></div></header>
}
/* On phones the main places stay under the thumb. A listing page shows its own call and enquiry bar there instead. */
export function BottomNav() {
  const { me } = useMe(), p = usePathname(); if (p.startsWith('/listing/')) return null
  const T: [string, string, LucideIcon, boolean][] = [['/', 'Home', House, p === '/'], ['/categories/', 'Categories', LayoutGrid, /^\/(categories|listing-category|jobs)/.test(p)], ['/submit-listing/', 'Post', Plus, p.startsWith('/submit')], ['/diaries/', 'Diaries', Camera, p.startsWith('/diaries')], [me ? '/dashboard/' : '/login/', me ? 'Profile' : 'Sign in', CircleUserRound, /^\/(dashboard|login|register)/.test(p)]]
  return <nav aria-label="Quick links" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-white px-1 pb-[env(safe-area-inset-bottom)] lg:hidden">{T.map(([h, t, I, on]) => <Link key={t} href={h} aria-current={on ? 'page' : undefined} className="grid min-h-[64px] place-items-center content-center gap-1 text-[.72rem] font-medium leading-none text-soft aria-[current]:font-semibold aria-[current]:text-sea">{t === 'Post' ? <span className="-mt-8 grid size-[54px] place-items-center rounded-full border-4 border-white bg-sea text-white shadow-[0_6px_16px_rgb(18_115_184/.4)]"><I size={26} aria-hidden /></span> : <I size={22} aria-hidden strokeWidth={on ? 2.3 : 1.9} />}<span>{t}</span></Link>)}</nav>
}
