import { Need } from '@/components/need'
import { C, Page, Rule, T, Wait } from '@/components/ui'
import { date } from '@/lib/format'
import { useLoad } from '@/lib/state'
const S: any = { PENDING: 'Waiting for approval', APPROVED: 'Approved', REJECTED: 'Not approved', PAUSED: 'Paused', ENDED: 'Ended' }
function A() { const l = useLoad<any[]>('/me/ads'); return !l.data ? <Wait error={l.error} retry={l.reload} /> : <Page>{l.data.length ? l.data.map((a) => <Rule key={a.id}><T raw v="h3">{a.title}</T><T>{a.impressions.toLocaleString('en-IN')} views, {a.clicks.toLocaleString('en-IN')} taps</T><T v="s" c={C.soft}>{a.package.name}. {date(a.startsAt)} to {date(a.endsAt)}. {a.paidAt ? S[a.status] : 'Not paid'}.</T>{a.reason ? <T>{a.reason}</T> : null}</Rule>) : <T>You have no ads.</T>}</Page> }
export default () => <Need why="Sign in to see your ads."><A /></Need>
