import { store } from './client'
/* Small sounds in the messages: a soft tick for typing and a whoosh for sending. The computer's or phone's own volume applies. */
const KEY = 'hk_sounds', kept: Record<string, HTMLAudioElement> = {}; let last = 0
export const soundsOn = () => store.get(KEY) !== 'off'
export const setSounds = (on: boolean) => store.set(KEY, on ? 'on' : 'off')
export function play(name: 'tick' | 'send') { if (!soundsOn()) return; const now = Date.now(); if (name === 'tick' && now - last < 45) return; last = now; const a = (kept[name] ??= new Audio(`/sounds/${name}.wav`)); a.volume = name === 'tick' ? 0.35 : 0.5; a.currentTime = 0; a.play().catch(() => {}) }
