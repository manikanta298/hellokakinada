import { TE } from './te'
/* Turns one line of the screen into Telugu. A line that is not in the list stays as it is, so what members write is never changed by guesswork. The same file is in the website and the app. */
const esc = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&')
const SHAPES = Object.entries(TE).filter(([k]) => k.includes('{0}')).sort((a, b) => b[0].length - a[0].length).map(([k, v]) => ({ re: new RegExp('^' + esc(k).replace(/\{\d\}/g, '(.+?)') + '$'), at: [...k.matchAll(/\{(\d)\}/g)].map((m) => m[1]), v }))
const MON: Record<string, string> = { Jan: 'జనవరి', Feb: 'ఫిబ్రవరి', Mar: 'మార్చి', Apr: 'ఏప్రిల్', May: 'మే', Jun: 'జూన్', Jul: 'జులై', Aug: 'ఆగస్టు', Sep: 'సెప్టెంబర్', Sept: 'సెప్టెంబర్', Oct: 'అక్టోబర్', Nov: 'నవంబర్', Dec: 'డిసెంబర్' }, WEEK: Record<string, string> = { Mon: 'సోమ', Tue: 'మంగళ', Wed: 'బుధ', Thu: 'గురు', Fri: 'శుక్ర', Sat: 'శని', Sun: 'ఆది' }
const DATE = /^(?:(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? )?(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)[a-z]*( \d{4})?(,? .*\d:\d\d.*)?$/
const kept = new Map<string, string>()
export function tr(s: string): string {
  if (!/[A-Za-z]/.test(s) || s.length > 420) return s; const old = kept.get(s); if (old !== undefined) return old
  const w = s.replace(/\s+/g, ' ').trim(), put = (x: string) => { const r = x === w ? s : (/^\s/.test(s) ? ' ' : '') + x + (/\s$/.test(s) ? ' ' : ''); if (kept.size > 3000) kept.clear(); kept.set(s, r); return r }
  if (Object.hasOwn(TE, w)) return put(TE[w]); const d = DATE.exec(w); if (d) return put(`${d[1] ? WEEK[d[1]] + ', ' : ''}${d[2]} ${MON[d[3]]}${d[4] ?? ''}${d[5] ?? ''}`)
  if (w.includes(' · ')) return put(w.split(' · ').map(tr).join(' · '))
  for (const p of SHAPES) { const m = p.re.exec(w); if (m) return put(p.v.replace(/\{(\d)\}/g, (_, n) => { const x = m[p.at.indexOf(n) + 1]; return tr(x) })) }
  return put(w)
}
