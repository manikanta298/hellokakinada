import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import { Image } from 'expo-image'
import * as Updates from 'expo-updates'
import { useEffect, useRef, useState } from 'react'
import { AppState as Phone, Linking, Platform, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useApp } from '@/lib/state'
import { Btn, C, T } from './ui'
export type Versions = { latestBuild: number; minBuild: number; storeUrl: string }
/* must: too old to work with the server. may: a newer one is out. */
export const verdict = (build: number, v?: Versions) => (!v || !build || !v.storeUrl ? null : build < v.minBuild ? 'must' : build < v.latestBuild ? 'may' : null)
const DAY = 86400_000, mine = () => (Platform.OS === 'android' ? Number(Application.nativeBuildVersion) || 0 : 0)
const Card = ({ title, text, act, onAct, onLater }: { title: string; text: string; act: string; onAct: () => void; onLater: () => void }) => { const i = useSafeAreaInsets(); return <View accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, right: 12, bottom: i.bottom + 102, alignSelf: 'center', maxWidth: 520, marginHorizontal: 'auto', backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: C.line, padding: 16, gap: 10, elevation: 8, shadowColor: '#000', shadowOpacity: 0.15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, zIndex: 50 }}><T b>{title}</T><T v="s" c={C.soft}>{text}</T><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}><Btn small label={act} onPress={onAct} /><Btn small kind="line" label="Later" onPress={onLater} /></View></View> }
/* Keeps the app fresh in two ways: new screens arrive by themselves over the internet, and a new version from the store is asked for when one is needed. */
export function Fresh() {
  const { meta } = useApp(), v = verdict(mine(), meta?.app), latest = meta?.app?.latestBuild, [ask, setAsk] = useState(false), [ready, setReady] = useState(false), last = useRef(Date.now()), i = useSafeAreaInsets()
  const { isUpdatePending } = Updates.useUpdates(); useEffect(() => { if (isUpdatePending) setReady(true) }, [isUpdatePending])
  /* The phone looks for new screens at every start. An app left open for hours looks again when it comes back to the front. */
  useEffect(() => { if (!Updates.isEnabled) return; const s = Phone.addEventListener('change', (x) => { if (x !== 'active' || Date.now() - last.current < 1800_000) return; last.current = Date.now(); Updates.checkForUpdateAsync().then((r) => (r.isAvailable ? Updates.fetchUpdateAsync() : null)).catch(() => {}) }); return () => s.remove() }, [])
  useEffect(() => { if (v !== 'may') return setAsk(false); AsyncStorage.getItem('later').then((x) => { const [b, t] = (x ?? '').split(':').map(Number); setAsk(!(b === latest && Date.now() - t < 3 * DAY)) }).catch(() => setAsk(true)) }, [v, latest])
  const store = () => { Linking.openURL(meta.app.storeUrl).catch(() => {}) }
  if (v === 'must') return <View accessibilityViewIsModal style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: '#fff', zIndex: 80, padding: 28, paddingTop: i.top + 28, paddingBottom: i.bottom + 28, alignItems: 'center', justifyContent: 'center', gap: 16 }}><Image source={require('@/assets/art/mark.png')} style={{ width: 96, height: 96 }} /><T v="h2" style={{ textAlign: 'center' }}>Please update Hello Kakinada</T><T c={C.soft} style={{ textAlign: 'center', maxWidth: 420 }}>This version is too old to work properly. Update it to go on. Your account and listings stay as they are.</T><Btn label="Update now" onPress={store} /></View>
  if (ready) return <Card title="A fresh version is ready" text="It is already on your phone. Opening it takes a moment." act="Open it" onAct={() => { Updates.reloadAsync().catch(() => setReady(false)) }} onLater={() => setReady(false)} />
  if (ask) return <Card title="A new version is out" text="Update the app to get the newest features and fixes." act="Update" onAct={store} onLater={() => { setAsk(false); AsyncStorage.setItem('later', `${latest}:${Date.now()}`).catch(() => {}) }} />
  return null
}
