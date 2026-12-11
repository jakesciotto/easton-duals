import { describe, it, expect, vi, beforeEach } from 'vitest'
import { eq } from 'drizzle-orm'
import { verifySecret, type LimitScope } from '../src/auth/dbRateLimit.js'
import { pinMatches } from '../src/auth/pin.js'
import { freshDb, seedEvent } from './fixtures.js'
import { createTestApp, TEST_PIN } from './helpers.js'
import { events } from '../src/db/schema.js'

vi.mock('../src/auth/pin.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/auth/pin.js')>()
  return { ...actual, pinMatches: vi.fn(actual.pinMatches) }
})

const HOUR_MS = 60 * 60 * 1000
const RIGHT = '123456'
const WRONG = '000000'

describe('a PIN or mat code check is rate limited per IP', () => {
  const outcomes = async (db: Awaited<ReturnType<typeof freshDb>>, scope: LimitScope, key: string, nowMs: number, candidate: string, times: number) => {
    const seen: string[] = []
    for (let i = 0; i < times; i++) seen.push((await verifySecret(db, scope, key, nowMs, candidate, RIGHT)).outcome)
    return seen
  }

  it('answers ten wrong PINs and refuses the eleventh attempt, the right PIN included, with a positive retryAfterSec', async () => {
    const db = await freshDb()
    expect(await outcomes(db, 'pin', 'ip-1', 0, WRONG, 10)).toEqual(Array(10).fill('mismatch'))
    const eleventh = await verifySecret(db, 'pin', 'ip-1', 10_000, RIGHT, RIGHT)
    expect(eleventh).toEqual({ outcome: 'limited', retryAfterSec: HOUR_MS / 1000 - 10 })
  })

  it('answers twenty wrong mat codes and refuses the next attempt', async () => {
    const db = await freshDb()
    expect(await outcomes(db, 'bind', 'ip-2', 0, WRONG, 20)).toEqual(Array(20).fill('mismatch'))
    expect((await verifySecret(db, 'bind', 'ip-2', 0, RIGHT, RIGHT)).outcome).toBe('limited')
  })

  it('answers ten wrong certify PINs and refuses the next, apart from the pin and bind scopes of the same key', async () => {
    const db = await freshDb()
    expect(await outcomes(db, 'certify', 'ip-c', 0, WRONG, 10)).toEqual(Array(10).fill('mismatch'))
    expect((await verifySecret(db, 'certify', 'ip-c', 0, RIGHT, RIGHT)).outcome).toBe('limited')
    expect((await verifySecret(db, 'pin', 'ip-c', 0, RIGHT, RIGHT)).outcome).toBe('match')
    expect((await verifySecret(db, 'bind', 'ip-c', 0, RIGHT, RIGHT)).outcome).toBe('match')
  })

  it('refunds a matching attempt, so repeated logins never spend the budget and the right PIN after nine typos still opens', async () => {
    const db = await freshDb()
    expect(await outcomes(db, 'pin', 'ip-ok', 0, RIGHT, 50)).toEqual(Array(50).fill('match'))
    expect(await outcomes(db, 'pin', 'ip-ok', 0, WRONG, 9)).toEqual(Array(9).fill('mismatch'))
    expect((await verifySecret(db, 'pin', 'ip-ok', 0, RIGHT, RIGHT)).outcome).toBe('match')
    expect((await verifySecret(db, 'pin', 'ip-ok', 0, WRONG, RIGHT)).outcome).toBe('mismatch')
    expect((await verifySecret(db, 'pin', 'ip-ok', 0, RIGHT, RIGHT)).outcome).toBe('limited')
  })

  it('starts a new window an hour after the first, and a refused attempt never extends it', async () => {
    const db = await freshDb()
    await outcomes(db, 'pin', 'ip-3', 0, WRONG, 10)
    expect(await outcomes(db, 'pin', 'ip-3', HOUR_MS / 2, RIGHT, 5)).toEqual(Array(5).fill('limited'))
    expect(await verifySecret(db, 'pin', 'ip-3', HOUR_MS - 1, RIGHT, RIGHT)).toEqual({ outcome: 'limited', retryAfterSec: 1 })
    expect((await verifySecret(db, 'pin', 'ip-3', HOUR_MS, WRONG, RIGHT)).outcome).toBe('mismatch')
    expect(await outcomes(db, 'pin', 'ip-3', HOUR_MS + 1, WRONG, 9)).toEqual(Array(9).fill('mismatch'))
    expect((await verifySecret(db, 'pin', 'ip-3', HOUR_MS + 2, RIGHT, RIGHT)).outcome).toBe('limited')
  })

  it('never refunds into a later window than the one that counted the attempt', async () => {
    const db = await freshDb()
    const [early, late] = await Promise.all([
      verifySecret(db, 'pin', 'ip-w', 0, RIGHT, RIGHT),
      verifySecret(db, 'pin', 'ip-w', HOUR_MS, WRONG, RIGHT),
    ])
    expect([early.outcome, late.outcome]).toEqual(['match', 'mismatch'])
    expect(await outcomes(db, 'pin', 'ip-w', HOUR_MS, WRONG, 9)).toEqual(Array(9).fill('mismatch'))
    expect((await verifySecret(db, 'pin', 'ip-w', HOUR_MS, RIGHT, RIGHT)).outcome).toBe('limited')
  })

  it('keeps different keys independent within the same scope', async () => {
    const db = await freshDb()
    await outcomes(db, 'pin', 'ip-a', 0, WRONG, 10)
    expect((await verifySecret(db, 'pin', 'ip-a', 0, RIGHT, RIGHT)).outcome).toBe('limited')
    expect((await verifySecret(db, 'pin', 'ip-b', 0, RIGHT, RIGHT)).outcome).toBe('match')
  })

  it('answers 429 on the PIN, bind and certify routes once one forwarded IP spends its budget, and serves another IP', async () => {
    const { app, db, adminToken } = await createTestApp({ publicUrl: 'https://duals.example' })
    const s = await seedEvent(db, { matches: 0 })
    await db.update(events).set({ status: 'done' }).where(eq(events.id, s.eventId)).run()
    const post = async (path: string, body: unknown, ip: string, token?: string) => {
      const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': `${ip}, 10.0.0.1` }
      if (token) headers.authorization = `Bearer ${token}`
      const res = await app.request(path, { method: 'POST', headers, body: JSON.stringify(body) })
      return { status: res.status, code: (await res.json() as { error?: { code: string } }).error?.code ?? null }
    }
    const routes = [
      { scope: 'pin', budget: 10, path: '/api/auth/admin', bad: { pin: WRONG }, good: { pin: TEST_PIN }, badCode: 'bad_pin', token: undefined },
      { scope: 'bind', budget: 20, path: `/api/events/${s.eventId}/mats/${s.matIds[0]}/bind`, bad: { code: '9999' }, good: { code: '0420' }, badCode: 'bad_code', token: undefined },
      { scope: 'certify', budget: 10, path: `/api/events/${s.eventId}/certify`, bad: { pin: WRONG }, good: { pin: TEST_PIN }, badCode: 'bad_pin', token: adminToken },
    ]
    for (const [n, r] of routes.entries()) {
      const spent = `203.0.113.${n + 1}`
      for (let i = 0; i < r.budget; i++) expect([r.scope, i, await post(r.path, r.bad, spent, r.token)]).toEqual([r.scope, i, { status: 401, code: r.badCode }])
      expect([r.scope, await post(r.path, r.good, spent, r.token)]).toEqual([r.scope, { status: 429, code: 'rate_limited' }])
      const fresh = await post(r.path, r.good, `198.51.100.${n + 1}`, r.token)
      expect([r.scope, fresh.status]).toEqual([r.scope, 200])
    }
  })

  it('keys a LAN request on the connection, not on a forwarded header the caller can change', async () => {
    const { app } = await createTestApp()
    const attempt = async (ip: string) => (await app.request('/api/auth/admin', {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify({ pin: WRONG }),
    })).status
    for (let i = 0; i < 10; i++) expect(await attempt(`192.0.2.${i}`)).toBe(401)
    expect(await attempt('192.0.2.99')).toBe(429)
  })
})

describe('concurrent attempts past the budget never reach the comparison', () => {
  const compared = vi.mocked(pinMatches)
  beforeEach(() => {
    compared.mockClear()
  })

  it('compares exactly the budget when two hundred wrong secrets arrive at once in each scope', async () => {
    const db = await freshDb()
    const budgets: Record<LimitScope, number> = { pin: 10, bind: 20, certify: 10 }
    for (const [scope, budget] of Object.entries(budgets) as [LimitScope, number][]) {
      compared.mockClear()
      const seen = await Promise.all(Array.from({ length: 200 }, () => verifySecret(db, scope, 'ip-burst', 0, WRONG, RIGHT)))
      expect([scope, compared.mock.calls.length]).toEqual([scope, budget])
      expect([scope, seen.filter(s => s.outcome === 'mismatch').length]).toEqual([scope, budget])
      expect([scope, seen.filter(s => s.outcome === 'limited').length]).toEqual([scope, 200 - budget])
    }
  })

  it('lets no parallel request past the budget to the comparison on the PIN, bind and certify routes, and refuses the right secret after', async () => {
    const { app, db, adminToken } = await createTestApp({ publicUrl: 'https://duals.example' })
    const s = await seedEvent(db, { matches: 0 })
    await db.update(events).set({ status: 'done' }).where(eq(events.id, s.eventId)).run()
    const post = async (path: string, body: unknown, ip: string, token?: string) => {
      const headers: Record<string, string> = { 'content-type': 'application/json', 'x-forwarded-for': ip }
      if (token) headers.authorization = `Bearer ${token}`
      return (await app.request(path, { method: 'POST', headers, body: JSON.stringify(body) })).status
    }
    const routes = [
      { scope: 'pin', budget: 10, path: '/api/auth/admin', bad: { pin: WRONG }, good: { pin: TEST_PIN }, token: undefined },
      { scope: 'bind', budget: 20, path: `/api/events/${s.eventId}/mats/${s.matIds[0]}/bind`, bad: { code: '9999' }, good: { code: '0420' }, token: undefined },
      { scope: 'certify', budget: 10, path: `/api/events/${s.eventId}/certify`, bad: { pin: WRONG }, good: { pin: TEST_PIN }, token: adminToken },
    ]
    for (const [n, r] of routes.entries()) {
      const ip = `203.0.113.${n + 1}`
      compared.mockClear()
      const statuses = await Promise.all(Array.from({ length: 300 }, () => post(r.path, r.bad, ip, r.token)))
      expect([r.scope, compared.mock.calls.length]).toEqual([r.scope, r.budget])
      expect([r.scope, statuses.filter(st => st === 401).length, statuses.filter(st => st === 429).length]).toEqual([r.scope, r.budget, 300 - r.budget])
      expect([r.scope, await post(r.path, r.good, ip, r.token)]).toEqual([r.scope, 429])
      expect([r.scope, compared.mock.calls.length]).toEqual([r.scope, r.budget])
    }
  })
})
