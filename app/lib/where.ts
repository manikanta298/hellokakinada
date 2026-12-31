import { Linking } from 'react-native'
/* Links inside notices are website paths; this maps them to screens. */
/* Staff notices open the admin panel, which is a website. Only our own addresses are opened. */
export const openLink = (l: string | null | undefined, push: (p: any) => void) => { const to = screen(l); if (!to.startsWith('https://')) return push(to); if (/^https:\/\/([\w-]+\.)?hellokakinada\.in\//.test(to)) Linking.openURL(to).catch(() => {}) }
export const screen = (l?: string | null) => {
  const m = l?.match(/^\/listing\/([^/]+)/), w = l?.match(/with=([\w-]+)/)?.[1], about = l?.match(/listing=([\w-]+)/)?.[1]
  if (l?.startsWith('https://')) return l
  return m ? `/listing/${m[1]}` : l?.includes('leads') ? '/leads' : l?.includes('payments') ? '/payments' : l?.includes('messages') ? (w ? `/talk/${w}${about ? `?listing=${about}` : ''}` : '/messages') : l?.startsWith('/search') ? `/search?t=${Date.now()}&${l.split('?')[1] ?? ''}` : l?.startsWith('/diaries') ? '/diaries' : l?.includes('/ads') ? '/ads' : l?.includes('listings') ? '/my-listings' : '/notifications'
}
