import { Linking, Platform, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { WEB } from '@/lib/api'
import { Link } from './ui'
/* Plays inside the app. YouTube refuses players that do not say which site they belong to, so the page is given the website's address. */
export function Video({ id, title }: { id: string; title: string }) {
  const html = `<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>html,body{margin:0;height:100%;background:#0d2538}iframe{border:0;width:100%;height:100%}</style><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?playsinline=1&rel=0" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`
  return <View>{Platform.OS !== 'web' && <View style={{ aspectRatio: 16 / 9, borderRadius: 20, overflow: 'hidden' }}><WebView accessibilityLabel={title} source={{ html, baseUrl: WEB }} originWhitelist={['*']} allowsFullscreenVideo allowsInlineMediaPlayback scrollEnabled={false} setSupportMultipleWindows={false} onShouldStartLoadWithRequest={(r) => { if (!r.isTopFrame || r.url.startsWith(WEB) || r.url === 'about:blank') return true; Linking.openURL(r.url).catch(() => {}); return false }} /></View>}<Link label="Open the video in YouTube" onPress={() => Linking.openURL(`https://youtu.be/${id}`).catch(() => {})} /></View>
}
