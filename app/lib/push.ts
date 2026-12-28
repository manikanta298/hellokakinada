import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Device from 'expo-device'
import * as Notifications from 'expo-notifications'
import { Platform } from 'react-native'
import { api } from './api'
const real = () => Platform.OS !== 'web' && Device.isDevice, KEPT = 'push-token'
/* High importance: the message drops down at the top of the screen with a sound. Android fixes a channel's importance when it is made, so this is not the old "default" one. */
const channel = async () => { if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('alerts', { name: 'Hello Kakinada alerts', importance: Notifications.AndroidImportance.HIGH, sound: 'default' }) }
async function connect(quiet: boolean) {
  const projectId = Constants.expoConfig?.extra?.eas?.projectId; if (!projectId) throw new Error('This build has no project number.')
  const t = await Notifications.getExpoPushTokenAsync({ projectId }); await api('POST', '/me/push-tokens', { token: t.data, platform: Platform.OS, quiet }); await AsyncStorage.setItem(KEPT, t.data).catch(() => {})
}
/* The button. Returns what went wrong, or nothing. */
export async function enablePush(): Promise<{ text: string; settings?: boolean } | null> {
  if (!real()) return { text: 'Phone alerts work only on a real phone.' }
  try { await channel(); const p = await Notifications.requestPermissionsAsync(); if (!p.granted) return { text: 'Alerts are off for this app in your phone settings.', settings: true }; await connect(false); return null } catch (e: any) { return { text: `Phone alerts could not be turned on. ${String(e?.message ?? '').slice(0, 160)}` } }
}
/* After sign-in and at every start. The phone's own question comes once, only to people who have signed in. Someone who said no is left alone. */
export async function keepPush() {
  if (!real()) return
  try { await channel(); let p = await Notifications.getPermissionsAsync(); if (!p.granted && p.canAskAgain && !(await AsyncStorage.getItem('push-asked'))) { await AsyncStorage.setItem('push-asked', '1'); p = await Notifications.requestPermissionsAsync() } if (p.granted) await connect(true) } catch { /* tried again at the next start */ }
}
/* The next person on this phone must not see this one's messages. */
export async function dropPush() { const token = await AsyncStorage.getItem(KEPT).catch(() => null); if (!token) return; await api('POST', '/me/push-tokens/remove', { token }).catch(() => {}); await AsyncStorage.removeItem(KEPT).catch(() => {}) }
