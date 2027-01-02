import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useRouter } from 'expo-router'
import { useEffect, useRef, useState } from 'react'
import { Pressable, View } from 'react-native'
import { api } from '@/lib/api'
import { C, T } from './ui'
/* What the typed letters may mean: kinds of listing, places and listings. Small spelling slips are forgiven. */
export function Suggest({ q, done }: { q: string; done: (f?: { category?: string; location?: string }) => void }) {
  const [s, setS] = useState<any>(), n = useRef(0), r = useRouter(), w = q.trim()
  useEffect(() => { const id = ++n.current; if (w.length < 2) { setS(undefined); return } const t = setTimeout(() => api('GET', `/listings/suggest?q=${encodeURIComponent(w.slice(0, 60))}`).then((x) => { if (id === n.current) setS(x) }).catch(() => {}), 220); return () => clearTimeout(t) }, [w])
  const list: [string, string, () => void, boolean?][] = s && w.length > 1 ? [...s.categories.map((c: any) => ['view-grid-outline', c.name, () => done({ category: c.slug })]), ...s.locations.map((l: any) => ['map-marker-outline', l.name, () => done({ location: l.slug })]), ...s.listings.map((l: any) => ['text-box-outline', l.title, () => { done(); r.push(`/listing/${l.slug}`) }, true])] : []
  return !list.length ? null : <View style={{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, paddingVertical: 4, marginTop: 8 }}>{list.slice(0, 8).map(([icon, t, go, raw], i) => <Pressable key={`${t}${i}`} accessibilityRole="button" onPress={go} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 11, minHeight: 46, paddingHorizontal: 14, backgroundColor: pressed ? C.salt : 'transparent' })}><MCI name={icon as any} size={20} color={C.sea} /><T raw={raw} numberOfLines={1} style={{ flex: 1 }}>{t}</T></Pressable>)}</View>
}
