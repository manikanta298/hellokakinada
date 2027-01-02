import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useIsFocused } from 'expo-router'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, Linking, Pressable, Share, View } from 'react-native'
import { Credit } from '@/components/credit'
import { Gallery } from '@/components/gallery'
import { useBarRoom } from '@/components/tab-bar'
import { Featured } from '@/components/row'
import { Btn, C, Note, T, Wait } from '@/components/ui'
import { api, secret, visitorKey, WEB } from '@/lib/api'
import { date } from '@/lib/format'
import { useApp } from '@/lib/state'
const n = (x: number) => x.toLocaleString('en-IN'), key = 'hk_diary_likes'
const Act = ({ icon, color = C.ink, t, label, onPress, on }: { icon: string; color?: string; t: string; label: string; onPress: () => void; on?: boolean }) => <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected: !!on }} onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 46, paddingHorizontal: 10, opacity: pressed ? 0.6 : 1 })}><MCI name={icon as any} size={23} color={color} /><T style={{ fontSize: 14 }}>{t}</T></Pressable>
function Post({ p, near, liked, setLiked }: { p: any; near: boolean; liked: boolean; setLiked: (v: boolean) => void }) {
  const [c, setC] = useState({ views: p.views, likes: p.likes }), [more, setMore] = useState(false), url = `${WEB}/diaries/${p.slug}/`, video = p.media.some((m: any) => m.kind === 'video')
  useEffect(() => { if (!near) return; const t = setTimeout(async () => api('POST', `/diaries/${p.id}/view`, { visitorKey: await visitorKey() }).then(setC).catch(() => {}), 1000); return () => clearTimeout(t) }, [near, p.id])
  const like = async () => { setLiked(!liked); try { setC(await api('POST', `/diaries/${p.id}/like`, { visitorKey: await visitorKey(), liked: !liked })) } catch { setLiked(liked) } }
  return <View style={{ marginHorizontal: 12, marginBottom: 18, borderRadius: 24, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', padding: 8 }}><Gallery items={p.media} title={p.title} strip={false} near={near} radius={18} inset={42} />
    <View style={{ paddingHorizontal: 8, paddingTop: 9 }}><View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}><T v="s" c={C.soft}>{date(p.publishedAt)}</T>{p.featured && <Featured />}</View><T raw v="h3" style={{ fontSize: 17 }}>{p.title}</T>{p.caption ? <Pressable accessibilityRole="button" accessibilityHint={more ? 'Shows less' : 'Shows all of it'} onPress={() => setMore(!more)}><T raw numberOfLines={more ? undefined : 3}>{p.caption}</T></Pressable> : null}</View>{p.credit && <Credit c={p.credit} />}
    <View style={{ flexDirection: 'row', alignItems: 'center' }}><Act icon={liked ? 'heart' : 'heart-outline'} color={liked ? C.brick : C.ink} t={n(c.likes)} label={`Like. ${c.likes} likes`} on={liked} onPress={like} /><Act icon="whatsapp" color="#25d366" t="WhatsApp" label="Share on WhatsApp" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`*${p.title}*${p.caption ? `\n${p.caption.length > 200 ? p.caption.slice(0, 197).trimEnd() + '…' : p.caption}` : ''}\n${url}`)}`).catch(() => {})} /><Act icon="share-variant-outline" t="Share" label="Share" onPress={() => Share.share({ message: `${p.title}\n${url}` }).catch(() => {})} />{video && <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8 }}><MCI name="eye-outline" size={18} color={C.soft} /><T v="s" c={C.soft} accessibilityLabel={`${c.views} views`}>{n(c.views)}</T></View>}</View></View>
}
/* Diaries. Only staff post, from the admin panel. */
export default function Diaries() {
  const room = useBarRoom(), { meta } = useApp(), here = useIsFocused(), [d, setD] = useState<any>(), [error, setError] = useState<string>(), [busy, setBusy] = useState(false), [near, setNear] = useState<string>(), [likes, setLikes] = useState<string[]>([]), ask = useRef(0)
  useEffect(() => { secret.get(key).then((x) => { try { setLikes(JSON.parse(x ?? '[]')) } catch {} }) }, [])
  const load = useCallback(async (page = 1) => { const id = ++ask.current; setBusy(true); try { const r = await api('GET', `/diaries?limit=10&page=${page}`); if (id !== ask.current) return; setError(undefined); setD((o: any) => (page > 1 && o ? { ...r, items: [...o.items, ...r.items.filter((x: any) => !o.items.some((y: any) => y.id === x.id))] } : r)) } catch (e: any) { if (id === ask.current) setError(e.message) } finally { if (id === ask.current) setBusy(false) } }, [])
  useEffect(() => { load() }, [load])
  const seen = useRef(({ viewableItems: v }: { viewableItems: { key: string }[] }) => { if (v[0]) setNear(v[0].key) }).current, mail = meta?.site.supportEmail
  if (!d) return <Wait error={error} retry={() => load()} />
  return <FlatList style={{ backgroundColor: '#fff' }} data={d.items} keyExtractor={(x: any) => x.id} extraData={[near, likes, here]} viewabilityConfig={{ itemVisiblePercentThreshold: 55 }} onViewableItemsChanged={seen} refreshing={busy && d.page === 1} onRefresh={() => load()} onEndReachedThreshold={0.6} onEndReached={() => { if (!busy && d.page < d.pages) load(d.page + 1) }} windowSize={5}
    ListHeaderComponent={<View style={{ paddingBottom: 14 }}><T c={C.soft} style={{ paddingHorizontal: 16 }}>Every Moment. Every Story.</T>{error && <View style={{ padding: 16 }}><Note kind="error">{error}</Note></View>}</View>}
    ListEmptyComponent={<T c={C.soft} style={{ textAlign: 'center', padding: 32 }}>The first photos and videos from Kakinada are on their way.</T>}
    ListFooterComponent={<View style={{ padding: 16, paddingTop: 4, paddingBottom: room, gap: 14 }}>{busy && d.page > 1 && <ActivityIndicator color={C.sea} />}<View style={{ backgroundColor: C.salt, borderRadius: 24, padding: 18, gap: 10 }}><T v="h3" c={C.deep}>Want your video or photo here?</T><T v="s" c={C.soft}>Write to us with your name, your number and what it shows. We check every one and post it ourselves.</T><Btn small icon="email-outline" label={mail ? 'Email us' : 'Contact us'} onPress={() => Linking.openURL(mail ? `mailto:${mail}?subject=${encodeURIComponent('My video for Diaries')}&body=${encodeURIComponent('Name:\nMobile number:\nWhat the video or photo shows:\n')}` : `${WEB}/support/`).catch(() => Linking.openURL(`${WEB}/support/`))} /></View></View>}
    renderItem={({ item: p }: any) => <Post p={p} near={here && near === p.id} liked={likes.includes(p.id)} setLiked={(v) => setLikes((o) => { const x = v ? [...o, p.id].slice(-100) : o.filter((y) => y !== p.id); secret.set(key, JSON.stringify(x)).catch(() => {}); return x })} />} />
}
