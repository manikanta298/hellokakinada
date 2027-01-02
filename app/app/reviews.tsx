import { useState } from 'react'
import { Need } from '@/components/need'
import { Btn, C, Input, Link, Note, Page, Rule, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { date } from '@/lib/format'
import { useAction, useLoad } from '@/lib/state'
function R() { const l = useLoad('/me/reviews?limit=50'), a = useAction(), [e, setE] = useState<{ id: string; t: string }>(); if (!l.data) return <Wait error={l.error} retry={l.reload} />; return <Page>{a.error && <Note kind="error">{a.error.message}</Note>}{!l.data.total && <T>Your listings have no reviews yet.</T>}{l.data.items.map((r: any) => <Rule key={r.id}><T v="h3">{r.rating} out of 5 from {r.name}</T><T v="s" c={C.soft}>{r.listing.title}, {date(r.createdAt)}</T><T raw>{r.body}</T>{e?.id === r.id ? <><Input label="Your answer, for everyone to read" multiline value={e!.t} onChangeText={(t) => setE({ id: r.id, t })} /><Btn small label="Save answer" busy={a.busy} style={{ marginTop: 8 }} onPress={async () => { await a.run(() => api('PUT', `/me/reviews/${r.id}/reply`, { reply: e!.t })); setE(undefined); l.reload() }} /></> : <>{r.reply ? <T>Your answer: {r.reply}</T> : null}<Link label={r.reply ? 'Change answer' : 'Answer'} onPress={() => setE({ id: r.id, t: r.reply ?? '' })} /></>}</Rule>)}</Page> }
export default () => <Need why="Sign in to see reviews of your listings."><R /></Need>
