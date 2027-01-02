import { Tabs } from 'expo-router'
import { TabBar } from '@/components/tab-bar'
import { C, F } from '@/components/ui'
import { useT } from '@/lib/lang'
export default function TabsLayout() { const t = useT(); return <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerStyle: { backgroundColor: '#fff' }, headerShadowVisible: false, headerTintColor: C.ink, headerTitleStyle: { fontFamily: F.x, fontSize: 20 } }}>
  <Tabs.Screen name="index" options={{ title: 'Hello Kakinada', headerShown: false }} /><Tabs.Screen name="categories" options={{ title: t('Categories') }} /><Tabs.Screen name="add" options={{ title: t('Add a listing') }} /><Tabs.Screen name="diaries" options={{ title: t('Diaries') }} /><Tabs.Screen name="account" options={{ title: t('My account') }} /><Tabs.Screen name="search" options={{ title: t('Search'), href: null }} /></Tabs> }
