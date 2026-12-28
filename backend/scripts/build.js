/* Turns the TypeScript code into plain JavaScript in dist/ at build time, so the running server needs no compiler.
   A shared host can stop the compiler's extra process, and then the API could not start. All files sit directly in dist/, because the code finds prisma/migrations as ../prisma/migrations. */
import { rmSync } from 'node:fs'
import { build } from 'esbuild'
rmSync('dist', { recursive: true, force: true })
await build({ entryPoints: ['src/server.ts', 'src/worker.ts', 'scripts/apply-migrations.ts', 'prisma/seed.ts'], outdir: 'dist', entryNames: '[name]', chunkNames: '[name]-[hash]', bundle: true, splitting: true, packages: 'external', platform: 'node', format: 'esm', target: 'node22', sourcemap: true, logLevel: 'info' })
