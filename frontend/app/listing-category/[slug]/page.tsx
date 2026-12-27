import type { Metadata } from 'next'
import Link from 'next/link'
import { permanentRedirect, notFound } from 'next/navigation'
import { clean, Results } from '@/components/results'
import { PageHead } from '@/components/icons'
import { get, meta } from '@/lib/server'
type P = { params: Promise<{ slug: string }>; searchParams: Promise<any> }
const find = async (p: P['params']) => { const { slug } = await p; return { slug, c: (await meta()).categories.find((c) => c.slug === slug) } }
export async function generateMetadata({ params }: P): Promise<Metadata> { const { c } = await find(params); return c ? { title: c.seoTitle ?? `${c.name} in Kakinada`, description: c.seoDescription ?? `${c.name} in Kakinada District: addresses, details and how to contact them.`, alternates: { canonical: c.slug === 'jobs' ? '/jobs-in-kakinada/' : `/listing-category/${c.slug}/` } } : {} }
export default async function Page({ params, searchParams }: P) {
  const { slug, c } = await find(params); if (!c) { const r = await get<{ to: string }>(`/redirect?path=${encodeURIComponent(`/listing-category/${slug}/`)}`, 0); if (r) permanentRedirect(r.to); notFound() }
  return <div className="wrap py-8"><PageHead slug={c.slug} title={`${c.name} in Kakinada`} action={<Link href={`/submit-listing/?category=${c.slug}`} className="btn btn-line max-sm:hidden">Add yours free</Link>}>{c.description && <p className="prose-hk mt-1">{c.description}</p>}</PageHead><Results q={clean(await searchParams)} fixed={{ category: c.slug }} path={`/listing-category/${c.slug}/`} module={c.module} /></div>
}
