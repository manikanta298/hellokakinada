import Ionicons from '@expo/vector-icons/Ionicons'
import { Tabs } from 'expo-router'
import { View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { C, F } from '@/components/ui'
import { useApp } from '@/lib/state'
export default function L() {
  const { me } = useApp(), ins = useSafeAreaInsets(), I = (n: string) => ({ color, focused }: any) => <Ionicons name={(focused ? n : n + '-outline') as any} size={23} color={color} />
  return <Tabs screenOptions={{ headerStyle: { backgroundColor: '#fff' }, headerShadowVisible: false, headerTintColor: C.ink, headerTitleStyle: { fontFamily: F.x, fontSize: 20 }, tabBarHideOnKeyboard: true, tabBarActiveTintColor: C.sea, tabBarInactiveTintColor: C.soft, tabBarLabelStyle: { fontFamily: F.b, fontSize: 11, lineHeight: 16 }, tabBarIconStyle: { height: 26 }, tabBarStyle: { height: 66 + ins.bottom, paddingTop: 6, paddingBottom: 6 + ins.bottom, backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, elevation: 8 } }}>
    <Tabs.Screen name="index" options={{ title: 'Hello Kakinada', headerShown: false, tabBarLabel: 'Home', tabBarIcon: I('home') }} />
    <Tabs.Screen name="categories" options={{ title: 'Categories', tabBarIcon: I('grid') }} />
    <Tabs.Screen name="add" options={{ title: 'Add a listing', tabBarLabel: 'Post', tabBarIcon: () => <View style={{ width: 56, height: 56, borderRadius: 28, marginTop: -28, borderWidth: 4, borderColor: '#fff', backgroundColor: C.sea, alignItems: 'center', justifyContent: 'center', shadowColor: C.sea, shadowOpacity: 0.4, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}><Ionicons name="add" size={30} color="#fff" /></View> }} />
    <Tabs.Screen name="inbox" options={{ title: 'Alerts', tabBarIcon: I('notifications'), tabBarBadge: me?.unread || undefined }} />
    <Tabs.Screen name="account" options={{ title: 'My account', tabBarLabel: 'Profile', tabBarIcon: I('person') }} />
    <Tabs.Screen name="search" options={{ title: 'Search', href: null }} /></Tabs>
}
