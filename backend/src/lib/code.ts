/* The number people see and say on the phone: a prefix for the kind and a number of at least four digits. */
const FIRST = 1000
export const PREFIX = { job: 'JOB', listing: 'LST', application: 'APP', enquiry: 'ENQ', diary: 'DRY', page: 'PG', banner: 'BNR', user: 'USR', ad: 'AD', review: 'REV' } as const
export type Kind = keyof typeof PREFIX
export const code = (k: Kind, no: number) => `${PREFIX[k]}-${FIRST + no}`
export const listingCode = (l: { module: string; no: number }) => code(l.module === 'JOB' ? 'job' : 'listing', l.no)
export const leadCode = (l: { type: string; no: number }) => code(l.type === 'JOB_APPLICATION' ? 'application' : 'enquiry', l.no)
/* Reads “LST-1024”, “lst 1024” or “JOB1024”. A listing keeps its number when its kind changes, so JOB and LST find the same one. */
export function readCode(s: string | undefined | null): { kind: Kind; no: number } | null {
  const m = /^\s*#?([a-z]{2,3})[\s-]?(\d{4,9})\s*$/i.exec(s ?? ''), k = m && (Object.keys(PREFIX) as Kind[]).find((x) => PREFIX[x] === m[1].toUpperCase()), no = m ? Number(m[2]) - FIRST : 0
  return k && no > 0 ? { kind: k, no } : null
}
const FAMILY: Partial<Record<Kind, string>> = { job: 'listing', application: 'enquiry' }
/* The number, if the text is a code of this kind. */
export const codeNo = (s: string | undefined | null, k: Kind) => { const c = readCode(s); return c && (FAMILY[c.kind] ?? c.kind) === k ? c.no : null }
