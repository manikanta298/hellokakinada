import { useVideoPlayer, VideoView } from 'expo-video'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AccessibilityInfo, Animated, Pressable, StyleSheet } from 'react-native'
import { askAtFirst } from '@/lib/push'
/* The logo animation, once each time the app is started fresh. The first screen loads behind it. It must never keep anyone out: a tap ends it, and so does the clock if the video cannot play. */
let shown = false
export function Intro() { const [on, setOn] = useState(!shown); return on ? <Film onDone={() => { shown = true; setOn(false); askAtFirst() }} /> : null }
function Film({ onDone }: { onDone: () => void }) {
  const fade = useRef(new Animated.Value(1)).current, over = useRef(false), p = useVideoPlayer(require('../assets/intro.mp4'), (x) => { x.muted = true; x.loop = false; x.audioMixingMode = 'mixWithOthers' })
  const end = useCallback((ms = 220) => { if (over.current) return; over.current = true; Animated.timing(fade, { toValue: 0, duration: ms, useNativeDriver: true }).start(onDone) }, [])
  useEffect(() => { p.play(); const a = p.addListener('playToEnd', () => end()), b = p.addListener('statusChange', (s) => { if (s.status === 'error') end(0) }), t = setTimeout(end, 4500); AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (r) end(0) }).catch(() => {}); return () => { a.remove(); b.remove(); clearTimeout(t) } }, [p])
  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: '#fff', opacity: fade, zIndex: 99 }]}><Pressable accessibilityRole="button" accessibilityLabel="Hello Kakinada. Skip the opening" onPress={() => end(120)} style={{ flex: 1 }}><VideoView player={p} style={{ flex: 1, backgroundColor: '#fff' }} contentFit="cover" nativeControls={false} surfaceType="textureView" pointerEvents="none" /></Pressable></Animated.View>
}
