/* A resume is what its content says, not what it is called: PDF, or a Word file without macros. */
export const RESUME_MAX = 1024 * 1024
const TYPES = { pdf: 'application/pdf', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' } as const
const has = (b: Buffer, s: string, enc: BufferEncoding = 'latin1') => b.includes(Buffer.from(s, enc))
export function resumeType(b: Buffer, name: string, mime: string): string | null {
  const ext = name.toLowerCase().split('.').pop() as keyof typeof TYPES; if (!name.includes('.') || !Object.hasOwn(TYPES, ext)) return null
  /* Some phones and browsers send no type, or a general one. Any other type must match the name. */
  if (mime && !['application/octet-stream', TYPES[ext]].includes(mime)) return null
  const ok = ext === 'pdf' ? b.toString('latin1', 0, 5) === '%PDF-' && b.toString('latin1', Math.max(0, b.length - 2048)).includes('%%EOF')
    : ext === 'doc' ? b.toString('hex', 0, 8) === 'd0cf11e0a1b11ae1' && has(b, 'WordDocument', 'utf16le')
    : b.toString('hex', 0, 4) === '504b0304' && has(b, '[Content_Types].xml') && has(b, 'word/document.xml') && !has(b, 'vbaProject.bin')
  return ok ? TYPES[ext] : null
}
export const safeName = (n: string) => n.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e]/g, '_').replace(/^\.+/, '').slice(-120) || 'resume'
