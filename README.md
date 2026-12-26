# SonglessUnlimited

Guess songs from tiny audio clips, challenge your friends with the same daily set, or play without headphones using lyric clues.

## Game Modes

### Daily Challenge

- Guess 3 popular songs each day (1 VPop, 1 USUK, and 1 Rap).
- Everyone gets the same songs each day, making scores easy to compare.
- Come back tomorrow for a new daily challenge set.
- Share your score and emoji result without revealing the answers.

### Partial Lyrics Mode

- Play anywhere without audio or headphones.
- Each Quick Mix contains exactly 5 songs with a deterministic `2–2–1` genre balance.
- Recent songs are avoided when the catalog allows it, and replay creates a new order and clue selection.
- Each wrong guess reveals a deterministic superset of the previous clue.
- The final clue reveals every non-title word plus the artist and genre; the title stays hidden until the answer is shown.

### Guest Playlist Mode

- Jump straight into playlist guessing without signing in.
- Paste a public YouTube playlist URL or ID. The server checks up to 200 entries against reviewed catalog IDs and reports how many are playable.

### Practice by Genre

- Pick VPop, USUK, or Rap and play exactly 5 approved audio tracks per run.
- Tracks do not repeat within a run, and replay creates a new order.
- Best score, best streak, completed runs, and total solved are saved locally per genre.

### Discovery Mix

- Choose VPop, USUK or Rap for five unranked songs. A new mix avoids your ten most recent songs in that genre when the pool allows.
- Audio plays from the start of the matched YouTube track with the player kept hidden so the title and video stay concealed while guessing. If the audio cannot play, solve a masked title clue or change the song. Discovery tracks have no reviewed recognition window and do not affect practice records.
- See [Discovery refresh](docs/catalog.md#discovery-mix) for automatic updates and the local catalog generator.

## Gameplay

Audio modes use six clip stages:

| Stage | Clip | Score |
| ---: | ---: | ---: |
| 1 | `0.5s` | 100 |
| 2 | `1s` | 80 |
| 3 | `2s` | 60 |
| 4 | `4s` | 40 |
| 5 | `8s` | 25 |
| 6 | `15s` | 10 |

1. Play the current clip or read the current lyric clue.
2. Enter a guess and choose a matching suggestion.
3. A wrong guess or skip unlocks the next stage and lowers the available score.
4. A correct guess reveals the result and advances to the next song.
5. In Lyrics mode, the sixth stage becomes the final clue and `Give up & reveal answer` ends the round with no points.

Your progress and score are saved automatically in the browser. The homepage offers `Continue Run` when it finds a valid unfinished session and asks before replacing it with a new mode.
Starting a new Lyrics Quick Mix remembers up to 10 recent tracks locally. Genre best scores and streaks also remain on the current device.

Completing all three Daily tracks records a local UTC-day streak, personal best, and a rolling 90-day history. Replaying the same day can improve the best score but cannot increment the streak twice.

Daily's three-track snapshot is immutable per UTC date and is stored in managed Redis. A missing snapshot is generated behind a short date-scoped lock; Redis errors fail closed with a retryable `503` instead of silently serving another date or an in-memory substitute. The browser never creates a Daily session until the response passes the snapshot/date/genre/audio contract.

Production emits metadata-safe `DailyMetric` logs for snapshot hits, publication latency, lock races, and failures. No title, artist, guess, or playlist identifier is included. Set `DAILY_METRICS_LOG=1` locally when you need the same diagnostic stream outside Production.

Run summaries can be copied as a six-cell emoji row per track. Shared results contain mode, score, solved count, and streak only; song titles, artists, playlist identifiers, and typed guesses are excluded.

Game exits are mode-aware: Daily, Lyrics, and Genre return home, while custom playlists return to Playlist Setup. Leaving a run after making progress asks for confirmation before clearing it.

## Adding Daily Songs

See the [catalog preparation and rollout guide](docs/catalog.md) for the discovery CLI, source review, FFmpeg import, validation, credits and recovery. Daily uses the approved catalog and the previous seven published days. It makes no live chart, lyrics or search calls. The legacy catalog uses reviewed YouTube start positions.

The catalog is split into:

- `lib/curated-song-seeds.ts`: song, artist, genre, YouTube video ID, source type, and lyric clues.
- `lib/curated-track-analysis.ts`: detected start time, confidence, review status, audio-first evidence, and optional manual override.
- `lib/curated-track-difficulty.ts`: editorial Medium/Easy bootstrap labels and recognition-window review.
- `lib/curated-tracks.ts`: merges seed, audio-review, and difficulty manifests into runtime tracks and selects the daily mix.

Audio-start analysis metadata is committed in `lib/curated-track-analysis.ts` and is required for a track to be marked `approved`. A `0` second start is accepted only when the manifest explicitly confirms an audio-first source. Runtime code does not download audio or run an analyzer. When adding a track, update the seed and reviewed analysis metadata together; unreviewed tracks remain out of Daily and Genre selection.

**Lyrics Quick Mix** rotates reviewed songs and their eligible passages. A round starts with a phrase, then reveals more lyrics, the title length and pattern, and finally the artist. Returning to a saved round keeps its original passage.

For more variety, open **Discovery mix → Lyrics discovery**. This optional mixed-difficulty game looks up short excerpts on demand from LRCLIB for songs in the existing Discovery catalog. It checks the title and artist, skips repetitive or unusable excerpts, and starts only after finding five usable songs. It does not update the reviewed difficulty profiles. Quick Mix remains available without the external lyrics provider.

Curated Daily, Lyrics, and Genre pools use a separate difficulty manifest. The initial labels are editorial bootstrap data: the ten anchor songs are kept out of the Medium pool, while the remaining reviewed songs start in Medium. The runtime requires at least five Medium songs per genre and warns when a pool is below the target of ten. Gameplay emits only opaque `track_calibration_attempt` events; after at least 30 observations for a track, `npm run calibrate:difficulty` reports first-attempt, solve-by-stage-four, failure, median-attempt, and Wilson confidence intervals for curator review. Empirical recommendations are not applied silently to a live catalog: set `TRACK_CALIBRATION_MANIFEST_OUTPUT_FILE` (and optionally `TRACK_CALIBRATION_CALIBRATED_AT`) to explicitly write a reviewed manifest artifact, then inspect and commit it as a deliberate catalog change.

## Architecture

The game page composes a controller and view. A pure transition function handles attempts, reveals and advancement. Session v3 persists the ordered tracks, state, rules version and revision in one snapshot. The controller resumes pending completion and records progress by run ID. Playlist setup keeps a separate preview until Start. Redis serves immutable Daily snapshots across devices.

## Local Setup

Install dependencies:

```bash
npm install
```

Create local environment values from the example:

```bash
cp env.example .env.local
```

| Variable | Required | Description |
| --- | --- | --- |
| `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` | Preview/Production | Managed Redis REST credentials for Daily snapshots |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` | Existing Vercel Redis integration | Compatibility names accepted when the Upstash names are not injected |
| `CRON_SECRET` | Production | Bearer secret for `/api/cron/daily` |
| `YOUTUBE_DATA_API_KEY` | Playlist import and legacy fallback | Server-only YouTube Data API v3 key |
| `NEXT_PUBLIC_APPROVED_CATALOG` | No | Enable reviewed clips with 1 after verification |
| `NEXT_PUBLIC_LEGACY_RUN_MIRROR` | No | Mirror compatible runs to legacy storage for a staged downgrade |
| `NEXT_PUBLIC_APP_URL` | No | Canonical URL used in shared results; defaults to the current browser origin |
| `NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN` | No | Enables anonymous product events when used together with `NEXT_PUBLIC_POSTHOG_HOST` |
| `NEXT_PUBLIC_POSTHOG_HOST` | No | PostHog ingest host for the configured project |

PostHog is optional and disabled when either public value is missing. When enabled, Songless uses cookieless `localStorage` persistence, explicit allow-listed events, no user identification, no autocapture, and no session recording.

Run the app:

```bash
npm run dev
```

Open `http://localhost:3000`.

## Checks

```bash
npm run test:unit
npm run test:integration
npm run lint
npx tsc --noEmit
npm run build
npm run test:e2e:smoke
npm run verify
```

`test:e2e` runs the deterministic browser suite (all modes plus recovery, audio retry, and sharing). The former long-running suite is retained under `tests/e2e/legacy` and can be run explicitly with `npm run test:e2e:legacy`; it depends on live provider behavior and is not a default CI gate. Provider-only Node checks are available with `npm run test:live:unit`.

Live YouTube matching can also be checked manually and is not part of the default CI gates:

```bash
npm run smoke:youtube -- --title "Blinding Lights" --artists "The Weeknd"
```

## Project Structure

```text
app/
  api/youtube/              YouTube playlist and search routes
  game/                     Shared audio and lyrics game screen
  playlist/                 Guest and custom playlist loading
components/game/            Progress, playback, guessing, and lyrics panels
features/game/              Domain transitions, game controller and views
features/session/           Snapshot storage, revision checks and staged migration
features/audio/             Web Audio clips, legacy playback, cache and resolution
features/catalog/           Verified source schema and published catalog
infrastructure/             YouTube Data API and browser storage
scripts/catalog/            Offline discovery and clip preparation
hooks/                      React bindings for runs and playback
lib/
  curated-song-seeds.ts     Curated song catalog with multi-snippet lyrics
  curated-track-analysis.ts Static audio-start analysis results
  curated-track-difficulty.ts Static editorial difficulty and recognition review
  calibrated-selection.ts    Strict Medium selector for curated modes
  curated-tracks.ts         Runtime merge and deterministic Daily/genre selection
  daily-snapshot.ts         Versioned snapshot schema, checksum, and invariants
  daily-snapshot-redis.ts   Managed Redis adapter with put-if-absent and locks
  daily-response.ts         Client-side Daily payload validation
  genre-taxonomy.ts         Provider/allowlist genre classification
  audio-start-detector.ts   Audio feature extraction and start detector
  game-session.ts           Session v2 validation and legacy migration
  game-modal-state.ts       Legacy modal format for compatibility tests
  game-navigation.ts        Mode-aware exit labels, routes, and progress checks
  daily-progress.ts         UTC daily streak and rolling local history
  genre-progress.ts         Five-track genre runs and local progression
  resumable-session.ts      Validated interrupted-run discovery and discard
  analytics.ts              Optional privacy-safe PostHog event adapter
  lyrics-clues.ts           Title/artist masking and staged clue reveal
  lyrics-runs.ts            Five-track Lyrics Quick Mix and recent-track history
  youtube.ts                Playlist parsing and verified fallback matching
scripts/
  run-e2e.js                Cross-platform Playwright server lifecycle
  smoke-youtube.ts          Opt-in live fallback verification
tests/
  fixtures/                 Deterministic tracks, provider payloads, and state
  support/                  Shared test utilities for future browser flows
  unit/                     Pure domain, selection, persistence, and adapter tests
  integration/              Fixture/API/session contract tests
  e2e/smoke/                Home-to-game smoke journeys
  e2e/modes/                Full runs for Daily, Lyrics, Genre, and Playlist
  e2e/recovery/             Refresh, provider failure, and suggestion recovery
  e2e/sharing/              Result-sharing journey
  e2e/legacy/               Previous provider-dependent regression suite
  live/                     Explicit provider smoke tests
```

## Known Limitations

- Without a server-side YouTube key, public playlist import and fallback search are unavailable. Local answer suggestions and curated modes work without a key.
- Legacy video playback reveals the player on Play and may show the answer. Playback depends on video availability, embedding permissions, and browser autoplay rules. A failed source is removed from the local cache and gets one strict title/artist-matched fallback; if that also fails, Skip remains available.
- Provider requests have bounded timeouts and validate response shape. Legacy preview URLs can fall back to verified YouTube, while LRCLIB only caches confirmed no-match results so an outage does not suppress lyrics for a week.
- Partial Lyrics Mode uses curated authentic lyric snippets.
- Curated Daily, Lyrics, and Genre runs use a reviewed Medium catalog; custom playlists remain user-controlled and are not difficulty-calibrated.
- Adding a new Daily track requires a reviewed audio-start manifest and verified source metadata first. If Redis or `CRON_SECRET` is missing in Production, `npm run check-env` fails the deployment preflight.

## Deployment

The app is compatible with Vercel. Provision a managed Redis integration for Preview and Production, then set `UPSTASH_REDIS_REST_URL`/`UPSTASH_REDIS_REST_TOKEN` (or the `KV_REST_API_*` compatibility names) and `CRON_SECRET`. Production preflight fails when Redis or `CRON_SECRET` is missing; Preview remains deployable for non-Daily review flows but `/api/daily` returns `503` until Redis is provisioned. Run the Daily cron once to prime the current UTC snapshot before opening traffic. User progress remains localStorage; Redis stores only Daily snapshots.
