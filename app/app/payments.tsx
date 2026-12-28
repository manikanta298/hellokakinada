import { Need } from '@/components/need'
import { C, Page, Rule, T, Wait } from '@/components/ui'
import { date, inr } from '@/lib/format'
import { useLoad } from '@/lib/state'
const S: any = { CREATED: 'Not completed', PAID: 'Paid', FAILED: 'Failed', REFUND_PENDING: 'Refund in progress', REFUNDED: 'Refunded', PARTIALLY_REFUNDED: 'Partly refunded' }
/* Google and Apple both forbid an app to sell digital upgrades outside their own billing, or to link to a page that does. So the app shows what was bought and nothing more. */
function P() { const l = useLoad('/me/payments?limit=100'); if (!l.data) return <Wait error={l.error} retry={l.reload} />; return <Page>{!l.data.total && <T>You have not paid for anything yet.</T>}{l.data.items.map((p: any) => <Rule key={p.id}><T b>{p.item ?? 'Order on the old website'}</T><T>{inr(p.amountPaise)}. {S[p.status]}.</T><T v="s" c={C.soft}>{date(p.createdAt)}{p.receiptNo ? `. Receipt ${p.receiptNo}` : ''}{p.endsAt && p.status === 'PAID' ? `. Until ${date(p.endsAt)}` : ''}</T></Rule>)}</Page> }
export default () => <Need why="Sign in to see your payments."><P /></Need>
