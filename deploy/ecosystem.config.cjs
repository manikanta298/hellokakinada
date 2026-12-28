/* pm2 start deploy/ecosystem.config.cjs — one worker only; the API can have more instances. */
const c = (n) => `${__dirname}/../${n}`, e = { NODE_ENV: 'production' }
module.exports = { apps: [
  { name: 'hk-api', cwd: c('backend'), script: 'src/server.ts', interpreter: 'node', interpreter_args: '--import tsx', instances: 2, exec_mode: 'cluster', env: { ...e, JOBS_IN_API: '0' }, max_memory_restart: '500M' },
  { name: 'hk-worker', cwd: c('backend'), script: 'src/worker.ts', interpreter: 'node', interpreter_args: '--import tsx', env: e, kill_timeout: 20000 },
  { name: 'hk-web', cwd: c('frontend'), script: 'node_modules/next/dist/bin/next', args: 'start -p 3000 -H 127.0.0.1', env: e },
  { name: 'hk-admin', cwd: c('admin'), script: 'node_modules/next/dist/bin/next', args: 'start -p 3001 -H 127.0.0.1', env: e }] }
