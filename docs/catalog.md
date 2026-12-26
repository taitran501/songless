# Preparing a Songless catalog

The default build uses the existing reviewed video IDs and editorial difficulty labels, keeping the embedded YouTube player hidden off-screen during gameplay so titles and video frames stay concealed while guessing. Separately cleared MP3 excerpts are the planned replacement for YouTube playback. Publishing creates local files. Deploying those files and enabling the new catalog are separate operations.

## Discovery Mix

Run `npm run catalog:expand` to rebuild `data/catalog/discovery.json`. The generator queries [Wikidata](https://www.wikidata.org/wiki/Property:P1651) for songs linked to YouTube, then checks titles and channels via YouTube oEmbed. No API key or audio download is needed. The checked-in fallback contains Wikidata IDs, video IDs, titles, artist credits and inferred genres. The CLI reuses local oEmbed responses for one day.

Vietnamese candidates use language or performer citizenship. English candidates use pop or hip-hop genre statements and a US or UK performer connection. Popularity ordering uses Wikidata sitelinks. These filters are approximate. The matcher checks the title and artist, groups credits per video, prefers official audio, rejects conflicting version labels, and removes repeated songs and videos. A matching response cannot guarantee playback in every region or a useful intro.

The Vercel job calls `/api/cron/discovery` daily at 03:00 UTC using `CRON_SECRET`. It uses the same Redis credentials as Daily and a separate key, `songless:discovery:v1`. Each run rotates genres and checks up to 25 song identities from the current query results. It keeps the previous catalog on upstream failure, inadequate coverage, or fewer than 90% completed checks. The public `/api/discovery` endpoint falls back to the generated file if Redis is unavailable. A CLI rebuild only changes the fallback file. An existing Redis catalog takes precedence.

Discovery runs store the chosen songs in the active session. If an embed fails, the game shows the artist and a progressively revealed title clue. Change Song replaces the current track and resets only its guesses. The first timer starts when the player reports playback. Discovery runs emit no difficulty calibration attempts and cannot supply tracks to Daily, Lyrics, approved playlists or scored genre practice.

## Discover candidates

Run `npm run catalog:discover` from the repository root. It reads Apple charts, looks for open audio through Openverse with Wikimedia Commons as a fallback, and checks existing song metadata against MusicBrainz. MusicBrainz requests run sequentially at least 1.1 seconds apart. The CLI caches successful metadata for one day, retries transient failures once and stops querying a host after repeated failures or a rate limit. Run this command for noncommercial research within the [MusicBrainz API terms](https://musicbrainz.org/doc/MusicBrainz_API).

Inspect `.audio-start-cache/discovery/report.json`. Each genre has at most 30 candidates. Names, estimated genres and candidate recording IDs require review. An empty list can indicate a provider outage. The runtime never reads this report. Run `npm run catalog:report` to compare candidates with approved counts.

## Import and review

Install FFmpeg and FFprobe on the machine preparing the catalog. Store original files and review notes outside public assets. Verify the recording, composition, permission to trim and redistribute, attribution and any lyrics separately. Check [Openverse source records](https://docs.openverse.org/api/reference/made_with_ov.html) at their original sites. The CLI accepts CC0-1.0, CC-BY-3.0, CC-BY-4.0 and documented direct permission. Keep private records out of the manifest. Published evidence URLs must be suitable for public display.

Create a local JSON array. The following placeholder illustrates the shape. Supply verified values and set rightsVerified to true only after review.

```json
[
  {
    "id": "artist-studio-recording",
    "file": "audio/studio.wav",
    "title": "Track name",
    "artists": ["Artist name"],
    "genre": "vpop",
    "provider": "artist",
    "sourceUrl": "https://example.org/recording",
    "evidence": "https://example.org/permission",
    "license": "direct",
    "rightsVerified": false,
    "attribution": "Credit exactly as supplied",
    "youtubeIds": [],
    "lyricsSnippets": [],
    "lyricsBand": "unrated"
  }
]
```

1. Run `npm run catalog:import -- path/to/input.json`. Relative audio paths resolve against the JSON directory. Use the existing stable song ID when replacing a recording. Include a confirmed recordingId if available. Add reviewed YouTube video IDs for playlist matching.
2. Run `npm run catalog:analyze`. The detector processes up to 90 seconds of mono PCM. Inspect `.audio-start-cache/review/proposals.json` and listen to the source. Check the first 0.5 seconds, clarity, genre, vocal hook, title leakage and the full 15-second window.
3. Copy only reviewed rows to `.audio-start-cache/review/approved.json`. Keep file and hash. Set status to approved, audioStartMs to the verified offset, audioBand to easy, medium or hard, hasVocal to true, titleLeak to false and reason to the review evidence. Supply lyricsEvidence and an independent lyricsBand when adding authorized lyric snippets. Exclude tracks that fail review.
4. Run `npm run catalog:publish`. The supplied batch replaces entries with matching IDs and retains other entries. Only 15-second MP3 clips and the reviewed manifest belong in version control. Credits appear at `/credits`. Retain old clip files while sessions or immutable Daily snapshots may reference them.
5. Run `npm run catalog:validate` and `npm run catalog:report`. Check for duplicate recordings, missing evidence, rejected audio starts, checksum changes and coverage. The pilot target is 15 Medium tracks per genre, then 50. Before activation each genre needs at least five distinct Medium artists and two eligible Medium lyric tracks. Test actual Genre and Lyrics selection in preview.

## Rollout and recovery

- Leave `NEXT_PUBLIC_APPROVED_CATALOG=0` until coverage is adequate. The flag chooses the catalog at build time. Validate the release with the flag set to 1 in the shell and rebuild a preview before promotion. FFmpeg runs only in catalog preparation and validation.
- A single versioned active run owns tracks, phase, guesses, results and session metadata. Entering a playlist preview leaves the run intact. The app stages legacy data in memory and checks the new snapshot before removing old keys. Final results survive reload until View Summary. Completion writes a pending state, applies progress by run ID and records success. A reload retries interrupted completion.
- The new engine and snapshot ship together. To prepare a downgrade to the older game client, enable `NEXT_PUBLIC_LEGACY_RUN_MIRROR=1` in the initial migration build. This also writes legacy keys for compatible runs. The older client cannot read clip sessions. A mirror is a migration aid and does not synchronize concurrent edits by different client versions.
- Daily v2 includes catalogVersion and uses the existing date key and lock to avoid duplicate publication. v1 remains readable. Keep the v2 reader when rolling back catalog changes. Never regenerate a published date to switch catalogs. If Redis fails, inspect DailyMetric events for storage errors, lock contention and publish latency.
- Playlist import reads up to 200 entries from a public YouTube playlist. Only reviewed video ID matches enter a run. Keep the Data API key server-side. Inspect provider usage in Google Cloud. HTTP 429 indicates quota exhaustion, 503 indicates missing configuration, and 422 can indicate no matched items. Gameplay suggestions use the local catalog.
- Run `npm run verify` for local regression checks. In preview, inspect the four modes, cross-tab resume, real media playback and Daily checksum consistency across browsers. Monitor audio retries, completion, resume and quota before promoting a release.
