import { Worker } from 'node:worker_threads'
/* iPhone photos (HEIC, HEIF). The image library has no licence to open them, so libheif does, in a thread of its own: the API keeps answering meanwhile. One at a time, because a large photo needs much memory. */
const code = `const { parentPort, workerData } = require('node:worker_threads'); (async () => {
  const [one] = await require('heic-decode').all({ buffer: Buffer.from(workerData.file) }); if (!one || one.width * one.height > workerData.max) throw new Error('size')
  const { width, height, data } = await one.decode(); const out = new Uint8Array(data); parentPort.postMessage({ width, height, data: out }, [out.buffer])
})().catch((e) => parentPort.postMessage({ error: String(e && e.message || e) }))`
let line: Promise<unknown> = Promise.resolve()
export const isHeic = (b: Buffer) => b.toString('latin1', 4, 8) === 'ftyp' && /^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(b.toString('latin1', 8, 12))
export function readHeic(file: Buffer, max: number): Promise<{ data: Buffer; width: number; height: number }> {
  const run = () => new Promise<{ data: Buffer; width: number; height: number }>((ok, no) => {
    const w = new Worker(code, { eval: true, execArgv: [], workerData: { file: new Uint8Array(file), max } }), t = setTimeout(() => { no(new Error('time')); void w.terminate() }, 45_000)
    w.once('message', (m) => { clearTimeout(t); void w.terminate(); m.error ? no(new Error(m.error)) : ok({ width: m.width, height: m.height, data: Buffer.from(m.data.buffer) }) }); w.once('error', (e) => { clearTimeout(t); no(e) })
  })
  const r = line.then(run, run); line = r.catch(() => {}); return r
}
