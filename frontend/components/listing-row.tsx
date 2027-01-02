import { BadgeCheck, Bath, BedDouble, Building2, ChevronRight, MapPin, Maximize, Star } from 'lucide-react'
import Link from 'next/link'
import type { Listing } from '@/lib/types'
import { ago, lead } from '@/lib/format'
import { Heart } from './heart'
import { CatIcon } from './icons'
/* The owner's photo when there is one, otherwise the icon of its category. */
const Pic = ({ l, className, icon }: { l: Listing; className: string; icon: number }) => l.images[0] ? <img src={l.images[0].thumb} alt="" loading="lazy" className={`${className} bg-salt object-cover`} /> : <CatIcon slug={l.category.slug} className={className} inner={`${icon}px`} />
/* What it is, in the small line above the name. */
export const kindOf = (l: Listing) => l.job ? ['Jobs', l.job.jobType].filter(Boolean).join(' · ') : l.property?.propertyType ?? l.category.name
export const Featured = () => <span className="rounded-full bg-turmeric px-2.5 py-0.5 text-[.68rem] font-semibold uppercase leading-[1.6] text-ink">Featured</span>
export const Verified = () => <span className="inline-flex items-center gap-1 text-[.8rem] font-medium text-leaf"><BadgeCheck size={15} aria-hidden />Verified by staff</span>
const Line = ({ I, children }: { I: typeof MapPin; children: React.ReactNode }) => <p className="flex min-w-0 items-center gap-1.5 text-[.86rem] text-soft"><I size={15} aria-hidden className="shrink-0" /><span className="truncate">{children}</span></p>
export const Rooms = ({ l }: { l: Listing }) => { const p = l.property; return p && (p.bedrooms || p.bathrooms || p.areaSqft) ? <p className="flex flex-wrap gap-x-3 text-[.86rem] text-soft">{p.bedrooms ? <span className="inline-flex items-center gap-1"><BedDouble size={15} aria-hidden />{p.bedrooms} bed</span> : null}{p.bathrooms ? <span className="inline-flex items-center gap-1"><Bath size={15} aria-hidden />{p.bathrooms} bath</span> : null}{p.areaSqft ? <span className="inline-flex items-center gap-1"><Maximize size={14} aria-hidden />{p.areaSqft.toLocaleString('en-IN')} sq ft</span> : null}</p> : null }
const Stars = ({ l }: { l: Listing }) => l.rating.count > 0 ? <span className="inline-flex items-center gap-1 font-semibold" aria-label={`Rated ${l.rating.average.toFixed(1)} out of 5 by ${l.rating.count}`}><Star size={16} aria-hidden className="fill-turmeric text-turmeric" />{l.rating.average.toFixed(1)}</span> : null
export function ListingRow({ l }: { l: Listing }) {
  const f = lead(l)
  return <article className="card relative flex gap-3 p-3 shadow-[0_2px_8px_rgb(6_44_74/.06)] transition-shadow hover:shadow-[0_8px_24px_rgb(6_44_74/.12)] sm:gap-4">
    <div className="relative shrink-0"><Pic l={l} icon={44} className="size-[108px]! rounded-[18px]! sm:size-[128px]!" />{l.featured && <span className="absolute left-2 top-2"><Featured /></span>}</div>
    <div className="flex min-w-0 flex-1 flex-col">
      <div className="flex items-start justify-between gap-2"><p className="eyebrow min-w-0 pt-1">{kindOf(l)}</p><Heart id={l.id} slug={l.slug} title={l.title} className="-mr-1 -mt-1" /></div>
      <h3 className="-mt-1.5 line-clamp-2 break-words leading-snug sm:text-[1.12rem]"><Link translate="no" href={`/listing/${l.slug}/`} className="after:absolute after:inset-0 after:rounded-[20px] hover:text-sea">{l.title}</Link></h3>
      {l.job?.company && <Line I={Building2}>{l.job.company}</Line>}<Line I={MapPin}>{[l.location?.name, `Added ${ago(l.publishedAt)}`].filter(Boolean).join(' · ')}</Line><Rooms l={l} />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pt-1"><p className="flex flex-wrap items-center gap-x-3 text-[.95rem]">{f && <span className="font-semibold">{f}</span>}<Stars l={l} />{l.verified && <Verified />}</p><span aria-hidden className="rounded-full bg-salt px-3 py-1 text-[.8rem] font-medium text-sea-deep max-sm:hidden">View details</span></div>
    </div>
  </article>
}
/* The upright card used in the homepage rows. */
export function ListingCard({ l }: { l: Listing }) {
  const f = lead(l)
  return <article className="card relative flex w-[240px] shrink-0 snap-start flex-col overflow-hidden shadow-[0_2px_8px_rgb(6_44_74/.06)] transition-shadow hover:shadow-[0_8px_24px_rgb(6_44_74/.12)] sm:w-auto">
    <Pic l={l} icon={54} className="aspect-[15/8] w-full rounded-none!" />{l.featured && <span className="absolute left-2.5 top-2.5"><Featured /></span>}<Heart id={l.id} slug={l.slug} title={l.title} className="absolute! right-2 top-2 bg-white/90" />
    <div className="flex flex-1 flex-col p-3.5"><p className="eyebrow">{kindOf(l)}</p><h3 className="truncate leading-snug"><Link translate="no" href={`/listing/${l.slug}/`} className="after:absolute after:inset-0 hover:text-sea">{l.title}</Link></h3>{l.location && <Line I={MapPin}>{l.location.name}</Line>}<Rooms l={l} />
      <div className="mt-auto flex items-center justify-between gap-2 pt-2"><p className="flex min-w-0 items-center gap-2 text-[.95rem] font-semibold">{f && <span className="truncate">{f}</span>}<Stars l={l} /></p><span aria-hidden className="inline-flex shrink-0 items-center text-[.84rem] font-medium text-sea">View<ChevronRight size={16} /></span></div></div>
  </article>
}
