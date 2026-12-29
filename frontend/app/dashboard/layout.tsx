'use client'
import { Bell, BellRing, Briefcase, CreditCard, Heart, House, Inbox, LayoutDashboard, List, Megaphone, MessagesSquare, Settings, Star, Store, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect } from 'react'
import { Guard } from '@/components/guard'
import { useLoad } from '@/components/ui'
const AREA: Record<string, string> = { business: 'My business', jobs: 'Hiring', property: 'My properties' }
const ICON: Record<string, typeof Bell> = { Overview: LayoutDashboard, 'My business': Store, Hiring: Briefcase, 'My properties': House, 'All listings': List, Enquiries: Inbox, Messages: MessagesSquare, Reviews: Star, Payments: CreditCard, Ads: Megaphone, Saved: Heart, Alerts: BellRing, Notifications: Bell, 'Recycle Bin': Trash2, Settings }
function Nav() { const p = usePathname(), d = useLoad<any>('/me/dashboard'); useEffect(() => { const f = () => d.reload(); addEventListener('hk:read', f); return () => removeEventListener('hk:read', f) }, []); const n = (x: number) => x > 0 && <span className="ml-2 rounded-full bg-turmeric text-ink px-2 text-[.85rem]">{x}</span>
  const L: [string, string, number?][] = [['/dashboard/', 'Overview'], ...(d.data?.areas ?? []).filter((a: any) => a.show).map((a: any) => [`/dashboard/${a.area}/`, AREA[a.area], a.waitingLeads] as [string, string, number]), ['/dashboard/listings/', 'All listings'], ['/dashboard/leads/', 'Enquiries'], ['/dashboard/messages/', 'Messages', d.data?.unreadMessages], ['/dashboard/reviews/', 'Reviews'], ['/dashboard/payments/', 'Payments'], ['/dashboard/ads/', 'Ads'], ['/dashboard/saved/', 'Saved'], ['/dashboard/alerts/', 'Alerts'], ['/dashboard/notifications/', 'Notifications'], ['/dashboard/bin/', 'Recycle Bin'], ['/dashboard/settings/', 'Settings']]
  return <nav aria-label="My account" className="-mx-4 flex gap-1 overflow-x-auto [scrollbar-width:none] px-4 lg:mx-0 lg:grid lg:content-start lg:px-0">{L.map(([h, t, c]) => { const I = ICON[t] ?? List; return <Link key={h} href={h} aria-current={p === h ? 'page' : undefined} className="inline-flex min-h-[44px] items-center gap-2.5 whitespace-nowrap rounded-full px-4 font-semibold hover:bg-salt aria-[current]:bg-sea aria-[current]:text-white"><I size={19} aria-hidden /><span>{t}{n(c ?? 0)}</span></Link> })}</nav> }
export default ({ children }: { children: React.ReactNode }) => <Guard><div className="wrap grid gap-8 py-8 lg:grid-cols-[230px_1fr]"><Nav /><div className="min-w-0">{children}</div></div></Guard>
