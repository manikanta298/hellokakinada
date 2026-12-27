import { Image } from 'expo-image'
import { useEffect } from 'react'
import { Linking, Pressable, View } from 'react-native'
import { api } from '@/lib/api'
import { useLoad } from '@/lib/state'
import { C, T } from './ui'
/* The same homepage banner ads as the website, counted in the same place. */
export function Banner() { const l = useLoad<any[]>('/ads/active?placement=HOME_BANNER'), a = l.data?.length ? l.data[Math.floor(Date.now() / 60_000) % l.data.length] : null; useEffect(() => { if (a) api('POST', `/ads/${a.id}/event`, { type: 'impression' }).catch(() => {}) }, [a?.id]); return a ? <Pressable accessibilityRole="link" accessibilityLabel={`Advertisement: ${a.title}`} style={{ marginHorizontal: 16 }} onPress={() => { api('POST', `/ads/${a.id}/event`, { type: 'click' }).catch(() => {}); Linking.openURL(a.targetUrl) }}><Image source={a.imageUrl} style={{ width: '100%', aspectRatio: 3, borderRadius: 18 }} contentFit="cover" /><View style={{ paddingTop: 4 }}><T v="s" c={C.soft}>Advertisement</T></View></Pressable> : null }
