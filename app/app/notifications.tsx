import { useEffect, useState } from 'react'
import { Linking, View } from 'react-native'
import { Need } from '@/components/need'
import { Btn, C, Check, Note, Page, Rule, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { dateTime } from '@/lib/format'
import { enablePush } from '@/lib/push'
import { useApp, useLoad } from '@/lib/state'
function N() { const l = useLoad<any[]>('/me/notifications'), p = useLoad<any[]>('/me/notification-preferences'), { refresh } = useApp(), [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string; settings?: boolean }>(); useEffect(() => { if (l.data?.some((n) => !n.readAt)) api('POST', '/me/notifications/read', {}).then(refresh).catch(() => {}) }, [l.data, refresh]); if (!l.data) return <Wait error={l.error} retry={l.reload} />
  return <Page>{l.data.length ? l.data.map((n) => <Rule key={n.id}><T b>{n.title}</T><T>{n.body}</T><T v="s" c={C.soft}>{dateTime(n.createdAt)}</T></Rule>) : <T>Approvals, enquiries and payments will show up here.</T>}<View style={{ gap: 8, marginTop: 12 }}><T v="h2">Alerts on this phone</T>{msg && <Note kind={msg.k}>{msg.t}</Note>}<Btn kind="line" label="Turn on phone alerts" onPress={async () => { const e = await enablePush(); setMsg(e ? { k: 'error', t: e.text, settings: e.settings } : { k: 'ok', t: 'Phone alerts are on. One arrives now, so you can see that it works.' }) }} />{msg?.settings && <Btn kind="line" label="Open phone settings" onPress={() => { Linking.openSettings().catch(() => {}) }} />}<T v="s" c={C.soft}>With alerts on, messages come here and not by email. Payment receipts come both ways.</T>{p.data?.map((x) => <Check key={x.type} label={x.label} value={x.push} onChange={async (push) => { await api('PUT', '/me/notification-preferences', { type: x.type, email: x.email, push }).catch((e) => setMsg({ k: 'error', t: e.message })); p.reload() }} />)}</View></Page> }
export default () => <Need why="Sign in to see your notifications."><N /></Need>
