import { SlidersHorizontal } from 'lucide-react'
import Link from 'next/link'
import { PlaceButton } from './place'
import { get, meta, place } from '@/lib/server'
import type { Listing, Paged } from '@/lib/types'
import { SaveSearch } from './save-search'
import { ListingRow } from './listing-row'
const KEYS = ['q', 'category', 'location', 'module', 'jobType', 'workMode', 'propertyType', 'bedrooms', 'minPrice', 'maxPrice', 'sort', 'page', 'owner']
export const clean = (sp: Record<string, string | string[] | undefined>) => Object.fromEntries(KEYS.flatMap((k) => { const v = Array.isArray(sp[k]) ? sp[k]![0] : sp[k]; return v ? [[k, String(v)]] : [] })) as Record<string, string>
const Sel = ({ n, l, v, o }: { n: string; l: string; v?: string; o: [string, string][] }) => <label className="text-[.93rem]"><span className="mb-1 block font-semibold">{l}</span><select name={n} defaultValue={v ?? ''} className="field">{o.map(([a, b]) => <option key={a} value={a}>{b}</option>)}</select></label>
async function searchName(p: Record<string, string>) { const m = await meta().catch(() => null), c = m?.categories.find((x) => x.slug === p.category)?.name, l = m?.locations.find((x) => x.slug === p.location)?.name, what = [p.q, p.jobType, p.workMode === 'Remote' && 'work from home', p.propertyType, c ?? (p.module === 'JOB' ? 'jobs' : !p.q && 'listings')].filter(Boolean).join(' '); return (what + (l ? ` in ${l}` : '')).slice(0, 100) }
export async function Results({ q, fixed = {}, path, module }: { q: Record<string, string>; fixed?: Record<string, string>; path: string; module?: string }) {
  const all = { ...q, ...fixed }, mine = !fixed.owner && !q.location && (!q.sort || q.sort === 'recent'), now = mine ? await place() : undefined, places = mine ? (await meta()).locations : [], r = (await get<Paged<Listing>>('/listings?' + new URLSearchParams({ ...all, ...(now && { near: now }) }), 30).catch(() => null))
  const url = (o: Record<string, string>) => { const u = new URLSearchParams({ ...q, ...o }); for (const k of Object.keys(fixed)) u.delete(k); if (u.get('page') === '1') u.delete('page'); return path + (u.size ? '?' + u : '') }
  const job = module === 'JOB', prop = module?.startsWith('PROPERTY')
  const quick: [string, Record<string, string>][] = job ? [['All', { jobType: '', workMode: '' }], ['Full-time', { jobType: 'Full-time' }], ['Part-time', { jobType: 'Part-time' }], ['Fresher', { jobType: 'Fresher' }], ['Internships', { jobType: 'Internships' }], ['Work from home', { workMode: 'Remote' }]] : prop ? [['All', { propertyType: '' }], ...['House', 'Apartment', 'Lands', 'Commercial', 'Room', 'PG/Hostel'].map((x) => [x, { propertyType: x }] as [string, Record<string, string>])] : []
  const chip = (o: Record<string, string>) => { const n = { ...(job ? { jobType: '', workMode: '' } : {}), ...o, page: '1' }, u = new URLSearchParams(url(n).split('?')[1]); for (const [k, v] of [...u]) if (!v) u.delete(k); return path + (u.size ? '?' + u : '') }
  return <>{quick.length > 0 && <nav aria-label="Quick filters" className="scroller mb-5">{quick.map(([t, o]) => <Link key={t} className="chip" href={chip(o)} aria-current={Object.entries({ ...(job ? { jobType: '', workMode: '' } : {}), ...o }).every(([k, v]) => (q[k] ?? '') === v) ? 'true' : undefined}>{t}</Link>)}</nav>}<div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-8">
    <details className="filters card self-start bg-salt! lg:sticky lg:top-24 lg:p-5"><summary className="flex min-h-[50px] items-center gap-2 px-4 pt-1 font-semibold lg:hidden"><SlidersHorizontal size={19} aria-hidden />Filter and sort</summary><form action={path} className="grid gap-3 p-4 pt-0 sm:grid-cols-3 lg:grid-cols-1 lg:p-0">
      {['q', 'category', 'location'].map((k) => q[k] && !fixed[k] && <input key={k} type="hidden" name={k} value={q[k]} />)}
      {job && <><Sel n="jobType" l="Job type" v={q.jobType} o={[['', 'Any'], ...['Permanent', 'Full-time', 'Part-time', 'Fresher', 'Internships'].map((x) => [x, x] as [string, string])]} /><Sel n="workMode" l="Where you work" v={q.workMode} o={[['', 'Any'], ['On-Site', 'At the workplace'], ['Remote', 'From home'], ['Hybrid', 'Both']]} /></>}
      {prop && <><Sel n="propertyType" l="Property type" v={q.propertyType} o={[['', 'Any'], ...['House', 'Apartment', 'Lands', 'Commercial', 'Room', 'PG/Hostel', 'Other'].map((x) => [x, x] as [string, string])]} /><Sel n="bedrooms" l="Bedrooms" v={q.bedrooms} o={[['', 'Any'], ['1', '1 or more'], ['2', '2 or more'], ['3', '3 or more'], ['4', '4 or more']]} /><label className="text-[.93rem]"><span className="mb-1 block font-semibold">Highest price (₹)</span><input className="field" name="maxPrice" inputMode="numeric" pattern="[0-9]*" defaultValue={q.maxPrice} /></label></>}
      <Sel n="sort" l="Sort by" v={q.sort} o={[['recent', 'Newest'], ['title', 'Name'], ['rating', 'Rating'], ...(prop ? [['price-asc', 'Lowest price'], ['price-desc', 'Highest price']] as [string, string][] : [])]} />
      <button className="btn self-end">Show results</button>
    </form></details>
    <section aria-label="Results">
      {!r ? <p className="py-6">These results could not be loaded. Check the filters, or try again in a moment.</p> : <>
        <p className="text-[1.15rem] font-bold">{r.total === 0 ? 'Nothing matches yet' : `${r.total.toLocaleString('en-IN')} ${r.total === 1 ? 'result' : 'results'}`}</p>
        {r.meant && <p className="mt-1">Showing results for <strong translate="no">{r.meant}</strong></p>}{r.loose && <p className="mt-1 text-soft">Nothing has all of these words. These come closest.</p>}
        {mine && <p><PlaceButton places={places} now={now} empty="Show what is near me first" className="link inline-flex min-h-[40px] items-center gap-1.5" /></p>}
        <SaveSearch params={all} name={await searchName(all)} />
        <div className="mt-3 grid grid-cols-1 gap-3">{r.items.map((l) => <ListingRow key={l.id} l={l} />)}</div>
        {!r.total && <p className="py-6">Try fewer words, or a wider area. You can also <Link className="link" href="/submit-listing/">add a listing</Link>.</p>}
        {r.pages > 1 && <nav aria-label="Pages" className="flex items-center justify-between py-6">{r.page > 1 ? <Link className="btn btn-line" href={url({ page: String(r.page - 1) })}>Previous</Link> : <span />}<span>Page {r.page} of {r.pages}</span>{r.page < r.pages ? <Link className="btn btn-line" href={url({ page: String(r.page + 1) })}>Next</Link> : <span />}</nav>}</>}
    </section></div></>
}
