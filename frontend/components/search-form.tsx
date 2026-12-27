import { Search } from 'lucide-react'
import type { Meta } from '@/lib/types'
/* A plain GET form: it works before any script has loaded, and every search has its own address. On phones the homepage shows only the words box; area and category are on the results page. */
export function SearchForm({ meta, q = {}, action = '/search/', big }: { meta: Meta; q?: Record<string, string>; action?: string; big?: boolean }) {
  const s = big ? 'max-md:hidden' : ''
  return <form action={action} role="search" className={big ? 'grid grid-cols-[1fr_auto] gap-2 rounded-[22px] bg-white p-2 text-ink shadow-[0_18px_50px_rgb(3_30_54/.35)] md:grid-cols-[1.7fr_1fr_1.1fr_auto]' : 'card grid gap-2 p-3 sm:grid-cols-[1.6fr_1fr_1fr_auto]'}>
    <span className="relative"><Search size={20} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-soft" /><input className="field pl-11!" name="q" type="search" defaultValue={q.q} placeholder="Job, shop, house or service" aria-label="What are you looking for?" /></span>
    <select className={`field ${s}`} name="category" defaultValue={q.category ?? ''} aria-label="Category"><option value="">All categories</option>{meta.categories.map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}</select>
    <select className={`field ${s}`} name="location" defaultValue={q.location ?? ''} aria-label="Area"><option value="">All of Kakinada District</option>{meta.locations.filter((l) => l.type === 'MANDAL').map((m) => <optgroup key={m.id} label={m.name}><option value={m.slug}>All of {m.name}</option>{meta.locations.filter((x) => x.parentId === m.id).map((x) => <option key={x.id} value={x.slug}>{x.name}</option>)}</optgroup>)}</select>
    <button className={`btn ${big ? 'border-turmeric! bg-turmeric! md:px-6! text-ink! hover:brightness-95' : ''}`}>{big && <Search size={21} aria-hidden className="-mt-1 md:hidden" />}<span className={big ? 'max-md:sr-only' : ''}>Search</span></button>
  </form>
}
