'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Field, Loading, Note, useAction, useLoad } from '@/components/ui'
import { Safety } from '@/components/safety'
import { api } from '@/lib/client'
import { dateTime } from '@/lib/format'
function Talk({ id }: { id: string }) {
  const l = useLoad<any>(`/me/messages/${id}?limit=50`), a = useAction(); if (l.error) return <Note kind="error">{l.error}</Note>; if (!l.data) return <Loading />; const about = l.data.items.find((m: any) => m.listing)?.listing
  return <><p><Link className="link" href="/dashboard/messages/">All messages</Link></p><h1 className="mt-3">{l.data.name}</h1>{about && <p>About <Link className="link" href={`/listing/${about.slug}/`}>{about.title}</Link></p>}
    <ol className="mt-5 grid gap-3">{[...l.data.items].reverse().map((m: any) => <li key={m.id} className={`max-w-[85%] px-4 py-2 ${m.mine ? 'justify-self-end bg-salt' : 'justify-self-start border border-line'}`}><p className="whitespace-pre-line break-words">{m.body}</p><p className="text-[.85rem] text-soft">{m.mine ? 'You' : l.data.name}, {dateTime(m.createdAt)}</p></li>)}</ol>
    <form className="mt-5 grid gap-3" onSubmit={async (e) => { e.preventDefault(); const f = e.currentTarget, body = new FormData(f).get('body'); if (await a.run(() => api('POST', '/me/messages', { userId: id, body }))) { f.reset(); l.reload() } }}>{a.error && <Note kind="error">{Object.values(a.fields)[0] ?? a.error.message}</Note>}<Field label="Your answer">{(p) => <textarea {...p} name="body" maxLength={4000} required />}</Field><button className="btn justify-self-start" disabled={a.busy}>Send</button></form><Safety who={id} name={l.data.name} back={`/dashboard/messages/?with=${id}`} /></>
}
function All() { const w = useSearchParams().get('with'), l = useLoad<any[]>(w ? null : '/me/messages'); if (w) return <Talk id={w} />; if (l.error) return <Note kind="error">{l.error}</Note>; if (!l.data) return <Loading />
  return <><h1>Messages</h1>{!l.data.length && <p className="mt-5">No messages yet. Use “Write a message” on a listing to start one.</p>}{l.data.map((t) => <Link key={t.userId} href={`/dashboard/messages/?with=${t.userId}`} className="block border-b border-line py-4 hover:bg-salt"><span className="flex flex-wrap items-baseline justify-between gap-2"><strong className="text-[1.1rem]">{t.name}{t.unread > 0 && <span className="ml-2 rounded-full bg-turmeric px-2 text-[.85rem]">{t.unread} new</span>}</strong><span className="text-soft">{dateTime(t.last.at)}</span></span>{t.listing && <span className="block text-soft">{t.listing.title}</span>}<span className="block truncate">{t.last.mine && 'You: '}{t.last.body}</span></Link>)}</> }
export default () => <Suspense fallback={<Loading />}><All /></Suspense>
