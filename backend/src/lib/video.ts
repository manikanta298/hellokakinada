import { open } from 'node:fs/promises'
/* Checks an MP4 or MOV file by its own structure, without a video program (the shared host has none), and removes the place and device details phones write into it. */
type Box = { type: string; at: number; head: number; size: number }
const HAS_CHILDREN = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl'])
const BRANDS = /^(isom|iso[2-9]|mp4[12]|avc1|qt  |M4V |M4VP|MSNV|mmp4|3gp\w|3g2\w|dash|hvc1|f4v )$/
export class NotVideo extends Error {}
const boxes = (b: Buffer, from: number, to: number): Box[] => { const out: Box[] = []; let p = from; while (p + 8 <= to) { let size = b.readUInt32BE(p), head = 8; if (size === 1) { if (p + 16 > to) break; size = Number(b.readBigUInt64BE(p + 8)); head = 16 } else if (size === 0) size = to - p; if (size < head || p + size > to) break; out.push({ type: b.toString('latin1', p + 4, p + 8), at: p, head, size }); p += size } return out }
export async function checkVideo(path: string): Promise<{ width: number; height: number; seconds: number; codec: string }> {
  const f = await open(path, 'r+')
  try {
    const { size } = await f.stat(), h = Buffer.alloc(16), top: { type: string; at: number; head: number; size: number }[] = []; let p = 0
    while (p + 8 <= size && top.length < 5000) { const { bytesRead } = await f.read(h, 0, 16, p); let n = h.readUInt32BE(0), head = 8; if (n === 1 && bytesRead === 16) { n = Number(h.readBigUInt64BE(8)); head = 16 } else if (n === 0) n = size - p; if (n < head || p + n > size) throw new NotVideo('incomplete'); top.push({ type: h.toString('latin1', 4, 8), at: p, head, size: n }); p += n }
    const ftyp = top[0]; if (ftyp?.type !== 'ftyp' || ftyp.size > 4096 || ftyp.size < 16) throw new NotVideo('not a video'); const fb = Buffer.alloc(ftyp.size); await f.read(fb, 0, ftyp.size, 0)
    const brands = [fb.toString('latin1', 8, 12)]; for (let i = 16; i + 4 <= fb.length; i += 4) brands.push(fb.toString('latin1', i, i + 4)); if (!brands.some((x) => BRANDS.test(x))) throw new NotVideo('not a video')
    const moov = top.find((x) => x.type === 'moov'); if (!moov || !top.some((x) => x.type === 'mdat') || moov.size > 32 * 1024 * 1024) throw new NotVideo('incomplete')
    const m = Buffer.alloc(moov.size); await f.read(m, 0, moov.size, moov.at)
    let seconds = 0, width = 0, height = 0, codec = ''; const hide: number[] = []
    const walk = (from: number, to: number, track: { video?: boolean; w?: number; h?: number; codec?: string }) => { for (const b of boxes(m, from, to)) {
      const s = b.at + b.head, end = b.at + b.size
      if (b.type === 'udta' || b.type === 'meta' || b.type === 'uuid') { hide.push(b.at + 4); continue }
      if (b.type === 'mvhd' && end - s >= 24) { const v1 = m[s] === 1, scale = m.readUInt32BE(s + (v1 ? 20 : 12)); if (scale && (!v1 || end - s >= 32)) seconds = (v1 ? Number(m.readBigUInt64BE(s + 24)) : m.readUInt32BE(s + 16)) / scale }
      if (b.type === 'tkhd' && end - s >= 84) { track.w = m.readUInt32BE(end - 8) / 65536; track.h = m.readUInt32BE(end - 4) / 65536; /* A phone held upright stores the picture lying down and a quarter turn. */ if (m.readInt32BE(end - 44) === 0) [track.w, track.h] = [track.h, track.w] }
      if (b.type === 'hdlr' && end - s >= 12 && m.toString('latin1', s + 8, s + 12) === 'vide') track.video = true
      if (b.type === 'stsd' && end - s >= 16) track.codec = m.toString('latin1', s + 12, s + 16)
      if (HAS_CHILDREN.has(b.type)) { const t = b.type === 'trak' ? {} : track; walk(s, end, t); if (b.type === 'trak' && (t as any).video && !codec) { const v = t as any; width = Math.round(v.w ?? 0); height = Math.round(v.h ?? 0); codec = v.codec ?? '' } }
    } }
    walk(moov.head, moov.size, {}); if (!/^(avc[1-4]|hvc1|hev1|dvh1|dvhe|mp4v|vp09|av01)$/.test(codec)) throw new NotVideo('no picture track')
    /* A box called "free" is skipped by every player, so the details inside are blanked without moving anything else. */
    for (const at of hide) { const size = m.readUInt32BE(at - 4); m.write('free', at, 'latin1'); if (size > 8) m.fill(0, at + 4, at - 4 + size) }
    if (hide.length) await f.write(m, 0, moov.size, moov.at); for (const t of top) if (t.head === 8 && (t.type === 'udta' || t.type === 'meta' || t.type === 'uuid')) await f.write(Buffer.concat([Buffer.from('free'), Buffer.alloc(Math.min(t.size, 1 << 20) - 8)]), 0, undefined, t.at + 4)
    return { width, height, seconds, codec }
  } finally { await f.close() }
}
