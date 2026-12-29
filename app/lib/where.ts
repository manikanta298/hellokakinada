/* Links inside notices are website paths; this maps them to screens. */
export const screen = (l?: string | null) => {
  const m = l?.match(/^\/listing\/([^/]+)/), w = l?.match(/with=([\w-]+)/)?.[1], about = l?.match(/listing=([\w-]+)/)?.[1]
  return m ? `/listing/${m[1]}` : l?.includes('leads') ? '/leads' : l?.includes('payments') ? '/payments' : l?.includes('messages') ? (w ? `/talk/${w}${about ? `?listing=${about}` : ''}` : '/messages') : l?.startsWith('/search') ? `/search?t=${Date.now()}&${l.split('?')[1] ?? ''}` : l?.includes('/ads') ? '/ads' : l?.includes('listings') ? '/my-listings' : '/notifications'
}
