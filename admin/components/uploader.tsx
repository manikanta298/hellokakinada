'use client'
import { ArrowLeft, ArrowRight, Film, ImagePlus, RefreshCw, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApiFail, upload } from '@/lib/client'
import { Note } from './ui'
/* Chooses, sends and arranges photos and videos. The website and the admin panel each keep a copy: change both together. */
export type Shot = { key: string; kind: 'image' | 'video'; id?: string; src?: string; name: string; pct?: number; error?: string }
type Limits = { photos: number; videos: number; photoMb: number; videoMb: number }
export const shots = (images: any[] = [], clips: any[] = []): Shot[] => [...images.map((x) => ({ key: x.id, id: x.id, kind: 'image' as const, src: x.thumb ?? x.url, name: 'Photo' })), ...clips.map((x) => ({ key: x.id, id: x.id, kind: 'video' as const, src: x.url, name: 'Video' }))]
export const ids = (s: Shot[], kind?: 'image' | 'video') => s.filter((x) => x.id && (!kind || x.kind === kind)).map((x) => x.id!)
export const sending = (s: Shot[]) => s.some((x) => x.pct != null)
const PHOTO = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'], VIDEO = ['mp4', 'mov'], many = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`
const kindOf = (f: File) => { const e = f.name.split('.').pop()!.toLowerCase(); return PHOTO.includes(e) ? 'image' : VIDEO.includes(e) ? 'video' : null }
export function Uploader({ value, onChange, limits: L, path = '/media', error }: { value: Shot[]; onChange: (f: (s: Shot[]) => Shot[]) => void; limits: Limits; path?: string; error?: string }) {
  const [notes, setNotes] = useState<string[]>([]), queue = useRef<{ key: string; file: File }[]>([]), running = useRef(0), pick = useRef<HTMLInputElement>(null), swap = useRef<string>(undefined), alive = useRef(true), urls = useRef<string[]>([])
  useEffect(() => { alive.current = true; return () => { alive.current = false; urls.current.forEach((u) => URL.revokeObjectURL(u)) } }, [])
  const put = (key: string, x: Partial<Shot>) => alive.current && onChange((s) => s.map((y) => (y.key === key ? { ...y, ...x } : y)))
  /* Two at a time: quicker than one by one, and kind to a slow phone connection. */
  const pump = () => { while (running.current < 2 && queue.current.length) { const { key, file } = queue.current.shift()!; running.current++; upload(path, file, (pct) => put(key, { pct })).then((r) => { put(key, { id: r.id, pct: undefined, ...(r.thumb && { src: r.thumb }) }); if (r.note) setNotes((n) => [...n, `${file.name}: ${r.note}`]) }).catch((e: ApiFail) => put(key, { pct: undefined, error: e.message })).finally(() => { running.current--; pump() }) } }
  const add = (files: File[]) => {
    const say: string[] = [], old = swap.current, was = value.find((x) => x.key === old), room = { image: L.photos - value.filter((x) => x.kind === 'image').length + (was?.kind === 'image' ? 1 : 0), video: L.videos - value.filter((x) => x.kind === 'video').length + (was?.kind === 'video' ? 1 : 0) }, over = { image: 0, video: 0 }, fresh: Shot[] = []; swap.current = undefined
    for (const file of old ? files.slice(0, 1) : files) {
      const kind = kindOf(file), mb = kind === 'video' ? L.videoMb : L.photoMb
      if (!kind) { say.push(`“${file.name}” was not added. ${L.videos ? 'Use JPG, PNG or HEIC photos, or MP4 or MOV videos.' : 'Use JPG, PNG or HEIC photos.'}`); continue }
      if (file.size > mb * 1024 * 1024) { say.push(`“${file.name}” is larger than ${mb} MB.`); continue }
      if (room[kind] < 1) { over[kind]++; continue } room[kind]--
      const key = crypto.randomUUID(), e = file.name.split('.').pop()!.toLowerCase(), src = ['heic', 'heif'].includes(e) ? undefined : URL.createObjectURL(file); if (src) urls.current.push(src); fresh.push({ key, kind, src, name: file.name, pct: 0 }); queue.current.push({ key, file })
    }
    if (over.image) say.push(`This plan allows ${many(L.photos, 'photo')}. ${over.image} more ${over.image === 1 ? 'was' : 'were'} not added.`); if (over.video) say.push(L.videos ? `This plan allows ${many(L.videos, 'video')}. ${over.video} more ${over.video === 1 ? 'was' : 'were'} not added.` : 'Videos come with a paid plan.')
    setNotes(say); if (!fresh.length) return; onChange((s) => (old && s.some((x) => x.key === old) ? s.map((x) => (x.key === old ? fresh[0] : x)) : [...s, ...fresh])); pump()
  }
  const drop = (key: string) => { queue.current = queue.current.filter((x) => x.key !== key); onChange((s) => s.filter((x) => x.key !== key)) }, move = (n: number, by: number) => onChange((s) => { const o = [...s]; [o[n], o[n + by]] = [o[n + by], o[n]]; return o })
  const full = value.filter((x) => x.kind === 'image').length >= L.photos && value.filter((x) => x.kind === 'video').length >= L.videos, small = 'grid size-9 place-items-center rounded-lg bg-white text-ink border border-line disabled:opacity-35', types = [...PHOTO, ...(L.videos ? VIDEO : [])].map((x) => '.' + x).join(',') + ',image/jpeg,image/png,image/heic' + (L.videos ? ',video/mp4,video/quicktime' : '')
  let p = 0, v = 0
  return <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add([...e.dataTransfer.files]) }}><p className="mb-1 font-semibold">{L.videos ? 'Photos and videos' : 'Photos'}</p>
    <p className="text-[.93rem] text-soft">Choose several at once. Up to {many(L.photos, 'photo')}{L.videos ? ` and ${many(L.videos, 'video')}` : ''}. JPG, PNG or HEIC, {L.photoMb} MB each{L.videos ? `. MP4 or MOV, ${L.videoMb} MB each` : ''}. The first photo is the cover.</p>
    {(error || notes.length > 0) && <Note kind="error">{[error, ...notes].filter(Boolean).map((x) => <p key={x}>{x}</p>)}</Note>}
    <input ref={pick} type="file" multiple accept={types} className="sr-only" aria-label={L.videos ? 'Add photos or videos' : 'Add photos'} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) add(f) }} />
    <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">{value.map((x, n) => { const label = x.kind === 'image' ? `Photo ${++p}` : `Video ${++v}`; return <li key={x.key} className={`overflow-hidden rounded-2xl border bg-white ${x.error ? 'border-brick' : 'border-line'}`}>
      <div className="relative grid aspect-[4/3] place-items-center bg-salt">{x.src && x.kind === 'image' ? <img src={x.src} alt={label} className="absolute inset-0 size-full object-contain" /> : x.src ? <video src={x.src + '#t=0.1'} preload="metadata" muted playsInline aria-label={label} className="absolute inset-0 size-full object-contain" /> : <span className="px-2 text-center text-[.8rem] text-soft">{x.name}</span>}{x.kind === 'video' && <span className="absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-ink/70 text-white"><Film size={15} aria-hidden /></span>}
        {x.pct != null && <div className="absolute inset-x-0 bottom-0 bg-white/90 px-2 py-1.5"><div role="progressbar" aria-label={`Uploading ${label}`} aria-valuenow={x.pct} aria-valuemin={0} aria-valuemax={100} className="h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full bg-sea transition-[width]" style={{ width: `${x.pct}%` }} /></div><p className="mt-0.5 text-[.75rem]">{x.pct < 100 ? `${x.pct}%` : 'Checking…'}</p></div>}</div>
      {x.error && <p role="alert" className="px-2 pt-2 text-[.82rem] font-semibold text-brick">{x.error}</p>}
      <div className="flex justify-between gap-1 p-1.5"><button type="button" className={small} disabled={!n} aria-label={`Move ${label} earlier`} onClick={() => move(n, -1)}><ArrowLeft size={17} aria-hidden /></button><button type="button" className={small} disabled={n === value.length - 1} aria-label={`Move ${label} later`} onClick={() => move(n, 1)}><ArrowRight size={17} aria-hidden /></button><button type="button" className={small} aria-label={`Replace ${label}`} onClick={() => { swap.current = x.key; pick.current?.click() }}><RefreshCw size={16} aria-hidden /></button><button type="button" className={small} aria-label={`Remove ${label}`} onClick={() => drop(x.key)}><X size={18} aria-hidden /></button></div></li> })}</ul>
    {!full && <button type="button" className="btn btn-line mt-3" onClick={() => { swap.current = undefined; pick.current?.click() }}><ImagePlus size={20} aria-hidden />{L.videos ? 'Add photos or videos' : 'Add photos'}</button>}</div>
}
