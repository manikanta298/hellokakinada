'use client'
import { useState } from 'react'
import { Act, FormDialog, Head, List, post } from '@/components/kit'
import { useMe } from '@/components/ui'
import { dateTime } from '@/lib/format'
export default function P() {
  const { can } = useMe(), [no, setNo] = useState<{ c: any; r: () => void }>()
  return <><Head title="Shop claims" /><p className="mb-4 max-w-[75ch]">Members who say that a listing we added is their business. Call the number on the listing before you approve: the listing and its enquiries then belong to them.</p>
    <List path="/admin/claims" filters={[{ key: 'status', label: 'Show', options: [['', 'Waiting'], ['APPROVED', 'Given'], ['REJECTED', 'Refused']] }]} empty="Nobody is waiting." cols={(r) => [['Listing', (x) => <>{x.listing.title}<br /><span className="text-soft">{x.listing.phone ?? 'No number on the listing'}</span></>], ['Member', (x) => <>{x.user.name}<br /><span className="text-soft">{x.user.mobile}</span>{x.sameNumber && <span className="tag ml-2">Same number</span>}</>], ['What they say', (x) => <p className="max-w-[46ch] whitespace-pre-line">{x.note}{x.reason && <><br /><strong>Refused:</strong> {x.reason}</>}</p>], ['When', (x) => dateTime(x.createdAt)], ['', (x) => x.status === 'PENDING' && can('listings.moderate') && <div className="flex gap-2"><Act label="Approve" cls="btn-ok" confirm={`Give “${x.listing.title}” to ${x.user.name}? They can then change it and see its enquiries.`} run={() => post(`/admin/claims/${x.id}`, { action: 'approve' })} done={r} /><button className="btn btn-red" onClick={() => setNo({ c: x, r })}>Reject</button></div>]]} />
    {no && <FormDialog title="Refuse this claim" save="Refuse" fields={[{ k: 'reason', l: 'Reason, shown to the member', t: 'area' }]} onClose={() => setNo(undefined)} onSave={async (v) => { await post(`/admin/claims/${no.c.id}`, { action: 'reject', reason: v.reason }); no.r(); setNo(undefined) }} />}</>
}
