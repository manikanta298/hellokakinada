import MCI from '@expo/vector-icons/MaterialCommunityIcons'
import { Image } from 'expo-image'
import { View } from 'react-native'
import { C, T } from './ui'
const TONES = [['#d8ecfb', '#0b4f83'], ['#d3f2e0', '#0c5a34'], ['#ffe3d3', '#8a3a12'], ['#e9e4ff', '#4a34a0'], ['#ffe9bf', '#6f4a00']]
/* A member's picture, or the first letter of the name in a round spot, the same colour for the same person everywhere. */
export const Face = ({ name, photo, s = 50 }: { name: string; photo?: string | null; s?: number }) => { const [bg, c] = TONES[[...name].reduce((a, x) => a + x.charCodeAt(0), 0) % TONES.length]; return photo ? <Image source={photo} accessible={false} contentFit="cover" style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: C.salt }} /> : <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: s, height: s, borderRadius: s / 2, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}><T b c={c} style={{ fontSize: s * 0.38, lineHeight: s * 0.56 }}>{[...name.trim()][0]?.toUpperCase() ?? '?'}</T></View> }
/* Given by staff by hand, never by the system. */
export const Tick = ({ on, s = 17 }: { on?: boolean; s?: number }) => on ? <MCI name="check-decagram" size={s} color={C.sea} accessibilityLabel="Verified" /> : null
