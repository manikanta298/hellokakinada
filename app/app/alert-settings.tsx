import { useState } from 'react'
import { Linking, View } from 'react-native'
import { Need } from '@/components/need'
import { Btn, C, Check, Note, Page, T, Wait } from '@/components/ui'
import { api } from '@/lib/api'
import { enablePush } from '@/lib/push'
import { play, setSounds, useSounds } from '@/lib/sound'
import { useLoad } from '@/lib/state'
function S() {
  const snd = useSounds(), p = useLoad<any[]>('/me/notification-preferences'), [msg, setMsg] = useState<{ k: 'ok' | 'error'; t: string; settings?: boolean }>(); if (!p.data) return <Wait error={p.error} retry={p.reload} />
  return <Page>{msg && <Note kind={msg.k}>{msg.t}</Note>}<Btn icon="bell-ring-outline" label="Turn on phone alerts" onPress={async () => { const e = await enablePush(); setMsg(e ? { k: 'error', t: e.text, settings: e.settings } : { k: 'ok', t: 'Phone alerts are on. One arrives now, so you can see that it works.' }) }} />{msg?.settings && <Btn kind="line" label="Open phone settings" onPress={() => { Linking.openSettings().catch(() => {}) }} />}
    <Check label="Typing and sending sounds" value={snd} onChange={(v) => { setSounds(v); if (v) play('send') }} /><View><T v="h2">What to tell me about</T>{p.data.map((x) => <Check key={x.type} label={x.label} value={x.push} onChange={async (push) => { await api('PUT', '/me/notification-preferences', { type: x.type, email: x.email, push }).catch((e) => setMsg({ k: 'error', t: e.message })); p.reload() }} />)}</View><T v="s" c={C.soft}>Everything also stays in the bell. Only payment receipts come by email as well.</T></Page>
}
export default () => <Need why="Sign in to choose your alerts."><S /></Need>
