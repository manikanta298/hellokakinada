import { Tabs } from 'expo-router'
import { TabBar } from '@/components/tab-bar'
import { C, F } from '@/components/ui'
export default () => <Tabs tabBar={(p) => <TabBar {...p} />} screenOptions={{ headerStyle: { backgroundColor: '#fff' }, headerShadowVisible: false, headerTintColor: C.ink, headerTitleStyle: { fontFamily: F.x, fontSize: 20 } }}>
  <Tabs.Screen name="index" options={{ title: 'Hello Kakinada', headerShown: false }} /><Tabs.Screen name="categories" options={{ title: 'Categories' }} /><Tabs.Screen name="add" options={{ title: 'Add a listing' }} /><Tabs.Screen name="diaries" options={{ title: 'HK Diaries' }} /><Tabs.Screen name="account" options={{ title: 'My account' }} /><Tabs.Screen name="search" options={{ title: 'Search', href: null }} /></Tabs>
