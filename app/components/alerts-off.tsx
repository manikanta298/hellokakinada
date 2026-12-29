import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { AppState, Linking, View } from 'react-native'
import { enablePush, pushIsOff } from '@/lib/push'
import { Btn, C, Note, T } from './ui'
/* Shown only while this phone is not connected for alerts, with the one button that connects it. */
export function AlertsOff() {
  const [off, setOff] = useState(false), [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ text: string; settings?: boolean; ok?: boolean }>()
  useFocusEffect(useCallback(() => { const look = () => { pushIsOff().then(setOff) }; look(); const s = AppState.addEventListener('change', (x) => { if (x === 'active') look() }); return () => s.remove() }, []))
  if (!off) return msg?.ok ? <Note kind="ok">{msg.text}</Note> : null
  return <View style={{ backgroundColor: '#fff0d3', borderRadius: 18, padding: 14, gap: 9 }}><View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><MCI name="bell-off-outline" size={23} color={C.ink} /><T b style={{ flex: 1 }}>Alerts are off on this phone</T></View><T v="s">{msg?.text ?? 'Turn them on to see new jobs, messages and approvals at the top of your screen.'}</T><Btn small icon={msg?.settings ? 'cog-outline' : 'bell-ring-outline'} label={msg?.settings ? 'Open phone settings' : 'Turn on alerts'} busy={busy} onPress={async () => { if (msg?.settings) { Linking.openSettings().catch(() => {}); setMsg(undefined); return } setBusy(true); const e = await enablePush(); setBusy(false); setMsg(e ?? { ok: true, text: 'Alerts are on. One arrives now, so you can see that it works.' }); setOff(!!e) }} /></View>
}
