import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { createApp } from './app.js'
import { autoMigrates, createDb, initDb, migrateDb, getOrCreateSecret, dbUrlFromEnv } from './db/client.js'
import { validateAdminPin } from './auth/pin.js'
import { errorJson } from './auth/middleware.js'
import { rosterFromEnv } from './roster/config.js'
import { lanIp } from './lib/lanIp.js'
import { loadDotEnv } from './lib/env.js'

loadDotEnv(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../.env'))

const port = Number(process.env.PORT ?? 8422)
const adminPin = validateAdminPin(process.env.ADMIN_PIN)

const securityHeaders = secureHeaders({
  xContentTypeOptions: 'nosniff',
  referrerPolicy: 'strict-origin-when-cross-origin',
  contentSecurityPolicy: { frameAncestors: ["'none'"] },
  xFrameOptions: 'DENY',
  crossOriginResourcePolicy: false,
  crossOriginOpenerPolicy: false,
  originAgentCluster: false,
  strictTransportSecurity: false,
  xDnsPrefetchControl: false,
  xDownloadOptions: false,
  xPermittedCrossDomainPolicies: false,
  xXssProtection: false,
})

const main = async () => {
  const dbOpts = dbUrlFromEnv(process.env)
  const db = createDb(dbOpts)
  await initDb(db, dbOpts)
  if (autoMigrates(dbOpts.url)) await migrateDb(db)
  else console.warn(`remote database ${new URL(dbOpts.url).host}: migrations are not applied at boot. Run npm run db:migrate when the release calls for it.`)

  const roster = rosterFromEnv(process.env)
  if (!roster.wl) console.warn('WL_CLIENT_ID, WL_CLIENT_SECRET, or WL_BUSINESS not set; roster sync disabled')
  if (!roster.leaderboard) console.warn('LEADERBOARD_SUPABASE_URL or LEADERBOARD_SUPABASE_KEY not set; ERP join disabled')

  const app = createApp({ port, db, secret: await getOrCreateSecret(db), adminPin, roster })
  app.all('/api/*', c => c.json({ error: { code: 'not_found', message: 'not found' } }, 404))
  app.use('*', serveStatic({ root: './public' }))
  app.use('*', serveStatic({ root: './public', rewriteRequestPath: () => '/index.html' }))

  const lan = new Hono()
  lan.use('*', securityHeaders)
  lan.route('/', app)
  lan.notFound(c => errorJson(c, 404, 'not_found', 'not found'))

  serve({ fetch: lan.fetch, port, hostname: '0.0.0.0' }, () => console.log(`duals on http://${lanIp()}:${port}`))
}

void main()
