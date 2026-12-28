import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
/* Poppins has no Telugu letters, so Telugu text uses this one. */
import '@fontsource-variable/anek-telugu/standard.css'
import './globals.css'
import type { Metadata, Viewport } from 'next'
import Link from 'next/link'
import { BottomNav, Header, Logo } from '@/components/header'
import { Analytics, CookieChoice } from '@/components/analytics'
import { PopupAd } from '@/components/ads'
import { Session } from '@/components/ui'
import { meta, SITE } from '@/lib/server'
export const metadata: Metadata = { metadataBase: new URL(SITE), title: { default: 'Hello Kakinada: jobs, homes, shops and services', template: '%s | Hello Kakinada' }, description: 'Find jobs, rentals, property, shops and services in Kakinada District, and add your own listing.', openGraph: { siteName: 'Hello Kakinada', type: 'website', images: ['/art/share.jpg'] } }
export const viewport: Viewport = { themeColor: '#0a66ab' }
export const dynamic = 'force-dynamic'
export default async function Root({ children }: { children: React.ReactNode }) {
  const m = await meta().catch(() => null)
  return <html lang="en-IN"><body><Session>
    <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">Skip to content</a>
    {m?.site.notice && <p className="bg-turmeric px-4 py-2 text-center font-semibold">{m.site.noticeLink ? <a className="underline" href={m.site.noticeLink}>{m.site.notice}</a> : m.site.notice}</p>}
    <Header /><main id="main" className="min-h-[60vh]">{children}</main><PopupAd /><Analytics /><BottomNav />
    <footer className="mt-16 bg-ink pb-32 pt-12 text-white lg:pb-12"><div className="wrap grid gap-8 sm:grid-cols-3">
      <div><Logo light /><p className="mt-3 max-w-[34ch]">Jobs, homes, shops and services in Kakinada District.</p></div>
      <nav aria-label="Browse" className="grid content-start gap-2">{[['/jobs-in-kakinada/', 'Jobs in Kakinada'], ['/listing-category/rent/', 'Houses for rent'], ['/listing-category/real-estate/', 'Property for sale'], ['/categories/', 'All categories'], ['/diaries/', 'HK Diaries']].map(([h, t]) => <Link key={h} href={h} className="hover:underline">{t}</Link>)}</nav>
      <nav aria-label="Help" className="grid content-start gap-2">{[['/support/', 'Contact us'], ['/plans/', 'Plans and advertising'], ['/privacy-policy/', 'Privacy policy'], ['/terms-conditions/', 'Terms and conditions']].map(([h, t]) => <Link key={h} href={h} className="hover:underline">{t}</Link>)}<CookieChoice /></nav><p className="text-[.85rem] text-[#b9cddb] sm:col-span-3">Kakinada port photo: Arunk336, <a className="underline" href="https://commons.wikimedia.org/wiki/File:Kakinada_port.jpg" rel="noopener">Wikimedia Commons</a>, <a className="underline" href="https://creativecommons.org/licenses/by-sa/4.0/" rel="license noopener">CC BY-SA 4.0</a>, cropped.</p></div></footer>
  </Session></body></html>
}
