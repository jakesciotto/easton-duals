import { Hono } from 'hono'
import { z } from 'zod'
import type { Env } from '../context.js'
import { validate } from '../lib/validate.js'
import { clientIp, errorJson } from '../auth/middleware.js'
import { verifySecret } from '../auth/dbRateLimit.js'
import { signToken, tokenExpiry } from '../auth/tokens.js'

export const authRoutes = new Hono<Env>()

authRoutes.post('/auth/admin', validate('json', z.object({ pin: z.string() })), async c => {
  const ctx = c.get('ctx')
  const check = await verifySecret(ctx.db, 'pin', clientIp(c), Date.now(), c.req.valid('json').pin, ctx.adminPin)
  if (check.outcome === 'limited') return errorJson(c, 429, 'rate_limited', 'too many attempts; wait a minute')
  if (check.outcome === 'mismatch') return errorJson(c, 401, 'bad_pin', 'wrong PIN')
  return c.json({ token: signToken({ role: 'admin', exp: tokenExpiry() }, ctx.secret) })
})
