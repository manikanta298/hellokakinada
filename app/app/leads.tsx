import { useLocalSearchParams, useRouter } from 'expo-router'
import { useState } from 'react'
import { Linking, View } from 'react-native'
import { FileBox } from '@/components/chat'
import { Need } from '@/components/need'
import { C, Link, Note, Page, Rule, Select, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { dateTime } from '@/lib/format'
import { useAction, useLoad } from '@/lib/state'
const K: any = { ENQUIRY: 'Enquiry', POPUP: 'Call-back request', WHATSAPP: 'Opened WhatsApp', CALL: 'Viewed phone number', PHONE_REVEAL: 'Viewed phone number', JOB_APPLICATION: 'Job application' }
const Id = ({ t }: { t: string }) => <T v="s" b c={C.deep}>{t}</T>
function Ls() {
  const p = useLocalSearchParams<{ area?: string }>(), r = useRouter(), [area, setArea] = useState(p.area ?? ''), [kind, setKind] = useState(''), l = useLoad(`/me/leads?limit=100${kind}${area && `&area=${area}`}`), a = useAction(); if (!l.data) return <Wait error={l.error} retry={l.reload} />
  return <Page><Select label="Show" value={kind} options={[['', 'Everything'], ['&type=JOB_APPLICATION', 'Job applications'], ['&resume=1', 'With a resume'], ['&type=ENQUIRY', 'Enquiries']]} onChange={setKind} /><Select label="About" value={area} options={[['', 'Everything'], ['business', 'Business and services'], ['jobs', 'Jobs'], ['property', 'Property']]} onChange={setArea} />{a.error && <Note kind="error">{a.error.message}</Note>}{!l.data.total && <T>{kind || area ? 'Nothing matches.' : 'When someone asks about your listing, they show up here.'}</T>}
    {l.data.items.map((x: any) => <Rule key={x.id}><View style={{ gap: 5 }}><T v="h3">{x.name ?? K[x.type]}</T>{x.phone && <Link label={`Call ${x.phone.replace('+91', '')}`} onPress={() => Linking.openURL(`tel:${x.phone}`)} />}<T v="s" c={C.soft}><Id t={x.code} /> {x.name ? `${K[x.type]}. ` : ''}For <Id t={x.listing.code} /> {x.listing.title}. {dateTime(x.createdAt)}.</T>{x.message ? <T>{x.message}</T> : null}
      {x.resume && <View style={{ gap: 6, marginTop: 4, maxWidth: 360 }}><T v="s">Resume of <T v="s" b>{x.name ?? 'the applicant'}</T>, sent to <T v="s" b>{x.listing.owner.name}</T></T><FileBox f={x.resume} path={`/me/leads/${x.id}/resume`} /></View>}{x.type === 'JOB_APPLICATION' && x.userId && <Link label="Open the conversation" onPress={() => r.push(`/talk/${x.userId}?listing=${x.listing.id}`)} />}
      <Select label="Status" value={x.status} options={[['NEW', 'New'], ['CONTACTED', 'Contacted'], ['CONVERTED', 'Successful'], ['CLOSED', 'Closed'], ['SPAM', 'Spam']]} onChange={(status) => a.run(() => api('PATCH', `/me/leads/${x.id}`, { status })).then(l.reload)} /></View></Rule>)}</Page>
}
export default () => <Need why="Sign in to see your enquiries."><Ls /></Need>
