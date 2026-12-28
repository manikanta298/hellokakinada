import { ChevronRight, MapPin } from 'lucide-react'
import Link from 'next/link'
import { BannerAd } from '@/components/ads'
import { HomeBanner, type Banners } from '@/components/home-banner'
import { CatIcon, catHref } from '@/components/icons'
import { ListingCard, ListingRow } from '@/components/listing-row'
import { DiaryTile } from '@/components/diary'
import { SearchForm } from '@/components/search-form'
import { get, meta } from '@/lib/server'
import type { Diary, Listing, Paged } from '@/lib/types'
export const metadata = { alternates: { canonical: '/' } }
const Shelf = ({ title, href, items, rows }: { title: string; href: string; items: Listing[]; rows?: boolean }) => <section className="wrap mt-10 lg:mt-14"><div className="flex items-center justify-between gap-4"><h2>{title}</h2>{items.length > 0 && <Link href={href} aria-label={`View all: ${title}`} className="shrink-0 font-medium text-sea hover:underline">View all</Link>}</div>
  {!items.length ? <p className="mt-3 text-soft">Nothing here yet. <Link className="link" href="/submit-listing/">Add the first one</Link>.</p> : rows ? <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">{items.slice(0, 4).map((l) => <ListingRow key={l.id} l={l} />)}</div> : <div className="shelf mt-4">{items.slice(0, 4).map((l) => <ListingCard key={l.id} l={l} />)}</div>}</section>
export default async function Home() {
  const f = (q: string) => get<Paged<Listing>>(`/listings?${q}`), [m, banners, events, diaries, jobs, rent, sale, shops, work] = await Promise.all([meta(), get<Banners>('/banners').catch(() => null), f('module=EVENT&limit=4'), get<Paged<Diary>>('/diaries?limit=6').catch(() => null), f('module=JOB&limit=6'), f('module=PROPERTY_RENT&limit=6'), f('module=PROPERTY_SALE&limit=6'), f('limit=8&module=BUSINESS'), f('limit=6&module=SERVICE')]), home = m.categories.filter((c) => c.showOnHome)
  return <>
    <section className="hero relative isolate overflow-hidden rounded-b-[28px] bg-sea text-white lg:-mt-[78px] lg:rounded-b-[40px]"><div className="wrap pb-6 pt-1 lg:pb-[110px] lg:pt-[190px]"><p className="flex items-center gap-1.5 text-[.95rem]"><MapPin size={16} aria-hidden />Kakinada, Andhra Pradesh</p><h1 className="mb-4 mt-1 max-w-[15ch] text-white max-lg:max-w-none max-lg:text-[1.3rem]! max-lg:font-semibold! lg:mb-7 lg:mt-3 lg:text-[3.3rem]! lg:leading-[1.08]!">What do you need in Kakinada today?</h1><div className="max-w-[800px]"><SearchForm meta={m} big /></div></div></section>
    {!!banners?.items.length && <HomeBanner data={banners} />}
    <section className="wrap mt-7 lg:mt-12"><div className="flex items-center justify-between gap-4"><h2>Popular categories</h2><Link href="/categories/" aria-label="View all categories" className="shrink-0 font-medium text-sea hover:underline">View all</Link></div>
      <ul className="mt-4 grid grid-cols-5 gap-x-1 gap-y-4 lg:mt-6 lg:grid-cols-10 lg:gap-x-3 lg:gap-y-6">{home.slice(0, 20).map((c, i) => <li key={c.id} className={i > 9 ? 'max-lg:hidden' : ''}><Link href={catHref(c.slug)} className="group grid justify-items-center gap-1.5 text-center"><CatIcon slug={c.slug} className="size-[54px] rounded-full transition-transform group-hover:-translate-y-0.5 lg:size-[68px]" /><span className="text-[.74rem] font-medium leading-tight group-hover:text-sea lg:text-[.86rem]">{c.name}</span></Link></li>)}</ul></section>
    <BannerAd />
    {events!.items.length > 0 && <Shelf title="Events in Kakinada" href="/listing-category/events/" items={events!.items} />}
    <Shelf title="Latest jobs" href="/jobs-in-kakinada/" items={jobs!.items} rows />
    {!!diaries?.items.length && <section className="wrap mt-10 lg:mt-14"><div className="flex items-center justify-between gap-4"><div><h2>HK Diaries</h2><p className="text-soft">Every Moment. Every Story.</p></div><Link href="/diaries/" aria-label="View all: HK Diaries" className="shrink-0 font-medium text-sea hover:underline">View all</Link></div><div className="shelf mt-4">{diaries.items.slice(0, 4).map((p) => <DiaryTile key={p.id} p={p} />)}</div></section>}
    <Shelf title="Shops and businesses" href="/search/?module=BUSINESS" items={shops!.items} />
    <section className="wrap mt-10 lg:mt-14"><Link href="/submit-listing/" className="flex items-center justify-between gap-4 rounded-[24px] bg-salt px-5 py-5 text-sea-deep hover:brightness-98 lg:px-9 lg:py-8"><span><span className="block text-[1.1rem] font-semibold lg:text-[1.5rem]">Grow your business</span><span className="text-soft">Post a listing free. Our staff check every one.</span></span><ChevronRight aria-hidden className="shrink-0 text-sea" /></Link></section>
    <Shelf title="Latest real estate" href="/listing-category/real-estate/" items={sale!.items} />
    <Shelf title="Homes for rent" href="/listing-category/rent/" items={rent!.items} />
    <Shelf title="Popular services" href="/search/?module=SERVICE" items={work!.items} rows /></>
}
