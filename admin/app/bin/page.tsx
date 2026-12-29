'use client'
import { useSearchParams } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Act, Head, post, Table } from '@/components/kit'
import { Loading, Note, useLoad, useMe } from '@/components/ui'
import { dateTime, STATUS } from '@/lib/format'
const NAME: Record<string, string> = { listing: 'Listings and jobs', diary: 'HK Diaries', page: 'Pages and posts', banner: 'Banners' }
const BACK: Record<string, string> = { diary: 'It comes back as a draft.', page: 'It comes back as not public.', banner: 'It comes back switched off.' }
export default function P() {
  const { can } = useMe(), url = useSearchParams(), at = url.toString(), [f, setF] = useState<{ type: string; q: string; page: number }>()
  useEffect(() => { setF({ type: url.get('type') ?? '', q: url.get('q') ?? '', page: 1 }) }, [at])
  const l = useLoad<any>(f ? `/admin/bin?page=${f.page}&limit=25${f.type && `&type=${f.type}`}${f.q && `&q=${encodeURIComponent(f.q)}`}` : null), d = l.data
  if (l.error) return <><Head title="Recycle Bin" /><Note kind="error">{l.error}</Note></>; if (!d || !f) return <Loading />
  return <><Head title="Recycle Bin" /><p className="mb-4 max-w-[75ch]">What was deleted waits here with its photos, enquiries and history. Nobody else sees it. It stays until someone deletes it for ever; nothing disappears by itself.</p>
    <div className="mb-4 flex flex-wrap gap-2">{Object.entries(d.counts as Record<string, number>).map(([t, n]) => <button key={t} aria-pressed={d.type === t} className={`btn ${d.type === t ? '' : 'btn-line'}`} onClick={() => setF({ type: t, q: '', page: 1 })}>{NAME[t]} ({n})</button>)}</div>
    <form key={f.q + d.type} className="glass mb-4 flex flex-wrap items-end gap-3 px-5 pb-4 pt-3" onSubmit={(e) => { e.preventDefault(); setF({ type: d.type, q: String(new FormData(e.currentTarget).get('q')), page: 1 }) }}><label><span className="mb-0.5 block text-[.93rem] font-semibold">Search title or ID</span><input name="q" type="search" className="field w-[260px]!" defaultValue={f.q} /></label></form>
    <Table rows={d.items} empty={f.q ? 'Nothing matches.' : 'Nothing here.'} cols={[['ID', (x) => <span className="whitespace-nowrap font-semibold">{x.code}</span>], ['Item', (x) => <><strong>{x.title}</strong><p className="text-soft">{x.about}{x.leads > 0 && `. ${x.leads} ${x.leads === 1 ? 'enquiry' : 'enquiries'}`}</p></>], ['It was', (x) => (x.was ? STATUS[x.was] : 'Not shown')], ['Deleted', (x) => <>{dateTime(x.deletedAt)}{x.deletedBy && <p className="text-soft">by {x.deletedBy}</p>}</>],
      ['', (x) => <span className="flex flex-wrap gap-2"><Act label="Restore" confirm={BACK[x.type] ?? `It returns as it was: ${STATUS[x.was] ?? 'Taken down'}.`} run={() => post('/admin/bin/restore', { type: x.type, id: x.id })} done={l.reload} />{can('bin.delete') && (x.paid ? <span className="max-w-[22ch] text-[.9rem] text-soft">Has payment records, so it is kept.</span> : <Act label="Delete for ever" cls="btn-red" confirm={`“${x.title}” (${x.code}) is erased${x.type === 'listing' ? ' with its photos, enquiries and resumes' : x.type === 'diary' ? ' with its photos and videos' : ''}. This cannot be undone.`} run={() => post('/admin/bin/erase', { type: x.type, id: x.id, confirm: true })} done={l.reload} />)}</span>]]} />
    {d.pages > 1 && <div className="flex items-center gap-4 py-4"><button className="btn btn-line" disabled={f.page < 2} onClick={() => setF({ ...f, page: f.page - 1 })}>Previous</button><span>Page {f.page} of {d.pages}, {d.total} in all</span><button className="btn btn-line" disabled={f.page >= d.pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next</button></div>}</>
}
