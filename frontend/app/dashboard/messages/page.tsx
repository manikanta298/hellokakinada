'use client'
import { useSearchParams } from 'next/navigation'
import { Suspense, useEffect, useState } from 'react'
import { ChatList, NoChat, Thread, type Chat } from '@/components/chat'
import { Loading, Note, useLoad } from '@/components/ui'
function All() {
  const s = useSearchParams(), who = s.get('with'), l = useLoad<Chat[]>('/me/chats'), [q, setQ] = useState('')
  useEffect(() => { const t = setInterval(() => { if (!document.hidden) l.reload() }, 15_000); return () => clearInterval(t) }, [])
  if (l.error && !l.data) return <Note kind="error">{l.error}</Note>; if (!l.data) return <Loading />
  /* An older link names only the member: their latest conversation opens. */
  const listing = who ? s.get('listing') ?? l.data.find((c) => c.userId === who)?.listing?.id ?? 'none' : ''
  if (!who && !l.data.length) return <><h1>Messages</h1><p className="mt-5">No messages yet. Use “Write a message” on a listing to start one.</p></>
  return <><h1 className={who ? 'max-lg:sr-only' : ''}>Messages</h1><div className="mt-4 overflow-hidden rounded-[22px] border border-line bg-white lg:grid lg:h-[clamp(480px,calc(100vh-235px),820px)] lg:grid-cols-[minmax(270px,340px)_minmax(0,1fr)]">
    <section aria-label="Conversations" className={`min-h-0 flex-col lg:flex lg:border-r lg:border-line ${who ? 'hidden' : 'flex'}`}><ChatList items={l.data} open={who ? `${who}|${listing}` : ''} q={q} setQ={setQ} /></section>
    {who ? <section aria-label="Conversation" className="flex min-h-0 flex-col bg-white max-lg:fixed max-lg:inset-0 max-lg:z-[60] max-lg:h-dvh"><Thread key={`${who}|${listing}`} who={who} listing={listing} onSent={l.reload} /></section> : <div className="max-lg:hidden"><NoChat /></div>}</div></>
}
export default () => <Suspense fallback={<Loading />}><All /></Suspense>
