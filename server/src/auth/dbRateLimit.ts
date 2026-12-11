import { and, eq, sql } from 'drizzle-orm'
import type { DbLike } from '../db/client.js'
import { rateLimits } from '../db/schema.js'
import { pinMatches } from './pin.js'

const WINDOW_MS = 60 * 60 * 1000
const LIMITS: Record<LimitScope, number> = { pin: 10, bind: 20, certify: 10 }

export type LimitScope = 'pin' | 'bind' | 'certify'

export type SecretCheck =
  | { outcome: 'match' }
  | { outcome: 'mismatch' }
  | { outcome: 'limited'; retryAfterSec: number }

type Admission =
  | { admitted: true; windowStart: string }
  | { admitted: false; retryAfterSec: number }

async function admitAttempt(db: DbLike, scope: LimitScope, key: string, nowMs: number): Promise<Admission> {
  const now = new Date(nowMs).toISOString()
  const expired = sql`${rateLimits.windowStart} <= ${new Date(nowMs - WINDOW_MS).toISOString()}`
  const row = await db.insert(rateLimits)
    .values({ scope, key, windowStart: now, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.scope, rateLimits.key],
      set: {
        windowStart: sql`case when ${expired} then ${now} else ${rateLimits.windowStart} end`,
        count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
      },
    })
    .returning({ count: rateLimits.count, windowStart: rateLimits.windowStart })
    .get()
  if (row.count <= LIMITS[scope]) return { admitted: true, windowStart: row.windowStart }
  const windowEndMs = Date.parse(row.windowStart) + WINDOW_MS
  return { admitted: false, retryAfterSec: Math.max(1, Math.ceil((windowEndMs - nowMs) / 1000)) }
}

async function refundAttempt(db: DbLike, scope: LimitScope, key: string, windowStart: string): Promise<void> {
  await db.update(rateLimits)
    .set({ count: sql`${rateLimits.count} - 1` })
    .where(and(eq(rateLimits.scope, scope), eq(rateLimits.key, key), eq(rateLimits.windowStart, windowStart)))
    .run()
}

export async function verifySecret(db: DbLike, scope: LimitScope, key: string, nowMs: number, candidate: string, expected: string): Promise<SecretCheck> {
  const admission = await admitAttempt(db, scope, key, nowMs)
  if (!admission.admitted) return { outcome: 'limited', retryAfterSec: admission.retryAfterSec }
  if (!pinMatches(candidate, expected)) return { outcome: 'mismatch' }
  await refundAttempt(db, scope, key, admission.windowStart)
  return { outcome: 'match' }
}
