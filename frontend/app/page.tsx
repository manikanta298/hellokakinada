import { ChevronRight } from 'lucide-react'
import Link from 'next/link'
import { BannerAd } from '@/components/ads'
import { CatIcon, catHref } from '@/components/icons'
import { ListingCard } from '@/components/listing-row'
import { SearchForm } from '@/components/search-form'
import { get, meta } from '@/lib/server'
import type { Listing, Paged } from '@/lib/types'
export const metadata = { alternates: { canonical: '/' } }
/* A count is shown only when there is something to count. */
const n = (x: number, t: string) => (x ? `${x.toLocaleString('en-IN')} ${t}` : 'Open for listings')
const Shelf = ({ title, href, more, items }: { title: string; href: string; more: string; items: Listing[] }) => <section className="wrap mt-12"><div className="flex items-end justify-between gap-4"><h2>{title}</h2>{items.length > 0 && <Link href={href} className="inline-flex shrink-0 items-center font-semibold text-sea hover:underline">{more}<ChevronRight size={19} aria-hidden className="-mt-1" /></Link>}</div>
  {items.length ? <div className="shelf mt-4">{items.slice(0, 4).map((l) => <ListingCard key={l.id} l={l} />)}</div> : <p className="mt-3 text-soft">Nothing here yet. <Link className="link" href="/submit-listing/">Add the first one</Link>.</p>}</section>
export default async function Home() {
  const f = (q: string) => get<Paged<Listing>>(`/listings?${q}`), [m, jobs, rent, sale, rest] = await Promise.all([meta(), f('module=JOB&limit=6'), f('module=PROPERTY_RENT&limit=6'), f('module=PROPERTY_SALE&limit=6'), f('limit=8&module=BUSINESS')]), home = m.categories.filter((c) => c.showOnHome)
  const doors: [string, string, string, string][] = [['Jobs', '/jobs-in-kakinada/', 'jobs', n(jobs!.total, 'open now')], ['Rent', '/listing-category/rent/', 'rent', n(rent!.total, 'to let')], ['Property', '/listing-category/real-estate/', 'property', n(sale!.total, 'for sale')], ['Shops', '/categories/', 'shops', n(rest!.total, 'businesses')]]
  return <>
    <section className="hero relative isolate overflow-hidden bg-[#074b74] text-white"><img src="/art/boat.webp" alt="" width={600} height={340} className="boat" /><div className="wrap pb-[210px] pt-10 sm:pb-[320px] sm:pt-16"><h1 className="max-w-[15ch] text-[clamp(2.1rem,6.4vw,3.9rem)]! leading-[1.05]! text-white">What do you need in Kakinada today?</h1><p className="mb-6 mt-3 max-w-[44ch] text-[1.1rem]">Jobs, homes, shops and services from Kakinada, Samalkota, Pithapuram and across the district.</p><div className="max-w-[770px]"><SearchForm meta={m} big /></div></div></section>
    <div className="wrap relative -mt-[74px] grid grid-cols-2 gap-3 sm:-mt-24 sm:gap-5 lg:grid-cols-4">{doors.map(([t, h, pic, n]) => <Link key={t} href={h} className="card group overflow-hidden shadow-[0_10px_26px_rgb(6_44_74/.14)]"><img src={`/art/${pic}.webp`} alt="" width={480} height={360} className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]" /><span className="flex items-center justify-between px-4 pb-2.5 pt-3.5"><span><span className="block text-[1.2rem] font-bold leading-tight">{t}</span><span className="text-[.95rem] text-soft">{n}</span></span><ChevronRight aria-hidden className="text-sea" /></span></Link>)}</div>
    <BannerAd />
    <section className="wrap mt-12"><div className="flex items-end justify-between gap-4"><h2>Browse by category</h2><Link href="/categories/" className="inline-flex shrink-0 items-center font-semibold text-sea hover:underline">All categories<ChevronRight size={19} aria-hidden className="-mt-1" /></Link></div>
      <ul className="mt-5 grid grid-cols-4 gap-x-2 gap-y-5 sm:grid-cols-6 lg:grid-cols-8">{home.map((c) => <li key={c.id}><Link href={catHref(c.slug)} className="group grid justify-items-center gap-1 text-center"><CatIcon slug={c.slug} className="size-[80px] transition-transform group-hover:-rotate-3" /><span className="text-[.93rem] font-semibold leading-tight group-hover:text-sea">{c.name}</span></Link></li>)}</ul></section>
    <Shelf title="Latest jobs" href="/jobs-in-kakinada/" more={`See all ${jobs!.total}`} items={jobs!.items} />
    <Shelf title="Homes for rent" href="/listing-category/rent/" more={`See all ${rent!.total}`} items={rent!.items} />
    <Shelf title="Property for sale" href="/listing-category/real-estate/" more={`See all ${sale!.total}`} items={sale!.items} />
    <Shelf title="Shops and businesses" href="/search/?module=BUSINESS" more={`See all ${rest!.total}`} items={rest!.items} />
    <section className="wrap mt-14"><div className="grid items-center gap-6 overflow-hidden rounded-[26px] bg-turmeric sm:grid-cols-[1fr_300px]"><div className="p-7 sm:p-10"><h2 className="text-[clamp(1.6rem,3.4vw,2.2rem)]!">Have a shop, a house or a vacancy?</h2><p className="mb-5 mt-2 max-w-[44ch] text-[1.08rem]">Put it in front of people looking in Kakinada. Listing is free, and our staff check every one.</p><Link href="/submit-listing/" className="btn border-ink! bg-ink! hover:bg-sea-deep!">Add a listing free</Link></div><img src="/art/mark.svg" alt="" className="hidden h-[230px] justify-self-center sm:block" /></div></section></>
}
