import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useState } from 'react'
import { Linking, Pressable, View } from 'react-native'
import { Btn, C, T } from './ui'
/* Whose photo, shop or event a post shows. A tap opens all of it. */
export function Credit({ c }: { c: { name: string | null; phone: string | null; website: string | null; note: string | null } }) {
  const [open, setOpen] = useState(false), go = (u: string) => Linking.openURL(u).catch(() => {}), site = c.website?.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  return <View style={{ backgroundColor: C.salt, borderRadius: 16, marginHorizontal: 6, marginTop: 8 }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`Contact: ${c.name ?? c.phone ?? site}`} onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 50, paddingHorizontal: 13 }}><MCI name="card-account-phone-outline" size={23} color={C.sea} /><T b numberOfLines={1} style={{ flex: 1 }}>{c.name ?? c.phone ?? site}</T><MCI name={open ? 'chevron-up' : 'chevron-down'} size={23} color={C.soft} /></Pressable>
    {open && <View style={{ paddingHorizontal: 13, paddingBottom: 13, gap: 10 }}>{c.note ? <T>{c.note}</T> : null}{c.phone ? <T selectable>{c.phone}</T> : null}{site ? <T c={C.sea} accessibilityRole="link" onPress={() => go(c.website!)} style={{ textDecorationLine: 'underline' }}>{site}</T> : null}{c.phone ? <View style={{ flexDirection: 'row', gap: 10 }}><Btn small icon="phone" label="Call" style={{ flex: 1 }} onPress={() => go(`tel:${c.phone}`)} /><Btn small kind="line" icon="whatsapp" label="WhatsApp" style={{ flex: 1 }} onPress={() => go(`https://wa.me/${c.phone!.replace(/\D/g, '')}`)} /></View> : null}</View>}</View>
}
