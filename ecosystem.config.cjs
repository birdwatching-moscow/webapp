// pm2 apps for the VPS (see dev/infrastructure.md «pm2 apps»). One-time: `pm2 delete <app>`,
// `pm2 start ecosystem.config.cjs --only <app>`, `pm2 save`; deploys keep using `pm2 restart <app>`.
//
// Next runs directly under node (not `pnpm start` / `bash -c`): pm2 measures memory only for the
// process it started, so behind a wrapper max_memory_restart would watch the wrapper and never fire.
// Migrations are not run on start — the deploy workflow runs `prisma migrate deploy` before restarting.
const NEXT_BIN = 'node_modules/next/dist/bin/next'
// Above this the app is restarted; repeated restarts trip the server-pm2 heartbeat.
// Size it to the server: both apps + PostgreSQL + a deploy build must fit in RAM.
const MEMORY_LIMIT = '600M'

const nextApp = (name, cwd, port) => ({
  name,
  cwd,
  script: NEXT_BIN,
  args: 'start',
  interpreter: 'node',
  max_memory_restart: MEMORY_LIMIT,
  env: { NODE_ENV: 'production', PORT: port },
})

module.exports = {
  apps: [
    nextApp('birdwatching', '/home/deploy/staging/birdwatching_moscow', '3000'),
    nextApp('birdwatching-prod', '/home/deploy/prod/birdwatching_moscow', '3001'),
  ],
}
