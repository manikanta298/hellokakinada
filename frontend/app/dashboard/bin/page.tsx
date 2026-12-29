'use client'
import { RotateCcw } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Loading, Note, useAction, useLoad } from '@/components/ui'
import { api } from '@/lib/client'
import { dateTime, STATUS } from '@/lib/format'
export default function P() {
  const [page, setPage] = useState(1), l = useLoad<any>(`/me/bin?page=${page}`), a = useAction(), [ok, setOk] = useState(''); if (l.error) return <Note kind="error">{l.error}</Note>; if (!l.data) return <Loading />
  return <><h1>Recycle Bin</h1><p className="mt-1 text-soft">Listings you deleted. Visitors cannot see them. Their enquiries and messages are kept.</p>{ok && <Note kind="ok">{ok}</Note>}{a.error && <Note kind="error">{a.error.message}</Note>}{!l.data.total && <p className="mt-5">The bin is empty. <Link className="link" href="/dashboard/listings/">See your listings</Link></p>}
    {l.data.items.map((x: any) => <article key={x.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4"><div className="min-w-0"><h2 className="text-[1.1rem]">{x.title}</h2><p className="text-soft"><b className="font-semibold text-sea-deep">{x.code}</b> {x.category}. Deleted {dateTime(x.deletedAt)}. It was: {STATUS[x.was] ?? 'Taken down'}.</p></div><button className="btn btn-line btn-sm" disabled={a.busy} onClick={async () => { const r = await a.run(() => api('POST', `/me/bin/${x.id}/restore`)); if (r) { setOk(`“${x.title}” is back under All listings. Status: ${STATUS[r.status]}.`); l.reload() } }}><RotateCcw size={17} aria-hidden />Restore</button></article>)}
    {l.data.pages > 1 && <div className="flex justify-between py-5"><button className="btn btn-line" disabled={page < 2} onClick={() => setPage(page - 1)}>Newer</button><button className="btn btn-line" disabled={page >= l.data.pages} onClick={() => setPage(page + 1)}>Older</button></div>}</>
}
