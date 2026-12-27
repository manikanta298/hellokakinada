'use client'
import { Heart, MessageCircle, MessageSquareText, Phone, Send } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { api, store, visitorKey } from '@/lib/client'
import type { Listing } from '@/lib/types'
import { track } from './analytics'
import { Dialog, Field, Note, useAction, useMe } from './ui'
type Cfg = { popupEnabled: boolean; popupDelaySec: number; popupReappearSec: number; engagedStaySec: number; consentText: string }
function EnquiryForm({ l, type, cfg, onDone }: { l: Listing; type: 'ENQUIRY' | 'POPUP' | 'JOB_APPLICATION'; cfg: Cfg; onDone: () => void }) {
  const { me } = useMe(), a = useAction(), [ok, setOk] = useState(false)
  if (ok) return <><Note kind="ok">Sent. {l.contactName ?? 'The owner'} can now see your number and will contact you.</Note><button className="btn w-full" onClick={onDone}>Done</button></>
  return <form noValidate className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (await a.run(() => api('POST', `/listings/${l.id}/leads`, { type, visitorKey: visitorKey(), name: f.get('name'), phone: f.get('phone'), message: f.get('message') || undefined, consent: f.get('consent') === 'on' }))) { store.set('hk_lead_done', '1'); track('lead_sent', { type, category: l.category.slug }); setOk(true) } }}>
    {a.error && a.error.code !== 'VALIDATION' && <Note kind="error">{a.error.message}</Note>}
    <Field label="Your name" error={a.fields.name}>{(p) => <input {...p} name="name" autoComplete="name" defaultValue={me?.name} />}</Field><Field label="Mobile number" error={a.fields.phone}>{(p) => <input {...p} name="phone" type="tel" inputMode="tel" autoComplete="tel" defaultValue={me?.mobile} />}</Field>
    {type !== 'POPUP' && <Field label={type === 'JOB_APPLICATION' ? 'Your experience, in a few lines' : 'Message (optional)'}>{(p) => <textarea {...p} name="message" maxLength={2000} />}</Field>}
    <label className="flex gap-3 text-[.93rem]"><input type="checkbox" name="consent" className="mt-1 size-5 shrink-0" /><span>{cfg.consentText}{a.fields.consent && <strong className="block text-brick">{a.fields.consent}</strong>}</span></label>
    <button className="btn" disabled={a.busy}>{type === 'JOB_APPLICATION' ? 'Send application' : 'Send enquiry'}</button></form>
}
function WriteTo({ l, onClose }: { l: Listing; onClose: () => void }) { const a = useAction(), router = useRouter(); return <Dialog title={`Write to ${l.owner.name}`} onClose={onClose}><form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => api('POST', '/me/messages', { listingId: l.id, body: new FormData(e.currentTarget).get('body') })); if (r) router.push(`/dashboard/messages/?with=${r.userId}`) }}>{a.error && <Note kind="error">{Object.values(a.fields)[0] ?? a.error.message}</Note>}<Field label="Message" hint="They see your name, but not your number.">{(p) => <textarea {...p} name="body" maxLength={4000} required />}</Field><button className="btn" disabled={a.busy}>Send message</button></form></Dialog> }
export function ListingActions({ l }: { l: Listing }) {
  const { me } = useMe(), router = useRouter(), [cfg, setCfg] = useState<Cfg>(), [open, setOpen] = useState<null | 'ENQUIRY' | 'POPUP' | 'JOB_APPLICATION'>(null), [phone, setPhone] = useState(l.phone), [saved, setSaved] = useState(false), [msg, setMsg] = useState(false), a = useAction(), openRef = useRef(open); openRef.current = open
  useEffect(() => { api<Cfg>('GET', '/leads/config').then(setCfg).catch(() => {}) }, [])
  useEffect(() => { if (me) api<Listing[]>('GET', '/me/favourites').then((f) => setSaved(f.some((x) => x.id === l.id))).catch(() => {}) }, [me, l.id])
  useEffect(() => { api('POST', `/listings/${l.id}/track`, { visitorKey: visitorKey() }).catch(() => {}) }, [l.id])
  useEffect(() => {
    if (!cfg) return; const stay = setTimeout(() => { if (!document.hidden) api('POST', `/listings/${l.id}/track`, { visitorKey: visitorKey(), staySec: cfg.engagedStaySec }).catch(() => {}) }, cfg.engagedStaySec * 1000)
    /* The popup waits its delay, comes back only after the set time once skipped, and never again after it was sent. */
    const last = Number(store.get('hk_popup_at') ?? 0), pop = cfg.popupEnabled && !store.get('hk_lead_done') && Date.now() - last > cfg.popupReappearSec * 1000 ? setTimeout(() => { if (!openRef.current && !document.querySelector('dialog[open]')) { store.set('hk_popup_at', String(Date.now())); setOpen('POPUP') } }, cfg.popupDelaySec * 1000) : undefined
    return () => { clearTimeout(stay); clearTimeout(pop) }
  }, [cfg, l.id])
  const contact = async (type: 'CALL' | 'WHATSAPP') => { const w = type === 'WHATSAPP' ? window.open('', '_blank') : null, r = await a.run(() => api('POST', `/listings/${l.id}/contact`, { type, visitorKey: visitorKey() })); if (!r) return w?.close(); track('contact_opened', { type, category: l.category.slug }); if (w) { w.opener = null; w.location.href = r.url } else setPhone(r.phone) }
  return <div className="grid gap-3">
    {a.error && <Note kind="error">{a.error.message}</Note>}
    <div className="callbar lg:grid lg:gap-3">
      {l.phoneMasked && (phone ? <a className="btn shown" href={`tel:${phone}`}><Phone size={19} aria-hidden className="shrink-0" />Call {phone.replace('+91', '')}</a> : <button className="btn mini" aria-label="Call: show phone number" onClick={() => contact('CALL')} disabled={a.busy}><Phone size={19} aria-hidden className="shrink-0" /><span className="lg:hidden">Call</span><span className="max-lg:hidden">Show phone number</span></button>)}
      {l.hasWhatsapp && <button className="btn mini lg:border-leaf! lg:bg-leaf!" aria-label="WhatsApp: ask on WhatsApp" onClick={() => contact('WHATSAPP')} disabled={a.busy}><MessageCircle size={19} aria-hidden className="shrink-0" /><span className="lg:hidden">WhatsApp</span><span className="max-lg:hidden">Ask on WhatsApp</span></button>}
      <button className="btn btn-line main" disabled={!cfg} onClick={() => setOpen(l.job ? 'JOB_APPLICATION' : 'ENQUIRY')}><Send size={18} aria-hidden className="max-lg:hidden" />{l.job ? 'Apply here' : 'Send an enquiry'}</button></div>
    <button className="btn btn-line" onClick={() => (me ? setMsg(true) : router.push(`/login/?next=/listing/${l.slug}/`))}><MessageSquareText size={18} aria-hidden />Write a message</button>
    <button className="inline-flex items-center gap-2 justify-self-start py-2 font-semibold text-sea hover:underline" aria-pressed={saved} onClick={async () => { if (!me) return router.push(`/login/?next=/listing/${l.slug}/`); if (await a.run(async () => { await api(saved ? 'DELETE' : 'PUT', `/me/favourites/${l.id}`); return true })) setSaved(!saved) }}><Heart size={19} aria-hidden className={`${saved ? 'fill-brick text-brick' : ''}`} />{saved ? 'Saved. Remove it' : 'Save for later'}</button>
    {msg && <WriteTo l={l} onClose={() => setMsg(false)} />}
    {open && cfg && <Dialog title={open === 'POPUP' ? 'Want them to call you?' : open === 'JOB_APPLICATION' ? 'Apply for this job' : 'Send an enquiry'} onClose={() => setOpen(null)}>{open === 'POPUP' && <p className="mb-4">Leave your number and we will pass it to {l.contactName ?? 'the owner'} for this listing only.</p>}<EnquiryForm l={l} type={open} cfg={cfg} onDone={() => setOpen(null)} />{open === 'POPUP' && <button className="link mt-3 py-2" onClick={() => setOpen(null)}>Skip</button>}</Dialog>}
  </div>
}
export function ReviewAndReport({ l }: { l: Listing }) {
  const { me } = useMe(), router = useRouter(), [m, setM] = useState<'review' | 'report'>(), [msg, setMsg] = useState(''), a = useAction()
  return <><div className="flex flex-wrap gap-6"><button className="link py-2" onClick={() => (me ? setM('review') : router.push(`/login/?next=/listing/${l.slug}/`))}>Write a review</button><button className="link py-2" onClick={() => setM('report')}>Report this listing</button></div>{msg && <Note kind="ok">{msg}</Note>}
    {m && <Dialog title={m === 'review' ? 'Write a review' : 'Report this listing'} onClose={() => setM(undefined)}><form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget); if (await a.run(() => m === 'review' ? api('POST', `/listings/${l.id}/reviews`, { rating: Number(f.get('rating')), body: f.get('text') }) : api('POST', `/listings/${l.id}/report`, { reason: f.get('reason'), details: f.get('text') }))) { setMsg(m === 'review' ? 'Thank you. Your review will show once we have checked it.' : 'Thank you. Our staff will look at this listing.'); setM(undefined) } }}>{a.error && <Note kind="error">{a.error.message}</Note>}
      {m === 'review' ? <Field label="Rating">{(p) => <select {...p} name="rating" defaultValue="5">{[[5, 'Excellent'], [4, 'Good'], [3, 'Average'], [2, 'Poor'], [1, 'Very poor']].map(([v, t]) => <option key={v} value={v}>{v}: {t}</option>)}</select>}</Field> : <Field label="What is wrong?">{(p) => <select {...p} name="reason">{['Fraud or scam', 'Wrong information', 'Already sold, rented or filled', 'Offensive', 'Duplicate', 'Other'].map((x) => <option key={x}>{x}</option>)}</select>}</Field>}
      <Field label={m === 'review' ? 'What happened? (optional)' : 'Details (optional)'}>{(p) => <textarea {...p} name="text" maxLength={1000} />}</Field><button className="btn" disabled={a.busy}>{m === 'review' ? 'Send review' : 'Send report'}</button></form></Dialog>}</>
}
