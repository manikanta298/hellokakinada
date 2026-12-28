import { Stack, useLocalSearchParams, useRouter } from 'expo-router'
import { useEffect, useState } from 'react'
import { AppState, View } from 'react-native'
import { Safety } from '@/components/safety'
import { Need } from '@/components/need'
import { Btn, C, Input, Link, Note, Page, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { dateTime } from '@/lib/format'
import { useAction, useLoad } from '@/lib/state'
function K() { const { id } = useLocalSearchParams<{ id: string }>(), l = useLoad(`/me/messages/${id}?limit=50`), a = useAction(), r = useRouter(), [text, setText] = useState(''); useEffect(() => { const t = setInterval(() => { if (AppState.currentState === 'active') l.reload() }, 20_000); return () => clearInterval(t) }, [l.reload]); if (!l.data) return <Wait error={l.error} retry={l.reload} />; const about = l.data.items.find((m: any) => m.listing)?.listing
  return <Page><Stack.Screen options={{ title: l.data.name }} />{about && <Link label={about.title} onPress={() => r.push(`/listing/${about.slug}`)} />}{[...l.data.items].reverse().map((m: any) => <View key={m.id} style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '86%', padding: 10, backgroundColor: m.mine ? C.salt : '#fff', borderWidth: m.mine ? 0 : 1, borderColor: C.line }}><T>{m.body}</T><T v="s" c={C.soft}>{dateTime(m.createdAt)}</T></View>)}{a.error && <Note kind="error">{Object.values(a.fields)[0] ?? a.error.message}</Note>}<Input label="Your answer" multiline value={text} onChangeText={setText} maxLength={4000} /><Btn label="Send" busy={a.busy} disabled={!text.trim()} onPress={async () => { if (await a.run(() => api('POST', '/me/messages', { userId: id, body: text }))) { setText(''); l.reload() } }} /><Safety who={id} name={l.data.name} blocked={l.data.blocked} onChange={l.reload} /></Page> }
export default () => <Need why="Sign in to see your messages."><K /></Need>
