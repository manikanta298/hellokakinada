import '@fontsource/poppins/400.css'
import '@fontsource/poppins/500.css'
import '@fontsource/poppins/600.css'
import '@fontsource/poppins/700.css'
/* Poppins has no Telugu letters, so Telugu text uses this one. */
import '@fontsource-variable/anek-telugu/standard.css'
import './globals.css'
import { Shell } from '@/components/shell'
import { Session } from '@/components/ui'
export const metadata = { title: 'Hello Kakinada admin', robots: { index: false, follow: false } }
export default ({ children }: { children: React.ReactNode }) => <html lang="en-IN"><body><Session><Shell>{children}</Shell></Session></body></html>
