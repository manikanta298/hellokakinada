/* The video id in any normal YouTube link: watch, share (youtu.be), Shorts, live and embed. Null for anything else, a channel link included. */
export function youtubeId(link: string): string | null {
  let u: URL; try { u = new URL(/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`) } catch { return null }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), path = u.pathname.split('/').filter(Boolean)
  const id = host === 'youtu.be' ? path[0] : host === 'youtube.com' || host === 'youtube-nocookie.com' ? (path[0] === 'watch' ? u.searchParams.get('v') : ['shorts', 'live', 'embed'].includes(path[0]) ? path[1] : null) : null
  return id && /^[\w-]{11}$/.test(id) ? id : null
}
