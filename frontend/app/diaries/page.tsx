import type { Metadata } from 'next'
import Link from 'next/link'
import { DiaryFeed, SendYours } from '@/components/diary'
import { get, meta } from '@/lib/server'
import type { Diary, Paged } from '@/lib/types'
export const metadata: Metadata = { title: 'HK Diaries: photos and videos from Kakinada', description: 'Every Moment. Every Story. Photos, videos, events and stories from Kakinada.', alternates: { canonical: '/diaries/' } }
export default async function P({ searchParams }: { searchParams: Promise<any> }) {
  const s = await searchParams, category = /^[a-z-]{2,40}$/.test(s.category ?? '') ? s.category as string : '', trending = s.sort === 'trending', query = new URLSearchParams({ limit: '12', ...(category && { category }), ...(trending && { sort: 'trending' }) }).toString()
  const all = (await get<Paged<Diary> & { categories: { key: string; name: string }[] }>('/diaries?limit=1', 60))!, known = !category || all.categories.some((c) => c.key === category), [d, m] = await Promise.all([known ? get<Paged<Diary>>(`/diaries?${query}`, 15) : null, meta()])
  const chip = (on: boolean) => ({ className: 'shrink-0 rounded-full border border-line bg-white px-4 py-2 text-[.92rem] font-medium hover:bg-salt aria-[current]:border-sea aria-[current]:bg-sea aria-[current]:text-white', 'aria-current': on ? ('page' as const) : undefined })
  return <div className="wrap max-w-[1080px]! py-7 lg:py-10"><h1>HK Diaries</h1><p className="mt-1 text-[1.05rem] text-soft">Every Moment. Every Story.</p>
    <nav aria-label="Kinds of posts" className="-mx-4 my-5 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]"><Link href="/diaries/" {...chip(!category && !trending)}>All</Link><Link href="/diaries/?sort=trending" {...chip(trending)}>Trending</Link>{all.categories.map((c) => <Link key={c.key} href={`/diaries/?category=${c.key}`} {...chip(category === c.key)}>{c.name}</Link>)}</nav>
    {d?.items.length ? <DiaryFeed key={query} first={d} query={query} /> : <p className="card px-5 py-10 text-center text-soft">{category || trending ? <>No posts here yet. <Link className="link" href="/diaries/">See all posts</Link></> : 'The first photos and videos from Kakinada are on their way.'}</p>}<SendYours email={m.site.supportEmail} /></div>
}
