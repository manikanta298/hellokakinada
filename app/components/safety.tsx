import { useRouter } from 'expo-router'
import { useState } from 'react'
import { View } from 'react-native'
import { api } from '@/lib/api'
import { useAction, useApp } from '@/lib/state'
import { Btn, Input, Link, Note, Select, T } from './ui'
const REASONS = ['Fraud or scam', 'Abuse or threats', 'Sexual content', 'Harm to a child', 'Spam', 'Pretending to be someone else', 'Other']
/* Block and report a member. `who` is the member's id or profile address. */
export function Safety({ who, name, blocked, onChange }: { who: string; name: string; blocked?: boolean; onChange?: () => void }) {
  const { me } = useApp(), r = useRouter(), a = useAction(), [open, setOpen] = useState<'block' | 'report'>(), [own, setOwn] = useState<boolean>(), [ok, setOk] = useState(''), [reason, setReason] = useState(REASONS[0]), [text, setText] = useState(''), on = own ?? !!blocked
  const need = (o: 'block' | 'report') => { setOk(''); if (me) setOpen(o); else r.push('/login') }, block = async (x: boolean) => { if (await a.run(async () => { await api(x ? 'PUT' : 'DELETE', `/me/blocks/${encodeURIComponent(who)}`); return true })) { setOwn(x); setOpen(undefined); setOk(x ? `${name} is blocked and cannot write to you.` : `${name} can write to you again.`); onChange?.() } }
  return <View style={{ gap: 8 }}>{ok ? <Note kind="ok">{ok}</Note> : null}{a.error && <Note kind="error">{a.error.message}</Note>}
    {open === 'block' ? <><T b>Block {name}?</T><T>They cannot write to you or send you enquiries from their account, and their listings are hidden from your lists. We do not tell them. You can unblock them under Profile and security.</T><Btn kind="red" label="Block" busy={a.busy} onPress={() => block(true)} /><Btn kind="line" label="Cancel" onPress={() => setOpen(undefined)} /></> : open === 'report' ? <><Select label={`What is wrong with ${name}?`} value={reason} onChange={setReason} options={REASONS.map((x) => [x, x])} /><Input label="Details (optional)" multiline maxLength={1000} value={text} onChangeText={setText} /><Btn label="Send report" busy={a.busy} onPress={async () => { if (await a.run(() => api('POST', `/members/${encodeURIComponent(who)}/report`, { reason, details: text || undefined }))) { setOpen(undefined); setText(''); setOk('Thank you. Our staff will look at this member.') } }} /><Btn kind="line" label="Cancel" onPress={() => setOpen(undefined)} /></>
      : <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 24 }}>{on ? <Link label="Unblock this member" onPress={() => block(false)} /> : <Link label="Block this member" onPress={() => need('block')} />}<Link label="Report this member" onPress={() => need('report')} /></View>}</View>
}
