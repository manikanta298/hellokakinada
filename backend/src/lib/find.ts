import { db } from './db.ts'
/* Word search on our own server, without an outside service: every published listing's words are kept in memory and compared with what was typed. Small spelling slips still find the right thing, and common Telugu words find English listings. Good for some tens of thousands of listings; beyond that, a search engine of its own. */
type Doc = { id: string; words: Map<string, number> }
type Index = { mark: string; docs: Doc[]; vocab: string[] }
let kept: Index | undefined, building: Promise<Index> | undefined
const TELUGU: Record<string, string> = { ఉద్యోగం: 'job', ఉద్యోగాలు: 'job', జాబ్: 'job', పని: 'job', అద్దె: 'rent', ఇల్లు: 'house', ఇళ్ళు: 'house', ఇళ్లు: 'house', స్థలం: 'land', స్థలాలు: 'land', పొలం: 'land', హోటల్: 'hotel', హోటళ్ళు: 'hotel', రెస్టారెంట్: 'restaurant', ఆసుపత్రి: 'hospital', హాస్పిటల్: 'hospital', డాక్టర్: 'doctor', స్కూల్: 'school', కాలేజీ: 'college', బట్టలు: 'clothing', బంగారం: 'gold', మొబైల్: 'mobile', కారు: 'car', బైక్: 'bike', జిమ్: 'gym', కిరాణా: 'groceries', పెళ్ళి: 'wedding', పెళ్లి: 'wedding', హాస్టల్: 'hostel', గది: 'room', డ్రైవర్: 'driver', టీచర్: 'teacher', అకౌంటెంట్: 'accountant', కాకినాడ: 'kakinada', తుని: 'tuni', పిఠాపురం: 'pithapuram', సామర్లకోట: 'samalkota', పెద్దాపురం: 'peddapuram', రాజమండ్రి: 'rajamahendravaram', రాజమహేంద్రవరం: 'rajamahendravaram', ఏలేశ్వరం: 'yeleswaram' }
const SAME: Record<string, string> = { rajahmundry: 'rajamahendravaram', rajamundry: 'rajamahendravaram', samarlakota: 'samalkota', flat: 'apartment', plot: 'land', plots: 'land', jobs: 'job', hotels: 'hotel' }
export const words = (s: string) => (s.normalize('NFKC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).slice(0, 400)
/* How many letters have to change, be added, dropped or swapped; stops early past the limit. */
export function slips(a: string, b: string, max: number) {
  if (Math.abs(a.length - b.length) > max) return max + 1; let p2: number[] = [], p = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) { const c = [i]; let low = i; for (let j = 1; j <= b.length; j++) { let v = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1); c.push(v); if (v < low) low = v } if (low > max) return max + 1; p2 = p; p = c } return p[b.length]
}
async function build(mark: string): Promise<Index> {
  const rows = await db.listing.findMany({ where: { status: 'PUBLISHED' }, select: { id: true, title: true, description: true, contactName: true, address: true, category: { select: { name: true } }, location: { select: { name: true } }, job: { select: { company: true, jobType: true } }, property: { select: { propertyType: true } } } }), vocab = new Set<string>()
  const docs = rows.map((l) => { const m = new Map<string, number>(), put = (s: string | null | undefined, w: number) => { for (const x of words(s ?? '')) { if (w > (m.get(x) ?? 0)) m.set(x, w); vocab.add(x) } }; put(l.title, 5); put(l.category.name, 4); put(l.job?.company, 4); put(l.job?.jobType, 3); put(l.property?.propertyType, 3); put(l.location?.name, 3); put(l.contactName, 3); put(l.address, 2); put(l.description, 1); return { id: l.id, words: m } })
  return { mark, docs, vocab: [...vocab] }
}
async function index() {
  const a = await db.listing.aggregate({ where: { status: 'PUBLISHED' }, _count: true, _max: { updatedAt: true } }), mark = `${a._count}|${a._max.updatedAt?.getTime()}|${Math.floor(Date.now() / 600_000)}`
  if (kept?.mark === mark) return kept; building ??= build(mark).finally(() => { building = undefined }); return (kept = await building)
}
/* Which known words a typed word may stand for, with how well each fits. Slips are looked at only when nothing fits as typed. */
function fits(typed: string, vocab: string[]) {
  const w = TELUGU[typed] ?? SAME[typed] ?? typed, out = new Map<string, number>(); for (const v of vocab) if (v === w) out.set(v, 1); else if (w.length > 1 && v.startsWith(w)) out.set(v, 0.8); else if (w.length > 2 && v.includes(w)) out.set(v, 0.5); else if (v.length > 3 && w === v + 's') out.set(v, 0.9)
  if (out.size) return { out, near: undefined }; const max = w.length < 4 ? 0 : w.length < 7 ? 1 : 2; let best = max + 1, near = ''
  if (max) for (const v of vocab) { if (v.length < 4 || /\d/.test(v)) continue; const n = slips(w, v, max); if (n > max) continue; out.set(v, n === 1 ? 0.6 : 0.4); if (n < best || (n === best && v[0] === w[0] && near[0] !== w[0])) { best = n; near = v } }
  /* Only the closest spellings count. */
  for (const [v] of out) if (slips(w, v, max) > best) out.delete(v); return { out, near: near || undefined }
}
export async function find(q: string): Promise<{ score: Map<string, number>; meant?: string; loose?: boolean }> {
  const typed = [...new Set(words(q))].slice(0, 6), { docs, vocab } = await index(); if (!typed.length) return { score: new Map() }
  const f = typed.map((t) => fits(t, vocab)), run = (need: number) => { const s = new Map<string, number>(); for (const d of docs) { let hit = 0, sum = 0; for (const { out } of f) { let b = 0; for (const [v, k] of out) { const w = d.words.get(v); if (w && w * k > b) b = w * k } if (b) { hit++; sum += b } } if (hit >= need) s.set(d.id, sum + hit * 5) } return s }
  const score = run(typed.length), meant = f.some((x) => x.near) ? typed.map((t, i) => f[i].near ?? t).join(' ') : undefined
  /* Nothing has all the words: what has most of them is better than an empty page. */
  if (!score.size && typed.length > 1) { const some = run(Math.max(1, Math.ceil(typed.length / 2))); if (some.size) return { score: some, meant, loose: true } }
  return { score, meant: score.size ? meant : undefined }
}
/* The start of a word with a slip in it: “pitapu” for Pithapuram. */
const begins = (y: string, v: string) => { const max = y.length < 7 ? 1 : 2; return [-1, 0, 1].some((d) => slips(y, v.slice(0, y.length + d), max) <= max) }
/* Names that fit while someone is still typing. */
export function suggest<T extends { name: string }>(q: string, list: T[], n: number) {
  const t = words(q); return list.map((x) => { const w = words(x.name); let s = 0; for (const k of t) { const y = TELUGU[k] ?? SAME[k] ?? k; let b = 0; for (const v of w) b = Math.max(b, v === y ? 3 : v.startsWith(y) ? 2.5 : y.length > 2 && v.includes(y) ? 1.5 : y.length > 3 && begins(y, v) ? 1 : 0); if (!b) return { x, s: 0 }; s += b } return { x, s } }).filter((r) => r.s > 0).sort((a, b) => b.s - a.s || a.x.name.length - b.x.name.length).slice(0, n).map((r) => r.x)
}
