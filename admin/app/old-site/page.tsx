'use client'
import { useEffect } from 'react'
import { Act, Head, post, Table } from '@/components/kit'
import { Loading, Note, useLoad } from '@/components/ui'
import { dateTime } from '@/lib/format'
const TYPES: Record<string, string> = { hp_listing: 'Listings', hp_vendor: 'Member profiles', page: 'Pages', post: 'Blog posts', attachment: 'Photos and files', hp_listing_package: 'Listing packages', shop_order: 'Old orders' }
const total = (rows: any[], t: string) => rows.filter((x) => x.t === t && !['auto-draft', 'trash'].includes(x.s)).reduce((n, x) => n + Number(x.c), 0)
export default function P() {
  const l = useLoad<any>('/admin/old-site'), s = l.data?.state, running = s?.status === 'running'
  useEffect(() => { if (!running) return; const t = setInterval(l.reload, 4000); return () => clearInterval(t) }, [running]) // eslint-disable-line react-hooks/exhaustive-deps
  if (l.error) return <Note kind="error">{l.error}</Note>; if (!l.data) return <Loading />
  const { configured, look, report } = l.data, go = (doing: string) => () => post('/admin/old-site', { doing })
  return <><Head title="Old website" /><p className="mb-4 max-w-[75ch]">Copies members, listings, photos, pages, blog posts and reviews from the WordPress site into this one. The old site is only read, never changed. You can run it again at any time: what is already here is not copied twice.</p>
    {!configured && <Note>Not set up yet. On the server, set WP_ROOT to the folder of the WordPress site, then restart the API.</Note>}
    {s && <Note kind={['failed', 'stopped'].includes(s.status) ? 'error' : s.status === 'done' ? 'ok' : 'info'}>{running ? `${s.doing === 'look' ? 'Looking at the old site' : 'Copying'}${s.step ? `: ${s.step}` : ''}${s.total ? `, ${s.done} of ${s.total}` : ''}…` : s.status === 'done' ? `${s.doing === 'look' ? 'Finished looking' : 'Finished copying'} on ${dateTime(s.at)}.` : s.status === 'stopped' ? 'It was cut off before the end. Start it again and it carries on from there.' : `It could not finish. ${s.error}`}</Note>}
    {configured && !running && <div className="mb-6 flex flex-wrap gap-3"><Act label="Count what is there" run={go('look')} done={l.reload} />{look && <Act label="Import everything" run={go('import')} done={l.reload} confirm="Copy everything from the old website into this one?" />}</div>}
    {report && <section className="mb-8"><h2 className="mb-3">What was copied</h2><Table cols={[['What', (x) => x.what], ['On the old site', (x) => x.source], ['Copied', (x) => x.imported], ['Left out on purpose', (x) => x.skipped]]} rows={Object.entries<any>(report.counts).map(([what, x]) => ({ id: what, what: what.charAt(0).toUpperCase() + what.slice(1), ...x }))} />
      {!!report.issues.length && <details className="panel mt-4"><summary className="cursor-pointer font-semibold">{report.issues.length} things to check</summary><ul className="mt-3 list-disc pl-5">{report.issues.map((x: string, i: number) => <li key={i} className="break-words">{x}</li>)}</ul></details>}<p className="mt-4 text-soft">Not kept in that database, so not copied: {report.notInThisDatabase.join(', ').toLowerCase()}.</p></section>}
    {look && <section><h2 className="mb-3">What the old site holds</h2><Table cols={[['What', (x) => TYPES[x.t]], ['How many, drafts included', (x) => x.n]]} rows={Object.keys(TYPES).map((t) => ({ id: t, t, n: total(look.posts, t) })).filter((x) => x.n)} /></section>}</>
}
