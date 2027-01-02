/* Which listed town is closest. Worked out on the person's own phone or computer: the position itself is never sent to us. */
export function closest(list: { slug: string; lat?: number | null; lng?: number | null }[], lat: number, lng: number) {
  const r = Math.PI / 180; let best: string | null = null, d = 70
  for (const l of list) if (l.lat != null && l.lng != null) { const x = (l.lng - lng) * r * Math.cos(((l.lat + lat) / 2) * r), y = (l.lat - lat) * r, k = Math.sqrt(x * x + y * y) * 6371; if (k < d) { d = k; best = l.slug } } return best
}
