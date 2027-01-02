import { storage } from '../providers/storage.ts'
/* How a member is shown to others: the name, the picture and the blue tick that staff give by hand. */
export const faceSelect = { id: true, name: true, slug: true, avatarKey: true, verifiedAt: true } as const
export const face = (u: { name: string; slug: string; avatarKey: string | null; verifiedAt: Date | null }) => ({ name: u.name, slug: u.slug, photo: u.avatarKey ? storage.url(u.avatarKey) : null, verified: !!u.verifiedAt })
