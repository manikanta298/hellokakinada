import type { Listing } from './types'
export const inr = (paise: number) => '₹' + (paise / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })
export const big = (paise: number) => { const r = paise / 100; return r >= 1e7 ? `₹${+(r / 1e7).toFixed(2)} crore` : r >= 1e5 ? `₹${+(r / 1e5).toFixed(2)} lakh` : inr(paise) }
export const date = (d: string | Date) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })
export const dateTime = (d: string) => new Date(d).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
export const ago = (d: string) => { const n = Math.floor((Date.now() - +new Date(d)) / 864e5); return n < 1 ? 'today' : n === 1 ? 'yesterday' : n < 14 ? `${n} days ago` : date(d) }
export const salary = (j: any) => { if (!j?.salaryMin && !j?.salaryMax) return null; const f = (n: number) => '₹' + n.toLocaleString('en-IN'); return (j.salaryMin && j.salaryMax ? `${f(j.salaryMin)} to ${f(j.salaryMax)}` : j.salaryMin ? `From ${f(j.salaryMin)}` : `Up to ${f(j.salaryMax)}`) + ` a ${j.salaryPeriod ?? 'month'}` }
/* The one fact people scan for first in each kind of listing. */
export const lead = (l: Listing) => l.job ? salary(l.job) ?? 'Salary on request' : l.module === 'PROPERTY_RENT' && l.pricePaise != null ? `${inr(l.pricePaise)} a month` : l.event ? dateTime(l.event.startsAt) : l.pricePaise ? big(l.pricePaise) : null
export const facts = (l: Listing): string[] => (l.job ? [l.job.company, l.job.jobType, l.job.workMode] : l.property ? [l.property.propertyType, l.property.bedrooms && `${l.property.bedrooms} BHK`, l.property.areaSqft && `${l.property.areaSqft.toLocaleString('en-IN')} sq ft`] : l.event ? [l.event.venue] : [l.category.name]).filter(Boolean)
export const STATUS: Record<string, string> = { DRAFT: 'Draft', PENDING: 'Waiting for approval', CHANGES_REQUESTED: 'Needs a change', PUBLISHED: 'Live', REJECTED: 'Not approved', SUSPENDED: 'Suspended', EXPIRED: 'Expired', ARCHIVED: 'Taken down' }
export const size = (b: number) => (b < 1024 ? `${b} bytes` : b < 1048576 ? `${Math.round(b / 1024)} KB` : b < 1073741824 ? `${(b / 1048576).toFixed(1)} MB` : `${(b / 1073741824).toFixed(2)} GB`)
/* For date-time boxes, which know no time zone: always the time in India. */
export const boxTime = (d?: string | null) => (d ? new Date(+new Date(d) + 330 * 60_000).toISOString().slice(0, 16) : '')
export const fromBox = (v: string) => (v ? new Date(v + ':00+05:30').toISOString() : null)
