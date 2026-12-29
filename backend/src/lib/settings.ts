import { z } from 'zod'
import { db, json } from './db.ts'
export const HOME = ['jobs', 'shops', 'rent', 'sale', 'diaries', 'events', 'services', 'news', 'categories', 'areas', 'post', 'numbers'] as const
/* Every rule an administrator can change lives here, with its starting value. */
export const settingSchemas = {
  otp: z.object({ expirySec: z.number().int().min(60).max(1800), resendSec: z.array(z.number().int().min(10)).min(1), maxAttempts: z.number().int().min(3).max(10), perNumberHour: z.number().int().min(1), perNumberDay: z.number().int().min(1), perIpHour: z.number().int().min(1) }),
  listing: z.object({ expiryDays: z.object({ BUSINESS: z.number(), JOB: z.number(), PROPERTY_SALE: z.number(), PROPERTY_RENT: z.number(), SERVICE: z.number(), CLASSIFIED: z.number(), EVENT: z.number(), CANDIDATE: z.number() }), phoneVisibility: z.enum(['TAP', 'PUBLIC']), maxPending: z.number().int().min(1), maxFreeListings: z.number().int().min(0), alertEveryHours: z.number().int().min(1).max(168) }),
  lead: z.object({ repeatWithinSec: z.number(), engagedReturnSec: z.number(), engagedStaySec: z.number(), popupDelaySec: z.number(), popupReappearSec: z.number(), popupEnabled: z.boolean(), retentionDays: z.number().int().min(30), consentText: z.string().min(20) }),
  payments: z.object({ refundsEnabled: z.boolean(), expiryReminderDays: z.number().int().min(1) }),
  whatsapp: z.object({ quietStartHour: z.number().min(0).max(23), quietEndHour: z.number().min(0).max(23), maxPerContact7Days: z.number().int().min(1), batchSize: z.number().int().min(1).max(500), sendsPerSecond: z.number().min(0.1).max(80), highVolumeThreshold: z.number().int().min(1), pauseFailurePercent: z.number().min(1).max(100), pauseMinSample: z.number().int().min(5), duplicateDays: z.number().int().min(0), marketingPaise: z.number().min(0), utilityPaise: z.number().min(0) }),
  security: z.object({ autoBlock: z.boolean() }),
  /* Homepage banners: one after another, or only the first. */
  banner: z.object({ slider: z.boolean(), seconds: z.number().int().min(3).max(30) }),
  /* What the homepage shows, in this order. A section with nothing in it is left out by the website. */
  home: z.object({ headline: z.string().trim().min(3, 'Write a headline.').max(80), sections: z.array(z.object({ key: z.enum(HOME), on: z.boolean(), title: z.string().trim().min(2, 'Give every section a name.').max(60) })).refine((v) => new Set(v.map((x) => x.key)).size === HOME.length && v.length === HOME.length, 'Send every section once.'), numbers: z.array(z.object({ number: z.string().trim().regex(/^\+?[0-9 ]{3,16}$/, 'A phone number has only digits.'), label: z.string().trim().min(2, 'Say whose number it is.').max(30) })).max(14) }),
  uploads: z.object({ photoMb: z.number().int().min(1).max(30), videoMb: z.number().int().min(5).max(500), videoKeepDays: z.number().int().min(0) }),
  /* Build numbers of the Android app. Below `minBuild` the app asks for an update and shows nothing else. */
  app: z.object({ latestBuild: z.number().int().min(0), minBuild: z.number().int().min(0), storeUrl: z.string().refine((v) => !v || /^https:\/\//.test(v), 'Use an address that starts with https://') }).refine((v) => v.minBuild <= v.latestBuild, { path: ['minBuild'], message: 'The oldest allowed build cannot be newer than the newest one.' }),
  site: z.object({ supportPhone: z.string(), supportEmail: z.string(), notice: z.string(), noticeLink: z.string() }),
}
export type Settings = { [K in keyof typeof settingSchemas]: z.infer<(typeof settingSchemas)[K]> }
export const defaults: Settings = {
  otp: { expirySec: 300, resendSec: [30, 60, 120], maxAttempts: 5, perNumberHour: 5, perNumberDay: 10, perIpHour: 20 },
  listing: { expiryDays: { BUSINESS: 365, JOB: 30, PROPERTY_SALE: 90, PROPERTY_RENT: 45, SERVICE: 365, CLASSIFIED: 30, EVENT: 0, CANDIDATE: 60 }, phoneVisibility: 'TAP', maxPending: 20, maxFreeListings: 0, alertEveryHours: 12 },
  lead: { repeatWithinSec: 60, engagedReturnSec: 300, engagedStaySec: 10, popupDelaySec: 8, popupReappearSec: 300, popupEnabled: true, retentionDays: 365, consentText: 'By submitting your mobile number you agree to our Privacy Policy and consent to be contacted by the owner of this listing by phone, SMS or WhatsApp about this listing.' },
  payments: { refundsEnabled: false, expiryReminderDays: 7 },
  whatsapp: { quietStartHour: 21, quietEndHour: 9, maxPerContact7Days: 2, batchSize: 50, sendsPerSecond: 10, highVolumeThreshold: 1000, pauseFailurePercent: 15, pauseMinSample: 50, duplicateDays: 7, marketingPaise: 86.31, utilityPaise: 11.5 },
  security: { autoBlock: true },
  banner: { slider: true, seconds: 6 },
  home: { headline: 'What do you need in Kakinada today?', sections: ([['jobs', 'Latest jobs'], ['shops', 'Shops and businesses'], ['rent', 'Homes for rent'], ['sale', 'Property for sale'], ['diaries', 'HK Diaries'], ['events', 'Events in Kakinada'], ['services', 'Local services'], ['news', 'Local news'], ['categories', 'All categories'], ['areas', 'Find by area'], ['post', 'Own a business in Kakinada?'], ['numbers', 'Important numbers']] as const).map(([key, title]) => ({ key, title, on: true })), numbers: [['112', 'Emergency'], ['100', 'Police'], ['108', 'Ambulance'], ['101', 'Fire'], ['1912', 'Electricity'], ['181', 'Women'], ['1098', 'Children']].map(([number, label]) => ({ number, label })) },
  uploads: { photoMb: 15, videoMb: 100, videoKeepDays: 0 },
  app: { latestBuild: 0, minBuild: 0, storeUrl: 'https://play.google.com/store/apps/details?id=in.hellokakinada.app' },
  site: { supportPhone: '', supportEmail: '', notice: '', noticeLink: '' },
}
export async function setting<K extends keyof Settings>(key: K): Promise<Settings[K]> { const r = await db.setting.findUnique({ where: { key } }); return { ...defaults[key], ...json(r?.value, {}) } as Settings[K] }
