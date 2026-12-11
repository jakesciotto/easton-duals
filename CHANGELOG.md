# Changelog

All notable changes to Easton Duals. The format follows Keep a Changelog; versions follow semantic versioning. Entries before 2026-10-01 are condensed from the archived decisions log.

## [Unreleased]

## [0.19.3] - 2026-12-10

### Security
- The PIN and mat code limiter counts every attempt in one atomic upsert before the secret is compared, and refunds the attempt when the secret matched. A read followed by a separate write let a parallel burst on Vercel read a count under the budget, so a few hundred requests at once all reached the comparison and the admin PIN and mat codes could be guessed in rounds. The budgets (ten PIN, twenty mat code, ten certify failures per IP per hour) are unchanged, and a correct PIN never spends one. `verifySecret` is now the only caller of `pinMatches`. The mat bind looks up the event and mat before it counts, so an unknown event or mat answers 404 and spends nothing. No migration.
- Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY`: on Vercel from `vercel.json`, on the LAN entry through Hono's `secureHeaders`.
- `@hono/node-server` moves from 1.19.17 to 2.1.6. This closes GHSA-rmxm-3fg6-px4f (medium): `serveStatic` decoded the request path twice, so a request could pass a middleware on static paths. Only 2.1.3 and later fix it. The LAN entry is the only user of `serveStatic`, and no middleware guards its static paths.

### Changed
- 2.0 removes `@hono/node-server/vercel`. `api/index.ts` now builds the handler with `getRequestListener(app.fetch)` from `@hono/node-server`, which is the whole body of the removed adapter, so the Vercel function behaves as before.
- On the LAN entry, `serveStatic` 2.x serves only GET and HEAD, rejects a path that still holds `%` after decoding, and answers 400 to a raw backslash. The built SPA holds no such file names.
- hono 4.13.24, react-router 7.18.7, ws 8.23.1 and seven more lockfile moves clear every open advisory; one development-scope override moves minimatch under `@ts-morph/common` to 11.
- Each GitHub Action references a full commit SHA, and each workflow token defaults to `contents: read`.

## [0.19.2] - 2026-10-26

### Changed
- zod 4.6.7 for the whole tree (one root copy through an override); the server schemas and the issues shape are unchanged.

## [0.19.1] - 2026-10-26

### Changed
- vitest 4.1.12 and fast-uri 3.1.9 (six development-scope advisories).

## [0.19.0] - 2026-10-26

### Changed
- No comments in code: about 4,750 comment lines left the server, the web, the scripts and the tests; the facts worth keeping moved into the specs and CLAUDE.md, and the design lint fails on any comment.

### Added
- Three kids alone in a weight class from three teams become one round robin draft; confirming it creates a round robin division (migration 0015, additive).

### Fixed
- The certified lock is rechecked inside every write transaction, so a certify that lands between a route's request guard and its write now refuses the write and rolls it back.

### Changed
- Coherence moved from @danilocampos/coherence 0.37.1 to @posthog/coherence 1.8.0: specs rewritten in the 1.x bullet grammar, the why prose moved to docs/design.md, the 0.37 journal archived under .coherence/archive-0.37, CI runs spec --check and the chokepoint run.

## [0.18.1] - 2026-10-18

### Fixed
- `undici` is declared as a server dependency. The libSQL 401 retry imports it, and until now it reached the tree only through the web's `shadcn` chain as a dev package.

### Changed
- `@modelcontextprotocol/sdk` and `source-map-js` moved past their advisories inside their declared ranges.

## [0.18.0] - 2026-10-13

### Changed
- The test suite is the set of oracles the specs name: 547 cases in 48 files, down from 1825 in 137. Every boundary guard describe carries its invariant text; unnamed server cases folded into their invariant or cut; the web screen tests cut by decision.
- The proposer makes the pairing with the lowest total cost (Edmonds' blossom over the general graph) instead of taking the closest pair first. A kid without a pair costs 10.5, so a pair is made only when it beats both kids sitting out; a pair over 20 (two classes, or one class and five years) is never offered.

### Added
- One oracle walks every registered API route bare and holds the double-entry list of the five routes open by design; every other route must answer 401.
- coherence specs (`*.spec.md`), `coherence.config.json`, a root vitest config that runs both workspaces in one batch, CLAUDE.md and AGENTS.md, and CI gates for verify, mass, claude and hooks.

### Changed
- The gitignored `.claude/` project folder is retired; its plans and decisions are archived on vinelab and the rules live in the specs.

## [0.17.3] - 2026-09-24
### Fixed
- `VERSION` in app.ts missed the 0.17.2 bump; the health test guards it.

## [0.17.2] - 2026-09-24
### Changed
- Dependency sweep (phase 2); esbuild override under the drizzle-kit loader.

## [0.17.1] - 2026-09-21
### Changed
- Roster row: belt dot plus ERP chip, scoring in its own column; profile sheet names a value's source on hover; belt tokens in index.css.

## [0.17.0] - 2026-09-18
### Added
- Smoothcomp standings: the winner of a Smoothcomp event from the roster's names, teams and scoring marks (migration 0014, `events.smoothcomp_url`); a Scoring column in the roster paste.

## [0.16.0] - 2026-09-14
### Changed
- Renamed to Easton Duals (packages, wordmark, repository, dev switch `DUELS_DEV_REMOTE`, LAN database `duals.db`).

## [0.15.0] - 2026-09-14
### Added
- Team scoring: scoring athletes (migration 0013), team points by win type (3, 2, 1), walkover and DQ win types, the four key tiebreak; production moved to www.eastonduals.com.

## [0.14.0] - 2026-09-12
### Added
- Match progression: divisions (round robin, single and double elimination), styles, stable match numbers, bracket feeds, one static running order in waves, the match paste (migration 0012).

## [0.13.0] - 2026-09-12
### Fixed
- Roster names vanished at three columns; the setup roster count held while a dialog was open.
### Added
- Create match from the roster selection bar; roster adjustments (WellnessLiving mismatch dot, quick add, unassign, ERP chip).

## [0.12.0] - 2026-09-12
### Added
- Multi-team events (two to eight teams), proposals the organizer confirms or swaps, a team leaderboard, weight classes from the stored weight (migration 0011).

## [0.11.0] - 2026-09-12
### Changed
- The WellnessLiving sync asks for the roster's own names, every location, no picker; search by name on demand.

## [0.10.1] - 2026-09-09
### Fixed
- Pool inserts in slices of 500 rows (SQLite's bind limit).

## [0.10.0] - 2026-09-09
### Added
- Profile sync: one Sync button, live WellnessLiving data, a profile sheet per row, near matches as suggestions (migration 0010).

## [0.9.1] - 2026-09-09
### Changed
- Server tooling bumps (vitest 4, drizzle-orm 0.45, drizzle-kit 0.31); hrana client pinned to 0.7.0.

## [0.9.0] - 2026-09-08
### Added
- Roster import: flexible paste columns, delete events, WellnessLiving match inside every import.

## [0.8.1] - 2026-09-08
### Fixed
- The 0.8.0 tag landed one commit before the version bump.

## [0.8.0] - 2026-09-08
### Added
- The remaining ledger rows: the event owns `far` (migration 0009), refusal copy, per-match audit rows, CI actions off Node 20.

## [0.7.3] - 2026-09-08
### Changed
- The public snapshot carries initials; an admin token sees full names.

## [0.7.2] - 2026-09-08
### Changed
- `npm run dev` uses a local file database by default.

## [0.7.1] - 2026-09-08
### Fixed
- A boot migrates only a file database; a remote target waits for `npm run db:migrate`.

## [0.7.0] - 2026-09-08
### Added
- Record integrity: the append-only audit log (migration 0007), certify and unlock with the PIN, the history sheet, the three step setup flow; the age and weight gap caps removed (migration 0008).

## [0.6.1] - 2026-09-08
### Fixed
- `VERSION` reported 0.1.0.

## [0.6.0] - 2026-09-08
### Added
- The pilot gap batch: both event modes (entry and live), clock extend, contact on the event, mat bind epoch (migration 0006).

## [0.5.0] - 2026-09-01
### Changed
- The Caliper design rebuild: tokens, primitives, operator screens, the scorer; `events.mode` (migration 0005).

## [0.4.0] - 2026-08-31
### Added
- WellnessLiving sync as a one-time import caching the candidate pool per event; Add competitor from the pool.

## [0.3.0] - 2026-08-31
### Changed
- Re-architected for Vercel: Turso through libSQL, version polling instead of SSE, lazy clock expiry, a database rate limiter.

## [0.2.0] - 2026-08-31
### Added
- Board order by end time, double-booking warnings, the WellnessLiving kids filter, lazy routes.

## [0.1.0] - 2026-08-30
### Added
- First release: the server, the full web client, the pilot entry mode.
