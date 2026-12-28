import { app } from './app.ts'
import { env } from './config.ts'
import { workInside } from './jobs.ts'
import { db } from './lib/db.ts'
const s = app.listen(env.PORT, () => console.log(`API on ${env.API_URL} (docs at /docs)`)), stop = env.JOBS_IN_API === '1' ? workInside() : () => {}
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { stop(); s.close(async () => { await db.$disconnect(); process.exit(0) }) })
