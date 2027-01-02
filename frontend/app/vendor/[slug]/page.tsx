import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { Face, Tick } from '@/components/face'
import { clean, Results } from '@/components/results'
import { Safety } from '@/components/safety'
import { date } from '@/lib/format'
import { get } from '@/lib/server'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<any> }
const load = cache((s: string) => get<any>(`/vendors/${encodeURIComponent(s)}`))
export async function generateMetadata({ params }: P) { const v = await load((await params).slug); return v ? { title: `Listings by ${v.name}`, ...(v.photo && { openGraph: { title: v.name, images: [v.photo] } }), alternates: { canonical: `/vendor/${v.slug}/` } } : {} }
export default async function Page({ params, searchParams }: P) { const { slug } = await params, v = await load(slug); if (!v) { const r = await get<{ to: string }>(`/redirect?path=${encodeURIComponent(`/vendor/${slug}/`)}`, 0); if (r) permanentRedirect(r.to); notFound() } return <div className="wrap py-8"><header className="flex items-center gap-5 sm:gap-8"><Face name={v.name} photo={v.photo} className="size-24 text-[2.1rem] sm:size-32 sm:text-[2.8rem]" /><div className="min-w-0"><h1 className="break-words">{v.name} <Tick on={v.verified} size={26} /></h1><p className="mt-1"><strong>{v.posts}</strong> {v.posts === 1 ? 'post' : 'posts'}</p><p className="text-soft">Member since {date(v.memberSince)}</p></div></header>{v.bio && <p translate="no" className="prose-hk mt-3 whitespace-pre-line">{v.bio}</p>}<div className="mt-8"><Results q={clean(await searchParams)} fixed={{ owner: v.slug }} path={`/vendor/${v.slug}/`} /></div><Safety who={v.slug} name={v.name} back={`/vendor/${v.slug}/`} /></div> }
