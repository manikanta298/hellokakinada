'use client'
import Link from 'next/link'
import { useEffect } from 'react'
import { Loading, Note, useLoad, useMe } from '@/components/ui'
import { api } from '@/lib/client'
import { dateTime } from '@/lib/format'
export default function P() { const l = useLoad<any[]>('/me/notifications'), { refresh } = useMe(); useEffect(() => { const t = setInterval(() => { if (!document.hidden) l.reload() }, 10_000); return () => clearInterval(t) }, []); useEffect(() => { if (l.data?.some((n) => !n.readAt)) api('POST', '/me/notifications/read', {}).then(refresh).catch(() => {}) }, [l.data, refresh]); return <><h1>Notifications</h1>{l.error ? <Note kind="error">{l.error}</Note> : !l.data ? <Loading /> : l.data.length ? l.data.map((n) => <article key={n.id} className={`border-b border-line py-3 ${n.readAt ? '' : 'border-l-[5px] border-l-turmeric pl-3'}`}><h2 className="text-[1.05rem]">{n.link ? <Link className="hover:underline" href={n.link}>{n.title}</Link> : n.title}</h2><p>{n.body}</p><p className="text-[.93rem] text-soft">{dateTime(n.createdAt)}</p></article>) : <p className="mt-5">Approvals, enquiries and payments will show up here.</p>}</> }
