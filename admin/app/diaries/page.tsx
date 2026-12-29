'use client'
import { useState } from 'react'
import { Ic } from '@/components/icons'
import { Act, Head, List, post, put, Tag } from '@/components/kit'
import { Dialog, Field, Loading, Note, useAction, useLoad } from '@/components/ui'
import { ids, sending, Uploader, type Shot } from '@/components/uploader'
import { api } from '@/lib/client'
import { dateTime } from '@/lib/format'
const shot = (m: any): Shot => ({ key: m.id, id: m.id, kind: m.kind, src: m.thumb ?? m.url, name: m.kind === 'video' ? 'Video' : 'Photo' })
function Post({ p, onClose, onSaved }: { p: any; onClose: () => void; onSaved: () => void }) {
  const [files, setFiles] = useState<Shot[]>(() => (p.media ?? []).map(shot)), a = useAction(), meta = useLoad<any>('/meta'), up = meta.data?.uploads
  return <Dialog wide title={p.id ? 'Edit post' : 'New post'} onClose={onClose}>{meta.error ? <Note kind="error">{meta.error}</Note> : !up ? <Loading /> : <form noValidate className="grid gap-5" onSubmit={async (e) => { e.preventDefault(); const f = new FormData(e.currentTarget), to = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value, body = { title: f.get('title'), caption: f.get('caption'), featured: f.get('featured') === 'on', published: to === 'publish', mediaIds: ids(files) }; if (await a.run(() => (p.id ? put(`/admin/diaries/${p.id}`, body) : post('/admin/diaries', body)))) { onSaved(); onClose() } }}>
    {a.error && <Note kind="error">{a.error.code === 'VALIDATION' ? 'Some details need attention. They are marked below.' : a.error.message}</Note>}
    <Uploader path="/admin/media" value={files} onChange={setFiles} limits={{ photos: 20, videos: 5, photoMb: up.photoMb, videoMb: up.videoMb }} error={a.fields.mediaIds} />
    <Field label="Title" error={a.fields.title}>{(x) => <input {...x} name="title" maxLength={150} defaultValue={p.title ?? ''} />}</Field><Field label="Caption (optional)" error={a.fields.caption}>{(x) => <textarea {...x} name="caption" rows={4} maxLength={3000} defaultValue={p.caption ?? ''} />}</Field>
    <label className="flex items-center gap-3"><input type="checkbox" className="size-5" name="featured" defaultChecked={!!p.featured} />Featured: show it first</label>
    {sending(files) && <p role="status">Files are still uploading. You can post when they are done.</p>}<div className="flex flex-wrap gap-3 border-t border-line pt-4"><button className="btn btn-ok" value="publish" disabled={a.busy || sending(files)}>{p.published ? 'Save changes' : 'Publish now'}</button><button className="btn btn-line" value="draft" disabled={a.busy || sending(files)}>{p.published ? 'Save and take down' : 'Save as draft'}</button></div></form>}</Dialog>
}
export default function P() {
  const [open, setOpen] = useState<any>(), [n, bump] = useState(0)
  return <><Head title="HK Diaries"><button className="btn" onClick={() => setOpen({})}><Ic l="Add a post" />New post</button></Head><p className="mb-4 max-w-[75ch]">Photos and videos from Kakinada, shown under Diaries on the website and in the app. Only staff can post. Visitors who want their video here are asked to email you at the support email in Settings.</p>
    <List key={n} path="/admin/diaries" empty="No posts yet. Add the first photo or video." filters={[{ key: 'published', label: 'Show', options: [['', 'All'], ['1', 'Published'], ['0', 'Drafts']] }, { key: 'q', label: 'Search title, ID or caption' }]} cols={(reload) => [
      ['', (p) => { const m = p.media[0]; return m ? m.kind === 'image' ? <img src={m.thumb} alt="" className="h-[60px] w-[80px] rounded-lg object-cover" /> : <video src={m.url + '#t=0.1'} preload="metadata" muted className="h-[60px] w-[80px] rounded-lg bg-ink object-cover" /> : null }],
      ['Post', (p) => <><button className="link text-left font-semibold" onClick={() => setOpen(p)}>{p.title}</button><p className="text-soft"><b className="font-semibold text-ink">{p.code}</b> {p.media.length} {p.media.length === 1 ? 'file' : 'files'}</p></>], ['Status', (p) => <span className="flex flex-wrap gap-1"><Tag s={p.published ? 'PUBLISHED' : 'DRAFT'} t={p.published ? 'Live' : 'Draft'} />{p.featured && <span className="tag">Featured</span>}</span>], ['Views', (p) => p.views], ['Likes', (p) => p.likes], ['Posted', (p) => (p.publishedAt ? dateTime(p.publishedAt) : 'Not yet')],
      ['', (p) => <span className="flex flex-wrap gap-2"><Act label={p.published ? 'Take down' : 'Publish'} run={() => api('PATCH', `/admin/diaries/${p.id}`, { published: !p.published })} done={reload} /><Act label={p.featured ? 'Stop featuring' : 'Feature'} run={() => api('PATCH', `/admin/diaries/${p.id}`, { featured: !p.featured })} done={reload} /><Act label="Move to Recycle Bin" cls="btn-red" confirm="The post is no longer shown. Its photos and videos are kept, and you can restore it from the Recycle Bin." run={() => api('DELETE', `/admin/diaries/${p.id}`)} done={reload} /></span>]]} />
    {open && <Post p={open} onClose={() => setOpen(undefined)} onSaved={() => bump(n + 1)} />}</>
}
