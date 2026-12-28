import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { clean, Results } from '@/components/results'
import { Safety } from '@/components/safety'
import { date } from '@/lib/format'
import { get } from '@/lib/server'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<any> }
const load = cache((s: string) => get<any>(`/vendors/${encodeURIComponent(s)}`))
export async function generateMetadata({ params }: P) { const v = await load((await params).slug); return v ? { title: `Listings by ${v.name}`, alternates: { canonical: `/vendor/${v.slug}/` } } : {} }
export default async function Page({ params, searchParams }: P) { const { slug } = await params, v = await load(slug); if (!v) { const r = await get<{ to: string }>(`/redirect?path=${encodeURIComponent(`/vendor/${slug}/`)}`, 0); if (r) permanentRedirect(r.to); notFound() } return <div className="wrap py-8"><h1>{v.name}</h1><p className="mt-1 text-soft">{v.verified && 'Verified by staff. '}Member since {date(v.memberSince)}</p>{v.bio && <p className="prose-hk mt-3 whitespace-pre-line">{v.bio}</p>}<div className="mt-8"><Results q={clean(await searchParams)} fixed={{ owner: v.slug }} path={`/vendor/${v.slug}/`} /></div><Safety who={v.slug} name={v.name} back={`/vendor/${v.slug}/`} /></div> }
