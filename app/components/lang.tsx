import { Pressable, useWindowDimensions, View } from 'react-native'
import { setTelugu, useTelugu } from '@/lib/lang'
import { C, T } from './ui'
/* తెలుగు or EN, one tap, beside the bell. A narrow phone shows only the language to change to. */
export function LangSwitch({ light }: { light?: boolean }) {
  const te = useTelugu(), wide = useWindowDimensions().width >= 480 || !light, side = (t: string, on: boolean) => <View style={{ height: 36, minWidth: 36, paddingHorizontal: 9, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (light ? '#fff' : C.sea) : 'transparent' }}><T raw b maxFontSizeMultiplier={1.1} c={on ? (light ? C.deep : '#fff') : light ? '#fff' : C.sea} style={{ fontSize: 12, lineHeight: 20 }}>{t}</T></View>
  return <Pressable accessibilityRole="switch" accessibilityLabel="తెలుగు / English" accessibilityState={{ checked: te }} aria-checked={te} onPress={() => setTelugu(!te)} style={{ height: 44, padding: 4, borderRadius: 22, flexDirection: 'row', alignItems: 'center', backgroundColor: light ? 'rgba(255,255,255,.17)' : C.salt }}>{(wide || !te) && side('తెలుగు', te)}{(wide || te) && side('EN', !te)}</Pressable>
}
