import type { Metadata } from 'next'
import { DiaryFeed, SendYours } from '@/components/diary'
import { get, meta } from '@/lib/server'
import type { Diary, Paged } from '@/lib/types'
export const metadata: Metadata = { title: 'HK Diaries: photos and videos from Kakinada', description: 'Every Moment. Every Story. Photos, videos, events and stories from Kakinada.', alternates: { canonical: '/diaries/' } }
/* One feed with every post, newest first. */
export default async function P() {
  const query = 'limit=12', [d, m] = await Promise.all([get<Paged<Diary>>(`/diaries?${query}`, 15), meta()])
  return <div className="wrap max-w-[1080px]! py-7 lg:py-10"><h1>HK Diaries</h1><p className="mb-5 mt-1 text-[1.05rem] text-soft">Every Moment. Every Story.</p>
    {d?.items.length ? <DiaryFeed first={d} query={query} /> : <p className="card px-5 py-10 text-center text-soft">The first photos and videos from Kakinada are on their way.</p>}<SendYours email={m.site.supportEmail} /></div>
}
