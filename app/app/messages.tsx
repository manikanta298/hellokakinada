import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { AppState, FlatList, Pressable, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { AlertsOff } from '@/components/alerts-off'
import { Face, short, Tick, Ticks } from '@/components/chat'
import { Need } from '@/components/need'
import { C, F, T, Wait } from '@/components/ui'
import { useT } from '@/lib/lang'
import { useLoad } from '@/lib/state'
/* One conversation for each member and listing, newest first. */
function M() {
  const say = useT(), l = useLoad<any[]>('/me/chats'), r = useRouter(), i = useSafeAreaInsets(), [q, setQ] = useState(''), w = q.trim().toLowerCase()
  useFocusEffect(useCallback(() => { l.reload(); const t = setInterval(() => { if (AppState.currentState === 'active') l.reload() }, 10_000); return () => clearInterval(t) }, [l.reload]))
  if (!l.data) return <Wait error={l.error} retry={l.reload} />
  const shown = w ? l.data.filter((c) => [c.name, c.listing?.title, c.listing?.code, c.last.text].some((x) => x?.toLowerCase().includes(w))) : l.data
  return <FlatList style={{ backgroundColor: '#fff' }} contentContainerStyle={{ width: '100%', maxWidth: 760, alignSelf: 'center', paddingBottom: 24 + i.bottom }} data={shown} keyExtractor={(c) => `${c.userId}|${c.listing?.id ?? 'none'}`} keyboardShouldPersistTaps="handled"
    ListHeaderComponent={<View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 10 }}><AlertsOff />{l.data.length > 0 && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.salt, borderRadius: 99, paddingHorizontal: 15 }}><MCI name="magnify" size={21} color={C.soft} /><TextInput accessibilityLabel={say('Search conversations')} placeholder={say('Search a name, title or ID')} placeholderTextColor={C.soft} value={q} onChangeText={setQ} style={{ flex: 1, minWidth: 0, minHeight: 46, fontFamily: F.r, fontSize: 14.5, color: C.ink }} /></View>}</View>}
    ListEmptyComponent={<T c={C.soft} style={{ padding: 24, textAlign: 'center' }}>{w ? 'Nothing found.' : 'No messages yet. Choose “Write a message” on a listing to start one.'}</T>}
    renderItem={({ item: c }) => <Pressable accessibilityRole="button" accessibilityLabel={`${c.name}${c.listing ? `, ${c.listing.code} ${c.listing.title}` : ''}${c.unread ? `, ${c.unread} unread` : ''}. ${c.last.text}`} onPress={() => r.push(`/talk/${c.userId}?listing=${c.listing?.id ?? 'none'}`)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 11, borderBottomWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.salt : '#fff' })}><Face name={c.name} photo={c.photo} />
      <View style={{ flex: 1, minWidth: 0 }}><View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}><View style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4 }}><T b numberOfLines={1} style={{ flexShrink: 1 }}>{c.name}</T><Tick on={c.verified} s={15} /></View><T b={!!c.unread} c={c.unread ? C.sea : C.soft} style={{ fontSize: 12, lineHeight: 18 }}>{short(c.last.at)}</T></View><T c={C.soft} numberOfLines={1} style={{ fontSize: 12.5, lineHeight: 18 }}>{c.listing ? <><T b c={C.deep} style={{ fontSize: 12.5, lineHeight: 18 }}>{c.listing.code}</T> {c.listing.title}</> : 'General'}</T>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>{c.last.mine && <Ticks read={c.last.read} got={c.last.delivered} />}<T b={!!c.unread} c={c.unread ? C.ink : C.soft} numberOfLines={1} style={{ flex: 1, fontSize: 14, lineHeight: 21 }}>{c.last.text}</T>{c.unread > 0 && <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: C.sea, alignItems: 'center', justifyContent: 'center' }}><T b c="#fff" style={{ fontSize: 12, lineHeight: 17 }}>{c.unread}</T></View>}</View></View></Pressable>} />
}
export default () => <Need why="Sign in to see your messages."><M /></Need>
