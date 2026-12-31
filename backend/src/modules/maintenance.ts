import { db, json } from '../lib/db.ts'
import { notify } from '../lib/notify.ts'
import { releaseStale } from '../lib/queue.ts'
import { setting } from '../lib/settings.ts'
import { addDays } from '../lib/util.ts'
import { storage } from '../providers/storage.ts'
import { announce } from './announce.ts'
import { runAlerts } from './owner.ts'
import { setStatus, type Benefits } from './listings.ts'
/* Safe to run as often as you like: every step looks at the current state and dedupes its messages. */
export async function maintenance(now = new Date()) {
  await releaseStale()
  for (const l of await db.listing.findMany({ where: { status: 'PUBLISHED', expiresAt: { lte: now } }, take: 500 })) await db.$transaction(async (tx) => { await setStatus(tx, l, 'EXPIRED', null, 'Reached its end date'); await notify({ userId: l.ownerId, type: 'LISTING', title: 'Your listing has expired', body: `Renew “${l.title}” to show it again.`, link: '/dashboard/listings/', dedupeKey: `expired:${l.id}:${l.expiresAt!.getTime()}` }, tx) })
  await db.listing.updateMany({ where: { featuredUntil: { lte: now } }, data: { featuredUntil: null } })
  await db.subscription.updateMany({ where: { status: 'ACTIVE', endsAt: { lte: now } }, data: { status: 'EXPIRED' } })
  await db.advertisement.updateMany({ where: { status: { in: ['APPROVED', 'PAUSED'] }, endsAt: { lte: now } }, data: { status: 'ENDED' } })
  const { expiryReminderDays } = await setting('payments')
  for (const s of await db.subscription.findMany({ where: { status: 'ACTIVE', reminderSentAt: null, cancelledAt: null, endsAt: { lte: addDays(now, expiryReminderDays) } }, include: { plan: true, listing: true }, take: 500 })) { const renewed = await db.subscription.findFirst({ where: { listingId: s.listingId, planId: s.planId, status: 'ACTIVE', startsAt: { gte: s.endsAt! } } }); if (!renewed) await notify({ userId: s.listing.ownerId, type: 'SUBSCRIPTION', title: `${s.plan.name} ends soon`, body: `The plan for “${s.listing.title}” ends on ${s.endsAt!.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata' })}.`, link: '/dashboard/payments/', dedupeKey: `subend:${s.id}` }); await db.subscription.update({ where: { id: s.id }, data: { reminderSentAt: now } }) }
  /* Weekly lead report, promised in Business Plus. */
  const week = Math.floor((now.getTime() / 86400_000 + 3) / 7)
  for (const s of await db.subscription.findMany({ where: { status: 'ACTIVE', startsAt: { lte: now }, endsAt: { gt: now } }, include: { listing: true } })) if (json<Partial<Benefits>>(s.benefits, {}).leadReport) { const g = await db.lead.groupBy({ by: ['type'], where: { listingId: s.listingId, createdAt: { gt: addDays(now, -7) } }, _count: true }); await notify({ userId: s.listing.ownerId, type: 'LEAD', title: 'Your weekly lead report', body: `“${s.listing.title}”: ${g.length ? g.map((x) => `${x._count} ${x.type.toLowerCase().replace('_', ' ')}`).join(', ') : 'no new leads'} in the last 7 days.`, link: '/dashboard/leads/', dedupeKey: `report:${s.listingId}:${week}` }) }
  await runAlerts(now)
  /* A few seconds back, so that a job whose saving is not finished yet is not passed over. */
  await announce(new Date(now.getTime() - 10_000))
  await db.otpEvent.deleteMany({ where: { createdAt: { lt: addDays(now, -90) } } })
  /* Personal details in old leads are erased; the anonymous counts stay. */
  const { retentionDays } = await setting('lead')
  await db.lead.updateMany({ where: { createdAt: { lt: addDays(now, -retentionDays) }, anonymisedAt: null }, data: { name: null, phone: null, message: null, visitorKey: null, anonymisedAt: now } })
  await db.resume.deleteMany({ where: { lead: { anonymisedAt: { not: null } } } })
  await tidyVideos(now)
  await db.securityEvent.deleteMany({ where: { createdAt: { lt: addDays(now, -90) } } }); await db.blockedIp.deleteMany({ where: { until: { lt: now } } }); await db.setting.deleteMany({ where: { key: { startsWith: 'sec:' }, updatedAt: { lt: addDays(now, -3) } } })
  await db.session.deleteMany({ where: { expiresAt: { lt: now } } }); await db.authTicket.deleteMany({ where: { expiresAt: { lt: addDays(now, -1) } } }); await db.guestPhone.deleteMany({ where: { updatedAt: { lt: addDays(now, -180) } } }); await db.rateLimit.deleteMany({ where: { windowStart: { lt: addDays(now, -2) } } }); await db.otpChallenge.deleteMany({ where: { createdAt: { lt: addDays(now, -90) } } }); await db.backgroundJob.deleteMany({ where: { status: 'DONE', createdAt: { lt: addDays(now, -14) } } })
}
/* Videos fill the disk quickly. One that was uploaded but never used goes after two days. One in use goes only when the owner set a number of days in Settings. */
async function tidyVideos(now: Date) {
  const { videoKeepDays: days } = await setting('uploads'), video = { mime: { startsWith: 'video/' } }
  const old = await db.media.findMany({ where: { ...video, OR: [{ listingImage: null, diaryMedia: null, createdAt: { lt: addDays(now, -2) } }, ...(days ? [{ createdAt: { lt: addDays(now, -days) } }] : [])] }, take: 200 })
  for (const m of old) { await db.$transaction([db.listingImage.deleteMany({ where: { mediaId: m.id } }), db.diaryMedia.deleteMany({ where: { mediaId: m.id } }), db.media.delete({ where: { id: m.id } })]); await storage.remove(m.key).catch((e) => console.error('[media] file not removed', m.key, e.message)) }
  /* A post whose only video is gone has nothing left to show. */
  if (old.length) await db.diaryPost.updateMany({ where: { published: true, media: { none: {} } }, data: { published: false } })
}
