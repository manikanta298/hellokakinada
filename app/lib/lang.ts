import AsyncStorage from '@react-native-async-storage/async-storage'
import { useSyncExternalStore } from 'react'
import { tr } from './tr'
/* English or Telugu, kept on the phone. */
let te = false; const all = new Set<() => void>(), tell = () => all.forEach((f) => f())
const same = (s: string) => s, listen = (f: () => void) => { all.add(f); return () => { all.delete(f) } }
AsyncStorage.getItem('hk_lang').then((v) => { if (v === 'te') { te = true; tell() } }).catch(() => {})
export const setTelugu = (v: boolean) => { te = v; tell(); AsyncStorage.setItem('hk_lang', v ? 'te' : 'en').catch(() => {}) }
export const useTelugu = () => useSyncExternalStore(listen, () => te, () => false)
export const useT = () => (useTelugu() ? tr : same)
