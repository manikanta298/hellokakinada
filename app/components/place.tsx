import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useState } from 'react'
import { FlatList, Linking, Modal, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { api } from '@/lib/api'
import { useT } from '@/lib/lang'
import { setPlace, usePlace, whereAmI } from '@/lib/place'
import { useApp } from '@/lib/state'
import { Btn, C, Input, Link, Note, T } from './ui'
/* The sheet where someone says which town is theirs: with one press from the phone, or from the list. */
export function PlaceSheet({ open, close }: { open: boolean; close: () => void }) {
  const { me, meta, refresh } = useApp(), now = usePlace(), say = useT(), i = useSafeAreaInsets(), [q, setQ] = useState(''), [busy, setBusy] = useState(false), [bad, setBad] = useState<{ t: string; s?: boolean }>(), all: any[] = meta?.locations ?? [], w = q.trim().toLowerCase(), towns = all.filter((l) => ['MANDAL', 'LOCALITY'].includes(l.type) && l.slug !== 'other' && `${l.name} ${say(l.name)}`.toLowerCase().includes(w))
  const shut = () => { setQ(''); setBad(undefined); close() }, pick = (slug: string) => { setPlace(slug); const l = all.find((x) => x.slug === slug); if (me && l) api('PATCH', '/me', { locationId: l.id }).then(refresh).catch(() => {}); shut() }
  const here = async () => { setBusy(true); setBad(undefined); const r = await whereAmI(all); setBusy(false); if (r.slug) pick(r.slug); else setBad({ t: r.why!, s: r.settings }) }
  return <Modal visible={open} animationType="slide" onRequestClose={shut}><View style={{ flex: 1, backgroundColor: '#fff', paddingTop: i.top + 8 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16 }}><T v="h2">Your place</T><Link label="Close" onPress={shut} /></View>
    <FlatList keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingTop: 4, paddingBottom: 24 + i.bottom }} data={towns} keyExtractor={(l) => l.id} ListEmptyComponent={<T c={C.soft} style={{ paddingVertical: 14 }}>Nothing found.</T>}
      ListHeaderComponent={<View style={{ gap: 12, marginBottom: 6 }}><T>Jobs, homes, shops and services near you are shown first. You still see everything.</T>{bad && <Note>{bad.t}</Note>}{bad?.s && <Btn kind="line" small label="Open phone settings" onPress={() => { Linking.openSettings().catch(() => {}) }} />}<Btn icon="crosshairs-gps" label="Use my location" busy={busy} onPress={here} /><T v="s" c={C.soft}>We only keep the name of the town, never where you are.</T><Input label="Search your town" value={q} onChangeText={setQ} />{now && !q ? <Link label="All areas, no order by place" onPress={() => pick('')} /> : null}</View>}
      renderItem={({ item: l }) => <Pressable accessibilityRole="button" accessibilityState={{ selected: l.slug === now }} onPress={() => pick(l.slug)} style={({ pressed }) => ({ minHeight: 50, justifyContent: 'center', borderBottomWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.salt : '#fff' })}><T b={l.slug === now} c={l.slug === now ? C.sea : C.ink}>{l.name}</T></Pressable>} /></View></Modal>
}
/* The small line with the pin: on Home in white, above the results in blue. */
export function PlaceLine({ light, empty }: { light?: boolean; empty: string }) {
  const now = usePlace(), { meta } = useApp(), [open, setOpen] = useState(false), cur = meta?.locations.find((l: any) => l.slug === now), c = light ? '#e4f1fc' : C.sea
  return <><Pressable accessibilityRole="button" accessibilityHint="Your place" hitSlop={10} onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, alignSelf: 'flex-start', maxWidth: '100%', minHeight: light ? 24 : 40 }}><MCI name="map-marker-outline" size={light ? 15 : 19} color={c} /><T v={light ? 's' : 'p'} b={!light} c={c} numberOfLines={1} style={{ flexShrink: 1 }}>{cur ? `Near ${cur.name}` : empty}</T><MCI name="chevron-down" size={light ? 16 : 20} color={c} /></Pressable><PlaceSheet open={open} close={() => setOpen(false)} /></>
}
/* Shown once on Home, before anything is asked. */
export function PlaceAsk() {
  const now = usePlace(), { meta } = useApp(), [open, setOpen] = useState(false); if (!meta || now !== undefined) return null
  return <View style={{ margin: 16, marginBottom: 0, marginTop: 20, backgroundColor: C.salt, borderRadius: 22, padding: 15, gap: 10 }}><View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><MCI name="map-marker-radius-outline" size={26} color={C.sea} /><View style={{ flex: 1 }}><T b>See what is near you first</T><T v="s" c={C.soft}>Choose your town, or let the phone find it.</T></View></View><View style={{ flexDirection: 'row', gap: 10 }}><Btn small label="Choose" onPress={() => setOpen(true)} style={{ flex: 1 }} /><Btn small kind="line" label="Not now" onPress={() => setPlace('')} style={{ flex: 1 }} /></View><PlaceSheet open={open} close={() => setOpen(false)} /></View>
}
