import Ionicons from '@expo/vector-icons/Ionicons'
import type { Tabs } from 'expo-router'
import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { AccessibilityInfo, Animated, Keyboard, Platform, Pressable, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useT } from '@/lib/lang'
import { C, F, ROOM, T } from './ui'
const TABS: [string, string, string][] = [['index', 'Home', 'home'], ['categories', 'Categories', 'grid'], ['add', 'Post', 'add'], ['diaries', 'Diaries', 'camera'], ['account', 'Profile', 'person']]
/* RISE: how far Post stands above the bar. The whole bar lies over the page like a sheet of glass, so pages leave this much room at their end. */
const RISE = 20, ROW = 68, KEY = 54, foot = (bottom: number) => Math.max(bottom, 6)
export const useBarRoom = () => ROOM + foot(useSafeAreaInsets().bottom)
/* Clear at the top edge, nearly white behind the names, so that they can always be read. */
const glass = (css: string): any => ({ [Platform.OS === 'web' ? 'backgroundImage' : 'experimental_backgroundImage']: css })
/* The bar at the foot of the app, made of keys: the blue key glides to the open page, and every key goes down under the finger. */
export function TabBar({ state, emitter, navigateToTab }: Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0]) {
  const say = useT(), ins = useSafeAreaInsets(), [w, setW] = useState(0), [typing, setTyping] = useState(false), [down, setDown] = useState(''), calm = useRef(false), first = useRef(true), slot = w / TABS.length, name = state.routes[state.index].name, at = TABS.findIndex(([n]) => n === name), keyOn = at >= 0 && name !== 'add'
  const x = useRef(new Animated.Value(0)).current, size = useRef(new Animated.Value(0)).current
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then((v) => { calm.current = v }).catch(() => {}); if (Platform.OS === 'web') return; const a = Keyboard.addListener('keyboardDidShow', () => setTyping(true)), b = Keyboard.addListener('keyboardDidHide', () => setTyping(false)); return () => { a.remove(); b.remove() } }, [])
  useEffect(() => {
    if (!slot) return; const to = Math.max(0, at) * slot, native = Platform.OS !== 'web'
    if (first.current || calm.current) { first.current = false; if (keyOn) x.setValue(to); size.setValue(keyOn ? 1 : 0); return }
    Animated.parallel([...(keyOn ? [Animated.spring(x, { toValue: to, useNativeDriver: native, stiffness: 260, damping: 24, mass: 0.9 })] : []), Animated.spring(size, { toValue: keyOn ? 1 : 0, useNativeDriver: native, stiffness: 300, damping: 26, overshootClamping: !keyOn })]).start()
  }, [at, keyOn, slot, x, size])
  if (typing) return null
  const go = (n: string) => { const r = state.routes.find((k) => k.name === n)!, e = emitter.emit({ type: 'tabPress', target: r.key, canPreventDefault: true }); if (name !== n && !e.defaultPrevented) navigateToTab(r.key) }
  return <View pointerEvents="box-none" style={{ marginTop: -(RISE + ROW + foot(ins.bottom)), paddingTop: RISE }}>
    <View style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28, borderTopWidth: 1.5, borderColor: '#fff', height: ROW + foot(ins.bottom), /* A phone cannot blur what is behind without a new build, so there the glass is a little thicker. */ backgroundColor: Platform.OS === 'web' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.74)', boxShadow: '0 -6px 22px rgba(6,44,74,0.13)', ...glass('linear-gradient(180deg, rgba(214,235,252,0.45) 0%, rgba(240,248,254,0.84) 45%, rgba(255,255,255,0.97) 100%)'), ...(Platform.OS === 'web' && ({ backdropFilter: 'blur(14px)' } as any)) }} />
    {/* The row starts above the bar, so that the raised part of Post can be touched as well. */}
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 0, left: 5, right: 5, height: RISE + ROW }}><View pointerEvents="box-none" accessibilityRole="tablist" onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flex: 1, width: '100%', maxWidth: 560, alignSelf: 'center', flexDirection: 'row' }}>
      {slot > 0 && <Animated.View pointerEvents="none" style={{ position: 'absolute', top: RISE + 7, left: 0, width: slot, alignItems: 'center', opacity: size, transform: [{ translateX: x }, { scale: size }] }}><View style={{ width: KEY, height: 36, borderRadius: 14, borderWidth: 1, borderColor: '#fff', backgroundColor: '#cfe7fb', ...glass('linear-gradient(180deg, #eaf5ff 0%, #c3e1fa 100%)'), transform: [{ translateY: down === name ? 3 : 0 }], boxShadow: down === name ? '0 1px 0 #7fb6e0' : '0 3px 0 #8dbfe6, 0 8px 14px rgba(18,115,184,0.24)' }} /></Animated.View>}
      {TABS.map(([n, t, icon]) => { const on = n === name, press = down === n, post = n === 'add'; return <Pressable key={n} accessibilityRole="tab" accessibilityLabel={say(t)} accessibilityState={{ selected: on }} aria-selected={on} onPress={() => go(n)} onLongPress={() => emitter.emit({ type: 'tabLongPress', target: state.routes.find((k) => k.name === n)!.key })} onPressIn={() => setDown(n)} onPressOut={() => setDown('')} style={{ flex: 1, minWidth: 0, marginTop: post ? 0 : RISE, alignItems: 'center' }}>
        {post ? <View style={{ width: 60, height: 60, borderRadius: 30, marginBottom: 9, backgroundColor: 'rgba(255,255,255,0.72)', borderWidth: 1, borderColor: '#fff', alignItems: 'center', justifyContent: 'center', boxShadow: '0 -3px 10px rgba(6,44,74,0.10)' }}><View style={{ width: 50, height: 50, borderRadius: 25, marginTop: -4, backgroundColor: C.sea, ...glass('linear-gradient(180deg, #3f9fe0 0%, #1273b8 55%, #0f66a5 100%)'), alignItems: 'center', justifyContent: 'center', transform: [{ translateY: press ? 4 : 0 }], boxShadow: press ? '0 1px 0 #0a4675' : '0 4px 0 #0a4675, 0 10px 16px rgba(18,115,184,0.38), inset 0 1.5px 0 rgba(255,255,255,0.5)' }}><Ionicons name="add" size={32} color="#fff" /></View></View>
          : <View style={{ height: 36, marginTop: 7, marginBottom: 6, justifyContent: 'center', transform: [{ translateY: press ? 3 : 0 }] }}><Ionicons name={(on ? icon : `${icon}-outline`) as any} size={22} color={on ? C.deep : C.soft} /></View>}
        <T numberOfLines={1} maxFontSizeMultiplier={1.15} c={on ? C.deep : C.soft} style={{ fontFamily: F.b, fontSize: 11, lineHeight: 16 }}>{t}</T></Pressable> })}
    </View></View></View>
}
