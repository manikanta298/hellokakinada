import { BadgeCheck } from 'lucide-react'
const TONES = ['bg-[#d8ecfb] text-sea-deep', 'bg-[#d3f2e0] text-[#0c5a34]', 'bg-[#ffe3d3] text-[#8a3a12]', 'bg-[#e9e4ff] text-[#4a34a0]', 'bg-[#ffe9bf] text-[#6f4a00]']
/* A member's picture, or the first letter of the name in the same colour everywhere. */
export const Face = ({ name, photo, className = 'size-12 text-[1.1rem]' }: { name: string; photo?: string | null; className?: string }) => photo ? <img src={photo} alt="" className={`shrink-0 rounded-full bg-salt object-cover ${className}`} /> : <span aria-hidden className={`grid shrink-0 place-items-center rounded-full font-bold ${className} ${TONES[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length]}`}>{[...name.trim()][0]?.toUpperCase() ?? '?'}</span>
/* Given by staff by hand, never by the system. */
export const Tick = ({ on, size = 18 }: { on?: boolean; size?: number }) => on ? <BadgeCheck size={size} className="inline-block shrink-0 fill-sea align-[-3px] text-white" aria-label="Verified" role="img" /> : null
