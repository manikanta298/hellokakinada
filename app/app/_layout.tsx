import { Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold, useFonts } from '@expo-google-fonts/poppins'
import * as Notifications from 'expo-notifications'
import { Stack, useRouter } from 'expo-router'
import * as Splash from 'expo-splash-screen'
import { StatusBar } from 'expo-status-bar'
import { useEffect } from 'react'
import { Platform } from 'react-native'
import { SafeAreaProvider } from 'react-native-safe-area-context'
import { Fresh } from '@/components/fresh'
import { Intro } from '@/components/intro'
import { C, F } from '@/components/ui'
import { AppState } from '@/lib/state'
Splash.preventAutoHideAsync().catch(() => {})
if (Platform.OS !== 'web') Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) })
/* Links inside notifications are website paths; this maps them to screens. */
const screen = (l?: string) => { const m = l?.match(/^\/listing\/([^/]+)/); return m ? `/listing/${m[1]}` : l?.includes('leads') ? '/leads' : l?.includes('payments') ? '/payments' : l?.includes('messages') ? (l.match(/with=([\w-]+)/) ? `/talk/${l.match(/with=([\w-]+)/)![1]}` : '/messages') : l?.startsWith('/search') ? `/search?t=${Date.now()}&${l.split('?')[1] ?? ''}` : l?.includes('listings') ? '/my-listings' : '/notifications' }
export default function Root() {
  const [ok, err] = useFonts({ Poppins_400Regular, Poppins_600SemiBold, Poppins_700Bold }), r = useRouter(); useEffect(() => { if (ok || err) Splash.hideAsync().catch(() => {}) }, [ok, err])
  useEffect(() => { if (Platform.OS === 'web') return; const s = Notifications.addNotificationResponseReceivedListener((e) => r.push(screen(e.notification.request.content.data?.link as string) as any)); return () => s.remove() }, [r])
  if (!ok && !err) return null
  return <SafeAreaProvider><AppState><StatusBar style="dark" /><Stack screenOptions={{ headerStyle: { backgroundColor: '#fff' }, headerShadowVisible: false, headerTintColor: C.ink, headerTitleStyle: { fontFamily: F.b, fontSize: 18 }, headerBackButtonDisplayMode: 'minimal', contentStyle: { backgroundColor: '#fff' } }}><Stack.Screen name="(tabs)" options={{ headerShown: false }} />{([['listing/[slug]', ''], ['page/[slug]', ''], ['login', 'Sign in'], ['register', 'Create an account'], ['forgot', 'New password'], ['edit', 'Edit listing'], ['my-listings', 'My listings'], ['leads', 'Enquiries'], ['payments', 'Payments'], ['saved', 'Saved'], ['notifications', 'Notifications'], ['whatsapp', 'WhatsApp messages'], ['profile', 'Profile and security'], ['work/[area]', ''], ['messages', 'Messages'], ['talk/[id]', ''], ['alerts', 'Alerts'], ['reviews', 'Reviews'], ['ads', 'Ads'], ['devices', 'Signed-in devices']] as const).map(([name, title]) => <Stack.Screen key={name} name={name} options={{ title }} />)}</Stack><Fresh /><Intro /></AppState></SafeAreaProvider>
}
