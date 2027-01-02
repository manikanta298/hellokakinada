import AsyncStorage from '@react-native-async-storage/async-storage'
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio'
import { useSyncExternalStore } from 'react'
/* Small sounds in the messages: a soft tick for typing and a whoosh for sending. Silent when the phone is on silent or vibrate, and music goes on playing. */
const FILES = { tick: require('@/assets/sounds/tick.wav'), send: require('@/assets/sounds/send.wav') }
const kept: Partial<Record<keyof typeof FILES, AudioPlayer>> = {}, all = new Set<() => void>(); let on = true, last = 0, ready = false
AsyncStorage.getItem('hk_sounds').then((v) => { if (v === 'off') { on = false; all.forEach((f) => f()) } }).catch(() => {})
export const setSounds = (v: boolean) => { on = v; all.forEach((f) => f()); AsyncStorage.setItem('hk_sounds', v ? 'on' : 'off').catch(() => {}) }
export const useSounds = () => useSyncExternalStore((f) => { all.add(f); return () => { all.delete(f) } }, () => on, () => true)
export function play(name: keyof typeof FILES) {
  if (!on) return; const now = Date.now(); if (name === 'tick' && now - last < 45) return; last = now
  try { if (!ready) { ready = true; setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {}) } const p = (kept[name] ??= createAudioPlayer(FILES[name])); p.volume = name === 'tick' ? 0.35 : 0.55; p.seekTo(0).catch(() => {}); p.play() } catch { /* a missing sound never stops a message */ }
}
