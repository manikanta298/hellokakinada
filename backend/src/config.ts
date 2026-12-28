import { existsSync } from 'node:fs'
import { z } from 'zod'
if (existsSync('.env') && process.env.NODE_ENV !== 'test') process.loadEnvFile('.env')
const s = z.string().default('')
const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  API_URL: z.string().default('http://localhost:4000'),
  WEB_URL: z.string().default('http://localhost:3000'),
  ADMIN_URL: z.string().default('http://localhost:3001'),
  APP_SECRET: z.string().min(32),
  COOKIE_DOMAIN: s, TRUST_PROXY: z.coerce.number().default(0),
  OTP_PROVIDER: z.enum(['console', 'email', 'msg91']).default('console'), MSG91_AUTH_KEY: s, MSG91_OTP_TEMPLATE_ID: s,
  PAYMENT_PROVIDER: z.enum(['mock', 'razorpay', 'off']).default('mock'), RAZORPAY_KEY_ID: s, RAZORPAY_KEY_SECRET: s, RAZORPAY_WEBHOOK_SECRET: s,
  WHATSAPP_PROVIDER: z.enum(['mock', 'meta', 'off']).default('mock'), WHATSAPP_PHONE_NUMBER_ID: s, WHATSAPP_BUSINESS_ACCOUNT_ID: s,
  WHATSAPP_ACCESS_TOKEN: s, WHATSAPP_APP_SECRET: s, WHATSAPP_VERIFY_TOKEN: s, WHATSAPP_API_VERSION: z.string().default('v24.0'),
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'), UPLOAD_DIR: z.string().default('./uploads'),
  S3_ENDPOINT: s, S3_BUCKET: s, S3_ACCESS_KEY_ID: s, S3_SECRET_ACCESS_KEY: s, S3_PUBLIC_URL: s,
  /* The public id of our Google project (Firebase “Hello Kakinada”). It is no secret: every browser and app sees it. */
  GOOGLE_CLIENT_IDS: z.string().default('').transform((v) => v || (process.env.NODE_ENV === 'test' ? '' : '697268748501-5ii3d340o8cbh5pl85h9ceml901gsdfm.apps.googleusercontent.com')),
  /* Where enquiries are copied: off, webhook (a Google Apps Script web app) or sheets (Google Sheets API with a service account). */
  LEAD_FORWARD_PROVIDER: z.enum(['off', 'webhook', 'sheets']).default('off'), LEAD_WEBHOOK_URL: s, LEAD_WEBHOOK_SECRET: s, GOOGLE_SHEET_ID: s, GOOGLE_SHEET_TAB: z.string().default('Leads'),
  ONESIGNAL_APP_ID: s, ONESIGNAL_API_KEY: s, GOOGLE_SERVICE_ACCOUNT_JSON: s, GA4_PROPERTY_ID: s, MSG91_WEBHOOK_SECRET: s, CRON_SECRET: s, API_DOCS: s,
  /* 1: the API also does the background work (shared hosting). 0: a separate worker does (Docker, pm2). */
  JOBS_IN_API: z.enum(['0', '1']).default('1'),
  /* The old WordPress site: see modules/oldsite.ts. Empty once everything is brought over. */
  WP_ROOT: s, WP_DATABASE_URL: s, WP_UPLOADS: s, WP_PREFIX: s, WP_SITE: s,
  /* Only tests change these three. */
  RAZORPAY_API: z.string().default('https://api.razorpay.com/v1'), MSG91_API: z.string().default('https://control.msg91.com/api/v5'), GRAPH_API: z.string().default('https://graph.facebook.com'),
  /* Either one SMTP_URL, or the mailbox address and its password. */
  SMTP_URL: s, SMTP_HOST: z.string().default('smtp.hostinger.com'), SMTP_PORT: z.coerce.number().default(465), SMTP_USER: s, SMTP_PASSWORD: s, MAIL_FROM: s,
})
export const env = Env.parse(process.env)
export const isProd = env.NODE_ENV === 'production'

/* A production server must never start with a stand-in provider or a half-filled real one. */
if (isProd) {
  const bad: string[] = []
  const need = (on: boolean, keys: (keyof typeof env)[]) => { if (on) for (const k of keys) if (!env[k]) bad.push(`${k} is empty`) }
  if (env.OTP_PROVIDER === 'console') bad.push('OTP_PROVIDER=console')
  if (env.PAYMENT_PROVIDER === 'mock') bad.push('PAYMENT_PROVIDER=mock')
  if (env.WHATSAPP_PROVIDER === 'mock') bad.push('WHATSAPP_PROVIDER=mock')
  if (env.APP_SECRET.startsWith('development')) bad.push('APP_SECRET is the development value')
  if (!env.API_URL.startsWith('https://')) bad.push('API_URL is not https')
  need(env.OTP_PROVIDER === 'msg91', ['MSG91_AUTH_KEY', 'MSG91_OTP_TEMPLATE_ID'])
  if (env.OTP_PROVIDER === 'email' && !env.SMTP_URL) need(true, ['SMTP_USER', 'SMTP_PASSWORD'])
  need(env.PAYMENT_PROVIDER === 'razorpay', ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'])
  need(env.WHATSAPP_PROVIDER === 'meta', ['WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_APP_SECRET', 'WHATSAPP_VERIFY_TOKEN'])
  need(env.STORAGE_PROVIDER === 's3', ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_URL'])
  need(env.LEAD_FORWARD_PROVIDER === 'webhook', ['LEAD_WEBHOOK_URL', 'LEAD_WEBHOOK_SECRET'])
  need(env.LEAD_FORWARD_PROVIDER === 'sheets', ['GOOGLE_SHEET_ID', 'GOOGLE_SERVICE_ACCOUNT_JSON'])
  need(!!env.GA4_PROPERTY_ID, ['GOOGLE_SERVICE_ACCOUNT_JSON'])
  if (env.RAZORPAY_API !== 'https://api.razorpay.com/v1' || env.MSG91_API !== 'https://control.msg91.com/api/v5' || env.GRAPH_API !== 'https://graph.facebook.com') bad.push('A provider address was changed')
  if (bad.length) { console.error('Refusing to start in production:\n - ' + bad.join('\n - ')); process.exit(1) }
}
