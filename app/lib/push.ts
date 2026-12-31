import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Application from 'expo-application'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { api, signedIn } from './api'
const real = () => Platform.OS !== 'web' && Device.isDevice, KEPT = 'push-token'
/* High importance: the message drops down at the top of the screen with a sound. Android fixes a channel's importance when it is made, so this is not the old "default" one. */
const channel = async () => { if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('alerts', { name: 'Hello Kakinada alerts', importance: Notifications.AndroidImportance.HIGH, sound: 'default' }) }
async function connect(quiet: boolean) {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId; if (!projectId) throw new Error('This build has no project number.')
  const t = await Notifications.getExpoPushTokenAsync({ projectId }); await api('POST', '/me/push-tokens', { token: t.data, platform: Platform.OS, quiet }); await AsyncStorage.setItem(KEPT, t.data).catch(() => {})
}
/* Nobody can look inside a phone from here, so a failure is told to the server log. */
const tell = (why: string) => { api('POST', '/me/push-tokens/problem', { why: why.slice(0, 300), build: `${Platform.OS} ${Application.nativeBuildVersion ?? ''}` }).catch(() => {}) }
export async function pushIsOff() { if (!real()) return false; try { return !(await Notifications.getPermissionsAsync()).granted || !(await AsyncStorage.getItem(KEPT)) } catch { return false } }
/* The button. Returns what went wrong, or nothing. */
export async function enablePush(): Promise<{ text: string; settings?: boolean } | null> {
  if (!real()) return { text: 'Phone alerts work only on a real phone.' }
  try { await channel(); const p = await Notifications.requestPermissionsAsync(); if (!p.granted) { tell('No permission after the button'); return { text: 'Alerts are off for this app in your phone settings.', settings: true } } await connect(false); return null } catch (e: any) { tell(`Button: ${e?.message}`); return { text: `Phone alerts could not be turned on. ${String(e?.message ?? '').slice(0, 160)}` } }
}
/* The phone's own question, right after the first opening. Android 12 and older never ask: alerts are simply on there. Someone who said no is asked once more after signing in, and then left alone. */
let asking: Promise<unknown> | null = null
async function ask(turn: '1' | '2') {
  await asking; const p = await Notifications.getPermissionsAsync(), had = (await AsyncStorage.getItem('push-asked')) ?? '0'; if (p.granted || !p.canAskAgain || had >= turn) return p
  const q = AsyncStorage.setItem('push-asked', turn).then(() => Notifications.requestPermissionsAsync()); asking = q.catch(() => {}); try { return await q } finally { asking = null }
}
export async function askAtFirst() { if (!real()) return; try { await channel(); await ask('1'); await guestPush() } catch { /* asked again after sign-in */ } }
/* Nobody is signed in on this phone: it still hears of new posts. */
export async function guestPush() {
  if (!real() || signedIn()) return
  try { await channel(); const projectId = Constants.expoConfig?.extra?.eas?.projectId; if (!projectId || !(await Notifications.getPermissionsAsync()).granted) return; const t = await Notifications.getExpoPushTokenAsync({ projectId }); if (!signedIn()) await api('POST', '/push-tokens', { token: t.data, platform: Platform.OS }) } catch { /* tried again at the next start */ }
}
/* After sign-in and at every start. */
export async function keepPush() {
  if (!real()) return
  try { await channel(); const p = await ask('2'); if (p.granted) await connect(true); else tell(`No permission. The phone ${p.canAskAgain ? 'can' : 'cannot'} ask again`) } catch (e: any) { /* tried again at the next start */ tell(`At start: ${e?.message}`) }
}
/* The next person on this phone must not see this one's messages. */
export async function dropPush() { const token = await AsyncStorage.getItem(KEPT).catch(() => null); if (!token) return; await api('POST', '/me/push-tokens/remove', { token }).catch(() => {}); await AsyncStorage.removeItem(KEPT).catch(() => {}) }
