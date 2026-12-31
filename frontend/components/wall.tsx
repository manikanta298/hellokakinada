'use client'
import { LockKeyhole } from 'lucide-react'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { useMe } from './ui'
/* While staff keep “People must sign in to open a post” on, visitors see the picture and the name; the rest opens after signing in. */
export const useLocked = (on?: boolean) => { const { me } = useMe(); return !!on && me === null }
export const Members = ({ on, children }: { on?: boolean; children: ReactNode }) => <div className={useLocked(on) ? 'hidden' : 'contents'}>{children}</div>
export function WallCard({ on, path, what }: { on?: boolean; path: string; what: string }) {
  if (!useLocked(on)) return null; const next = `?next=${encodeURIComponent(path)}`
  return <section aria-labelledby="wall" className="card mt-2 grid justify-items-center gap-3 px-6 py-9 text-center lg:col-span-2"><span className="grid size-16 place-items-center rounded-full bg-salt text-sea"><LockKeyhole size={30} aria-hidden /></span><h2 id="wall">Sign in to see this {what}</h2><p className="max-w-[46ch] text-soft">It is free. After signing in you come straight back here, with the full details and the contact number.</p><div className="mt-2 grid w-full max-w-[340px] gap-3"><Link className="btn" href={`/login/${next}`}>Sign in</Link><Link className="btn btn-line" href={`/register/${next}`}>Create an account</Link></div></section>
}
