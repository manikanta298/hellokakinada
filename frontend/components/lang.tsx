'use client'
import { useEffect, useState } from 'react'
import { store } from '@/lib/client'
/* Telugu is put over the English page in the browser: the words come from lib/te.ts, and anything under translate="no" (what members wrote) is left alone. Google still reads the English page. */
const KEY = 'hk_lang', ATTR = ['aria-label', 'placeholder', 'title'], SKIP = '[translate=no],script,style,textarea,iframe'
type Was = { en: string; te: string }
const text = new WeakMap<Node, Was>(), attr = new WeakMap<Element, Record<string, Was>>()
let stop: (() => void) | undefined, first = true
function run(tr: (s: string) => string) {
  const en = (n: Node) => { const w = text.get(n), v = n.nodeValue ?? ''; return w && w.te === v ? w.en : v }
  /* Words that React keeps in pieces (“3”, “ posts”) are read together and shown in the first piece. */
  const line = (el: Element) => {
    if (el.closest(SKIP)) return; let set: Node[] = []
    const flush = () => { if (set.length) { const e = set.map(en), all = e.join(''), t = tr(all), same = t === all; set.forEach((n, i) => { const te = same ? e[i] : i ? '' : t; text.set(n, { en: e[i], te }); if (n.nodeValue !== te) n.nodeValue = te }) } set = [] }
    for (const n of el.childNodes) if (n.nodeType === 3) set.push(n); else if (n.nodeType === 1) flush(); flush()
    const o = attr.get(el) ?? {}; for (const a of ATTR) { const v = el.getAttribute(a); if (!v) continue; const e = o[a]?.te === v ? o[a].en : v, te = tr(e); o[a] = { en: e, te }; if (te !== v) el.setAttribute(a, te) } attr.set(el, o)
  }
  const all = (r: Element) => { line(r); r.querySelectorAll('*').forEach(line) }
  const o = new MutationObserver((l) => { const s = new Set<Element>(); for (const m of l) { const e = m.type === 'characterData' ? m.target.parentElement : (m.target as Element); if (e) s.add(e); m.addedNodes.forEach((n) => n.nodeType === 1 && all(n as Element)) } s.forEach((e) => e.isConnected && line(e)) })
  all(document.body); o.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR })
  return () => { o.disconnect(); const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); for (let n = w.nextNode(); n; n = w.nextNode()) { const x = text.get(n); if (x && x.te === n.nodeValue) n.nodeValue = x.en } document.querySelectorAll('*').forEach((e) => { const x = attr.get(e); if (x) for (const [a, v] of Object.entries(x)) if (e.getAttribute(a) === v.te) e.setAttribute(a, v.en) }) }
}
async function show(te: boolean) { stop?.(); stop = undefined; document.documentElement.lang = te ? 'te' : 'en-IN'; if (te) { const { tr } = await import('@/lib/tr'); /* React must have taken over the page first. */ if (first) { first = false; await new Promise((r) => ('requestIdleCallback' in window ? requestIdleCallback(r, { timeout: 700 }) : setTimeout(r, 200))) } if (document.documentElement.lang === 'te' && !stop) stop = run(tr) } }
export function LangSwitch({ className = '' }: { className?: string }) {
  const [te, set] = useState(false)
  useEffect(() => { if (store.get(KEY) === 'te') { set(true); show(true) } return () => { stop?.(); stop = undefined } }, [])
  const on = 'bg-white text-sea-deep lg:bg-sea lg:text-white'
  return <button translate="no" role="switch" aria-checked={te} aria-label="తెలుగు / English" onClick={() => { const v = !te; set(v); store.set(KEY, v ? 'te' : 'en'); show(v) }} className={`flex h-11 shrink-0 items-center rounded-full bg-white/15 p-1 text-[.82rem] font-semibold leading-none lg:bg-salt lg:text-sea ${className}`}><span className={`grid h-9 place-items-center rounded-full px-2.5 ${te ? on + ' max-[480px]:hidden' : ''}`}>తెలుగు</span><span className={`grid h-9 place-items-center rounded-full px-2.5 ${te ? '' : on + ' max-[480px]:hidden'}`}>EN</span></button>
}
