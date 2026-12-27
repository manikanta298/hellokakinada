/* The old website's import, started by hand:
     WP_DATABASE_URL=mysql://user:pass@host/wp_copy WP_UPLOADS=/path/to/wp-content/uploads npm run import:wp -- --inspect
     WP_DATABASE_URL=… WP_UPLOADS=… npm run import:wp
   The work itself is in src/lib/wpimport.ts. The admin panel's Old website page runs the same code. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { db } from '../src/lib/db.ts'
import { importOldSite } from '../src/lib/wpimport.ts'
const url = process.env.WP_DATABASE_URL; if (!url) throw new Error('Set WP_DATABASE_URL')
const { look, report } = await importOldSite({ url, uploads: process.env.WP_UPLOADS ?? '', prefix: process.env.WP_PREFIX, site: process.env.WP_SITE, inspect: process.argv.includes('--inspect') })
if (look) {
  if (look.snippets.length) { mkdirSync('wp-inspection', { recursive: true }); for (const s of look.snippets) writeFileSync(`wp-inspection/snippet-${s.ID}.txt`, `${s.post_title} (${s.post_type}, ${s.post_status})\n\n${s.post_content}`) }
  console.log('\nListing fields the site defines'); console.table(look.attrs.map(({ name, label, type, choice, categories, options }) => ({ name, label, type, storedAs: choice ? 'choices' : 'text', categories: categories.length || 'all', options: options.slice(0, 5).join(', ') })))
  console.log('\nListing data actually filled in'); console.table(look.filled); console.log('\nPosts'); console.table(look.posts); console.log('\nComments'); console.table(look.comments); console.log('\nTables that are not part of WordPress itself'); console.table(look.tables)
  console.log(look.snippets.length ? `\n${look.snippets.length} code snippets were saved in wp-inspection/. Look there for the enquiry popup and the Google Sheets address.` : '\nNo code snippets are stored in this database.')
}
if (report) { writeFileSync('import-report.json', JSON.stringify(report, null, 2)); console.table(report.counts); console.log(`${report.issues.length} things to check, listed in import-report.json`) }
await db.$disconnect(); process.exit(report && Object.values(report.counts).some((x) => x.source !== x.imported + x.skipped) ? 2 : 0)
