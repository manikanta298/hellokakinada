import type { Metadata } from 'next'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import sanitize from 'sanitize-html'
import { get } from '@/lib/server'
type P = { params: Promise<{ path: string[] }> }
const load = cache((s: string) => get<any>(`/content/${encodeURIComponent(s)}`)), slugOf = async (p: P['params']) => { const { path } = await p; return { slug: path.length === 1 ? decodeURIComponent(path[0]) : null, full: `/${path.map(decodeURIComponent).join('/')}/` } }
export async function generateMetadata({ params }: P): Promise<Metadata> { const { slug } = await slugOf(params), c = slug && (await load(slug)); return c ? { title: c.seoTitle ?? c.title, description: c.seoDescription ?? c.excerpt ?? undefined, alternates: { canonical: `/${c.slug}/` } } : {} }
/* Every old address ends here: a page, a stored redirect, or an honest 404. */
export default async function Page({ params }: P) {
  const { slug, full } = await slugOf(params), c = slug ? await load(slug) : null
  if (!c) { const r = full.length < 190 ? await get<{ to: string }>(`/redirect?path=${encodeURIComponent(full)}`, 0) : null; if (r) permanentRedirect(r.to); notFound() }
  const html = sanitize(c.html, { allowedTags: [...sanitize.defaults.allowedTags, 'img', 'h1', 'h2', 'figure', 'figcaption'], allowedAttributes: { a: ['href', 'title', 'rel'], img: ['src', 'alt', 'width', 'height', 'loading'], td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan'] }, transformTags: { h1: 'h2' } })
  return <article className="wrap py-8"><h1>{c.title}</h1><div translate="no" className="prose-hk mt-6" dangerouslySetInnerHTML={{ __html: html }} /></article>
}
