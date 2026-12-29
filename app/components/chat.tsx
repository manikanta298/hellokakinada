import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { Image } from 'expo-image'
import { useState } from 'react'
import { Modal, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { API, authHeader, openPrivate } from '@/lib/api'
import { useAction } from '@/lib/state'
import { Btn, C, T } from './ui'
const Z = { timeZone: 'Asia/Kolkata' } as const
export const day = (d: string | number) => new Date(d).toLocaleDateString('en-CA', Z), clock = (d: string) => new Date(d).toLocaleTimeString('en-IN', { ...Z, hour: 'numeric', minute: '2-digit' })
export const dayName = (d: string) => (day(d) === day(Date.now()) ? 'Today' : day(d) === day(Date.now() - 864e5) ? 'Yesterday' : new Date(d).toLocaleDateString('en-IN', { ...Z, day: 'numeric', month: 'long', year: 'numeric' }))
export const short = (d: string) => (dayName(d) === 'Today' ? clock(d) : dayName(d) === 'Yesterday' ? 'Yesterday' : new Date(d).toLocaleDateString('en-IN', { ...Z, day: 'numeric', month: 'short' }))
export const size = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`)
const TONES = [['#d8ecfb', '#0b4f83'], ['#d3f2e0', '#0c5a34'], ['#ffe3d3', '#8a3a12'], ['#e9e4ff', '#4a34a0'], ['#ffe9bf', '#6f4a00']]
/* The first letter of a name in a round spot, the same colour for the same person everywhere. */
export const Face = ({ name, s = 50 }: { name: string; s?: number }) => { const [bg, c] = TONES[[...name].reduce((a, x) => a + x.charCodeAt(0), 0) % TONES.length]; return <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><T b c={c} style={{ fontSize: s * 0.38, lineHeight: s * 0.56 }}>{[...name.trim()][0]?.toUpperCase() ?? '?'}</T></View> }
export const Ticks = ({ read }: { read: boolean }) => <MCI name={read ? 'check-all' : 'check'} size={16} color={read ? C.sea : C.soft} accessibilityLabel={read ? 'Read' : 'Sent'} />
type Resume = { name: string; bytes: number; mime: string }
/* One look for every document, in messages and under Enquiries. The phone asks which app should open it or where to keep it. */
export function FileBox({ f, path }: { f: Resume; path: string }) {
  const a = useAction(); return <View style={{ borderWidth: 1, borderColor: C.line, borderRadius: 14, backgroundColor: '#fff', padding: 11, gap: 9, minWidth: 210 }}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><MCI name={f.mime.includes('pdf') ? 'file-pdf-box' : 'file-word-box'} size={34} color={f.mime.includes('pdf') ? C.brick : C.sea} /><View style={{ flex: 1 }}><T b numberOfLines={2} style={{ fontSize: 14, lineHeight: 19 }}>{f.name}</T><T v="s" c={C.soft}>{f.mime.includes('pdf') ? 'PDF' : 'Word'}, {size(f.bytes)}</T></View></View><Btn small icon="file-download-outline" label="Open or save" busy={a.busy} onPress={() => a.run(() => openPrivate(path, f.name))} />{a.error && <T v="s" b c={C.brick}>{a.error.message}</T>}</View>
}
function Photo({ id, f }: { id: string; f: any }) {
  const [big, setBig] = useState(false), i = useSafeAreaInsets(), uri = `${API}/v1/me/chats/files/${id}`, headers = authHeader(), k = Math.min(240 / (f.width ?? 4), 300 / (f.height ?? 3))
  return <><Pressable accessibilityRole="button" accessibilityLabel={`Photo: ${f.name}. Opens large`} onPress={() => setBig(true)}><Image source={{ uri: `${uri}?small=1`, headers }} contentFit="cover" style={{ width: Math.max(120, (f.width ?? 4) * k), height: Math.max(90, (f.height ?? 3) * k), borderRadius: 13, backgroundColor: C.salt }} /></Pressable>
    <Modal visible={big} animationType="fade" onRequestClose={() => setBig(false)}><View style={{ flex: 1, backgroundColor: '#000' }}><Image source={{ uri, headers }} contentFit="contain" style={{ flex: 1 }} accessibilityLabel={`Photo: ${f.name}`} /><Pressable accessibilityRole="button" accessibilityLabel="Close the photo" onPress={() => setBig(false)} style={{ position: 'absolute', top: i.top + 10, right: 12, width: 46, height: 46, borderRadius: 23, backgroundColor: 'rgba(0,0,0,.55)', alignItems: 'center', justifyContent: 'center' }}><MCI name="close" size={26} color="#fff" /></Pressable></View></Modal></>
}
export function Bubble({ m, first }: { m: any; first: boolean }) {
  const path = `/me/chats/files/${m.id}`, a = m.application
  return <View style={{ marginBottom: 7 }}>{first && <View style={{ alignSelf: 'center', backgroundColor: '#fff', borderRadius: 99, paddingHorizontal: 13, paddingVertical: 3, marginVertical: 9 }}><T v="s" c={C.soft}>{dayName(m.createdAt)}</T></View>}
    <View style={{ alignSelf: m.mine ? 'flex-end' : 'flex-start', maxWidth: '86%', paddingHorizontal: 11, paddingTop: 8, paddingBottom: 5, borderRadius: 18, [m.mine ? 'borderBottomRightRadius' : 'borderBottomLeftRadius']: 5, backgroundColor: m.mine ? '#d3eaff' : '#fff', gap: 5 }}>
      {a && <View style={{ gap: 2, borderBottomWidth: m.body ? 1 : 0, borderColor: C.line, paddingBottom: 7 }}><T b c={C.deep}>Job application{a.code ? ` ${a.code}` : ''}</T><T v="s">From: <T v="s" b>{a.from}</T></T><T v="s">To: <T v="s" b>{a.to}</T></T><View style={{ marginTop: 6 }}>{a.resume ? <FileBox f={a.resume} path={path} /> : <T v="s" c={C.soft}>No resume with this application.</T>}</View></View>}
      {m.file?.kind === 'IMAGE' && <Photo id={m.id} f={m.file} />}{m.file?.kind === 'DOC' && <FileBox f={m.file} path={path} />}{m.body ? <T selectable>{m.body}</T> : null}
      <View style={{ flexDirection: 'row', alignSelf: 'flex-end', alignItems: 'center', gap: 4 }}><T c={C.soft} style={{ fontSize: 11.5, lineHeight: 16 }}>{clock(m.createdAt)}</T>{m.mine && <Ticks read={!!m.readAt} />}</View></View></View>
}
