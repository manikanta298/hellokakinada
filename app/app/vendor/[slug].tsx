import { Stack, useLocalSearchParams } from 'expo-router'
import { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, FlatList, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Face, Tick } from '@/components/face'
import { ListingRow } from '@/components/row'
import { Safety } from '@/components/safety'
import { C, Note, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { date } from '@/lib/format'
import { useApp, useLoad } from '@/lib/state'
/* A member's page: the picture, the name and everything they have posted. */
export default function Member() {
  const { slug } = useLocalSearchParams<{ slug: string }>(), { me } = useApp(), i = useSafeAreaInsets(), { data: v, error, reload } = useLoad(`/vendors/${encodeURIComponent(slug)}`), [d, setD] = useState<any>(), [busy, setBusy] = useState(false), [bad, setBad] = useState('')
  const load = useCallback(async (page: number) => { setBusy(true); setBad(''); try { const r = await api('GET', `/listings?owner=${encodeURIComponent(slug)}&page=${page}`); setD((o: any) => (page > 1 && o ? { ...r, items: [...o.items, ...r.items.filter((x: any) => !o.items.some((y: any) => y.id === x.id))] } : r)) } catch (e: any) { setBad(e.message) } finally { setBusy(false) } }, [slug]); useEffect(() => { load(1) }, [load])
  if (!v) return <Wait error={error} retry={reload} />
  return <><Stack.Screen options={{ title: '' }} /><FlatList style={{ backgroundColor: '#fff' }} contentContainerStyle={{ width: '100%', maxWidth: 760, alignSelf: 'center', padding: 16, paddingBottom: 28 + i.bottom }} data={d?.items ?? []} keyExtractor={(x: any) => x.id} renderItem={({ item }) => <ListingRow l={item} />} onEndReachedThreshold={0.4} onEndReached={() => { if (!busy && !bad && d?.page < d?.pages) load(d.page + 1) }}
    ListHeaderComponent={<View style={{ gap: 14 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}><Face name={v.name} photo={v.photo} s={92} /><View style={{ flex: 1, minWidth: 0 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><T v="h2" style={{ flexShrink: 1 }}>{v.name}</T><Tick on={v.verified} s={21} /></View><T><T b>{v.posts}</T> {v.posts === 1 ? 'post' : 'posts'}</T><T v="s" c={C.soft}>Member since {date(v.memberSince)}</T></View></View>{v.bio ? <T raw>{v.bio}</T> : null}{bad ? <Note kind="error">{bad}</Note> : null}</View>}
    ListEmptyComponent={d ? <T c={C.soft} style={{ textAlign: 'center', padding: 32 }}>No posts at the moment.</T> : undefined}
    ListFooterComponent={<View style={{ paddingTop: 22 }}>{busy && <ActivityIndicator color={C.sea} />}{me && me.slug !== v.slug && <Safety who={v.slug} name={v.name} />}</View>} /></>
}
