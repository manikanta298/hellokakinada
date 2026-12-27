import { BadgeCheck, MapPin, Star } from 'lucide-react'
import Link from 'next/link'
import type { Listing } from '@/lib/types'
import { ago, facts, lead } from '@/lib/format'
import { art } from './icons'
/* The owner's photo when there is one, otherwise a drawing for that category. */
const Pic = ({ l, className }: { l: Listing; className: string }) => <img src={l.images[0]?.thumb ?? art(l.category.slug)} alt="" loading="lazy" className={`${className} bg-salt object-cover`} />
const Marks = ({ l }: { l: Listing }) => <>{l.featured && <span className="tag bg-turmeric!">Featured</span>}{l.verified && <span className="tag inline-flex! items-center gap-1 bg-leaf! text-white!"><BadgeCheck size={15} aria-hidden className="-mt-0.5" />Verified by staff</span>}</>
const Stars = ({ l }: { l: Listing }) => l.rating.count > 0 ? <span className="inline-flex items-center gap-1"><Star size={15} aria-hidden className="-mt-0.5 fill-turmeric text-[#c58a00]" />{l.rating.average.toFixed(1)} out of 5 ({l.rating.count})</span> : null
export function ListingRow({ l }: { l: Listing }) {
  const f = lead(l)
  return <article className={`card relative flex gap-3 p-3 sm:gap-5 ${l.featured ? 'border-turmeric! bg-[#fffbef]!' : ''}`}>
    <Pic l={l} className="h-[104px] w-[104px] shrink-0 rounded-xl sm:h-[124px] sm:w-[168px]" />
    <div className="min-w-0 flex-1 self-center py-1">
      <h3 className="line-clamp-2 break-words sm:text-[1.2rem]"><Link href={`/listing/${l.slug}/`} className="after:absolute after:inset-0 after:rounded-2xl hover:text-sea">{l.title}</Link></h3>
      {f && <p className="mt-0.5 font-bold text-sea-deep">{f}</p>}
      <p className="text-soft">{facts(l).join(', ')}</p>
      <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[.93rem] text-soft">{l.location && <span className="inline-flex items-center gap-1"><MapPin size={15} aria-hidden className="-mt-0.5" />{l.location.name}</span>}<span>Added {ago(l.publishedAt)}</span><Stars l={l} /><Marks l={l} /></p>
    </div>
  </article>
}
/* The upright card used in the homepage rows. */
export function ListingCard({ l }: { l: Listing }) {
  const f = lead(l)
  return <article className={`card relative flex w-[248px] shrink-0 snap-start flex-col overflow-hidden sm:w-auto ${l.featured ? 'border-turmeric!' : ''}`}>
    <Pic l={l} className="aspect-[16/10] w-full" />
    {(l.featured || l.verified) && <p className="absolute left-3 top-3 flex flex-wrap gap-1"><Marks l={l} /></p>}
    <div className="flex flex-1 flex-col p-4"><h3 className="line-clamp-2 break-words"><Link href={`/listing/${l.slug}/`} className="after:absolute after:inset-0 hover:text-sea">{l.title}</Link></h3>{f && <p className="mt-1 font-bold text-sea-deep">{f}</p>}<p className="line-clamp-1 text-[.95rem] text-soft">{facts(l).join(', ')}</p>{l.location && <p className="mt-auto flex items-center gap-1 pt-2 text-[.93rem] text-soft"><MapPin size={15} aria-hidden className="-mt-0.5" />{l.location.name}</p>}</div>
  </article>
}
