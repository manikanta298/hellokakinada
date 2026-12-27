import Link from 'next/link'
import { CatIcon, catHref } from '@/components/icons'
import { meta } from '@/lib/server'
export const metadata = { title: 'All categories', alternates: { canonical: '/categories/' } }
export default async function P() { const m = await meta(); return <div className="wrap py-8"><h1>All categories</h1><ul className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{m.categories.map((c) => <li key={c.id}><Link className="card flex h-full items-center gap-3 p-3 hover:border-sea max-sm:flex-col max-sm:items-start" href={catHref(c.slug)}><CatIcon slug={c.slug} /><span><span className="block font-semibold leading-tight">{c.name}</span><span className="text-[.95rem] text-soft">{c.count} {c.count === 1 ? 'listing' : 'listings'}</span></span></Link></li>)}</ul></div> }
