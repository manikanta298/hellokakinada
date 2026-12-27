import { useRouter } from 'expo-router'
import { Pressable, View } from 'react-native'
import { CatIcon } from '@/components/cat'
import { C, Page, T, Wait } from '@/components/ui'
import { useApp } from '@/lib/state'
export default function Categories() { const { meta, metaError, loadMeta } = useApp(), r = useRouter(); if (!meta) return <Wait error={metaError} retry={loadMeta} />
  return <Page><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 11 }}>{meta.categories.map((c: any) => <Pressable key={c.id} accessibilityRole="button" accessibilityLabel={`${c.name}, ${c.count}`} onPress={() => r.push({ pathname: '/search', params: { q: '', module: '', category: c.slug, t: Date.now() } })} style={({ pressed }) => ({ width: '46%', flexGrow: 1, flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12, borderRadius: 20, borderWidth: 1, borderColor: C.line, backgroundColor: pressed ? C.salt : '#fff' })}><CatIcon slug={c.slug} size={46} /><View style={{ flex: 1 }}><T b style={{ fontSize: 13.5, lineHeight: 18 }}>{c.name}</T><T v="s" c={C.soft} style={{ fontSize: 12 }}>{c.count} {c.count === 1 ? 'listing' : 'listings'}</T></View></Pressable>)}</View></Page> }
