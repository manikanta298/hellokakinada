import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { cache } from 'react'
import { DiaryCard, DiaryTile, SendYours } from '@/components/diary'
import { get, meta } from '@/lib/server'
import type { Diary, Paged } from '@/lib/types'
type P = { params: Promise<{ slug: string }> }
const load = cache((s: string) => get<Diary>(`/diaries/${encodeURIComponent(s)}`, 15))
export async function generateMetadata({ params }: P): Promise<Metadata> { const d = await load((await params).slug); if (!d) return {}; const text = (d.caption ?? `${d.category.name} in HK Diaries.`).slice(0, 155), pic = d.media.find((m) => m.kind === 'image'), vid = d.media.find((m) => m.kind === 'video'); return { title: d.title, description: text, alternates: { canonical: `/diaries/${d.slug}/` }, openGraph: { title: d.title, description: text, images: [pic?.url ?? '/art/share.jpg'], ...(vid && { videos: [vid.url] }) } } }
export default async function Page({ params }: P) {
  const d = await load((await params).slug); if (!d) notFound(); const [more, m] = await Promise.all([get<Paged<Diary>>('/diaries?limit=7', 60), meta()]), rest = more!.items.filter((x) => x.id !== d.id).slice(0, 4)
  return <div className="wrap max-w-[760px]! py-6"><nav aria-label="You are here" className="mb-4 text-[.95rem]"><Link className="link" href="/">Home</Link> / <Link className="link" href="/diaries/">HK Diaries</Link></nav><DiaryCard p={d} full />{rest.length > 0 && <section className="mt-10"><h2>More from HK Diaries</h2><div className="shelf mt-4">{rest.map((x) => <DiaryTile key={x.id} p={x} />)}</div></section>}<SendYours email={m.site.supportEmail} /></div>
}
