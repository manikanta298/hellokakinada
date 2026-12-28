import { Stack, useLocalSearchParams } from 'expo-router'
import { Linking } from 'react-native'
import { Link, Page, T, Wait } from '@/components/ui'
import { useApp, useLoad } from '@/lib/state'
/* Terms, privacy and contact open inside the app. The website's own pages carry links to paid plans, which Google does not allow an app to lead to. */
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", nbsp: ' ', rsquo: '’', ldquo: '“', rdquo: '”' }
const text = (s: string) => s.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&(#?\w+);/g, (m, k) => ENT[k] ?? m).trim()
const blocks = (h: string) => [...h.matchAll(/<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi)].map((m) => ({ k: m[1].toLowerCase(), t: text(m[2]) })).filter((x) => x.t)
function Doc({ slug }: { slug: string }) { const l = useLoad(`/content/${slug}`); if (!l.data) return <Wait error={l.error} retry={l.reload} />; return <Page><Stack.Screen options={{ title: l.data.title }} />{blocks(l.data.html).map((b, i) => <T key={i} v={b.k[0] === 'h' ? 'h3' : 'p'}>{b.k === 'li' ? `•  ${b.t}` : b.t}</T>)}</Page> }
function Contact() { const { meta, metaError, loadMeta } = useApp(); if (!meta) return <Wait error={metaError} retry={loadMeta} />; const s = meta.site ?? {}; return <Page><Stack.Screen options={{ title: 'Contact us' }} />{s.supportPhone || s.supportEmail ? <><T>We can help with your account, a listing, a payment or a report.</T>{s.supportPhone ? <Link label={`Call ${s.supportPhone}`} onPress={() => Linking.openURL(`tel:${s.supportPhone}`)} /> : null}{s.supportEmail ? <Link label={s.supportEmail} onPress={() => Linking.openURL(`mailto:${s.supportEmail}`)} /> : null}</> : <T>Our contact details will be added here soon.</T>}</Page> }
export default function P() { const { slug } = useLocalSearchParams<{ slug: string }>(); return slug === 'contact' ? <Contact /> : <Doc slug={slug} /> }
