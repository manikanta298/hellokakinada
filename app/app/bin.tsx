import { useState } from 'react'
import { View } from 'react-native'
import { Need } from '@/components/need'
import { Btn, C, Note, Page, Rule, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { dateTime, STATUS } from '@/lib/format'
import { useAction, useLoad } from '@/lib/state'
function B() {
  const [page, setPage] = useState(1), l = useLoad(`/me/bin?page=${page}`), a = useAction(), [ok, setOk] = useState(''); if (!l.data) return <Wait error={l.error} retry={l.reload} />
  return <Page><T c={C.soft}>Listings you deleted. Visitors cannot see them. Their enquiries and messages are kept.</T>{ok ? <Note kind="ok">{ok}</Note> : null}{a.error && <Note kind="error">{a.error.message}</Note>}{!l.data.total && <T>The bin is empty.</T>}
    {l.data.items.map((x: any) => <Rule key={x.id}><View style={{ gap: 6 }}><T raw v="h3">{x.title}</T><T v="s" c={C.soft}><T v="s" b c={C.deep}>{x.code}</T> {x.category}. Deleted {dateTime(x.deletedAt)}. It was: {STATUS[x.was] ?? 'Taken down'}.</T><Btn small kind="line" icon="restore" label="Restore" disabled={a.busy} style={{ alignSelf: 'flex-start' }} onPress={async () => { const r = await a.run(() => api('POST', `/me/bin/${x.id}/restore`)); if (r) { setOk(`“${x.title}” is back under My listings. Status: ${STATUS[r.status]}.`); l.reload() } }} /></View></Rule>)}
    {l.data.pages > 1 && <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Btn small kind="line" label="Newer" disabled={page < 2} onPress={() => setPage(page - 1)} /><Btn small kind="line" label="Older" disabled={page >= l.data.pages} onPress={() => setPage(page + 1)} /></View>}</Page>
}
export default () => <Need why="Sign in to see your recycle bin."><B /></Need>
