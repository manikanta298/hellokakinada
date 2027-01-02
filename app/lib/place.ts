import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Location from 'expo-location'
import { useSyncExternalStore } from 'react'
import { closest } from './closest'
/* The town whose posts come first. undefined: not chosen yet; '': the person wants no order by place. Only the town's name is kept, never the position. */
let now: string | undefined, loaded = false; const all = new Set<() => void>(), tell = () => all.forEach((f) => f()), listen = (f: () => void) => { all.add(f); return () => { all.delete(f) } }
AsyncStorage.getItem('hk_place').then((v) => { now = v ?? undefined }).catch(() => {}).finally(() => { loaded = true; tell() })
export const setPlace = (slug: string) => { now = slug; tell(); AsyncStorage.setItem('hk_place', slug).catch(() => {}) }
export const usePlace = () => useSyncExternalStore(listen, () => now, () => undefined)
export const usePlaceReady = () => useSyncExternalStore(listen, () => loaded, () => false)
/* Asks for the approximate position only after the person pressed the button. */
export async function whereAmI(list: any[]): Promise<{ slug?: string; why?: string; settings?: boolean }> {
  try {
    const p = await Location.requestForegroundPermissionsAsync(); if (!p.granted) return { why: 'You did not allow your location. That is fine: choose your place below.', settings: !p.canAskAgain }
    if (!(await Location.hasServicesEnabledAsync())) return { why: 'Location is off on this phone. Turn it on, or choose your place below.' }
    const at = (await Location.getLastKnownPositionAsync({ maxAge: 1_800_000 }).catch(() => null)) ?? (await Promise.race([Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Low }), new Promise<null>((r) => setTimeout(() => r(null), 12_000))]))
    if (!at) return { why: 'Your location could not be found. Choose your place below.' }; const slug = closest(list, at.coords.latitude, at.coords.longitude); return slug ? { slug } : { why: 'You are far from the places we cover. Choose one below.' }
  } catch { return { why: 'Your location could not be found. Choose your place below.' } }
}
