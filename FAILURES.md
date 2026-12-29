# Failures

Real problems hit while building this, their cause, and the fix. Not a changelog — only things that actually broke.

## `git` operated on the wrong repository

**What broke:** `git status` inside `press-room/` listed hundreds of unrelated files from across the whole home directory (other projects, screenshots, dotfiles), with a GitHub remote pointing at an unrelated personal repo.

**Cause:** `/Users/arkabera` itself is a git repository (root-level `.git`, origin set to an unrelated personal repo), and `press-room` had no `.git` of its own, so git walked up and used the home-dir repo.

**Fix:** `git rev-parse --show-toplevel` before trusting any git command in a new project directory. Ran `git init` inside `press-room/` to scope a fresh repo to just this folder, then created and pushed to a dedicated GitHub repo (`arkabera2004/press-room`) instead of reusing the home-level one.

## TypeScript build failure on `AudioBuffer.copyToChannel`

**What broke:** `npm run build` failed type-checking with `Float32Array<ArrayBufferLike>' is not assignable to parameter of type 'Float32Array<ArrayBuffer>`.

**Cause:** The decoded PCM16→Float32 conversion built the `Float32Array` from an `Int16Array` view over a `Uint8Array`'s `.buffer`, which TypeScript's current DOM lib types as the more general `ArrayBufferLike` rather than the concrete `ArrayBuffer` that `AudioBuffer.copyToChannel` requires.

**Fix:** Allocate the intermediate `Uint8Array` from an explicit `new ArrayBuffer(...)` so the buffer type stays concrete through the `Int16Array`/`Float32Array` views (`lib/live-session.ts`, `base64ToFloat32`).

## `verifyAgainstSource` wrongly rejected a correct quote containing a hyphen

**What broke:** a new unit test (`lib/__tests__/quote-check.test.ts`) failed: a quote containing "atrocity-cases" was rejected even though "atrocity cases" (two words, no hyphen) appears verbatim in the source transcript.

**Cause:** `normalize()` stripped punctuation by deleting it (`replace(..., "")`), so a hyphen between two words was removed without leaving a separator — "atrocity-cases" collapsed into the single token "atrocitycases", which no longer matched the source's two separate tokens "atrocity" "cases".

**Fix:** punctuation is now replaced with a space instead of deleted, then whitespace is collapsed (`lib/quote-check.ts`, `normalize()`). Caught by the unit test before it ever reached the live API.

## `stop()` during an in-flight `ai.live.connect()` could leak an open session

**What broke:** a new unit test (mocked `@google/genai`) expected `session.close()` to be called once if `stop()` ran while `live.connect()` was still pending and the socket opened afterward — it wasn't.

**Cause:** `cleanup()` had an all-or-nothing `cleanedUp` guard. If `stop()` ran before `session` was assigned (connect() still in flight), `cleanup()` ran once with `session` still `null` (so nothing to close) and set `cleanedUp = true`. When `connect()` later resolved and the code's own cancelled-check called `cleanup()` again to close the now-available session, the guard made it a no-op — the socket was opened and never closed.

**Fix:** `cleanup()` no longer has a single boolean guard. Each resource is nulled out right after it's torn down, so a second `cleanup()` call only acts on whatever is still non-null — including a session that only became available after the first call (`lib/live-session.ts`).

## Continuous fake-microphone audio prevented the journalist from ever speaking

**What broke:** driving the real app in Chromium with Playwright's fake-file-for-audio-capture, fed by a plain `say`-generated WAV, gave wildly inconsistent results: sometimes the journalist's opening line got cut off after 1-2 words, sometimes nothing was ever said for the whole test run — across identical runs with the same code.

**Cause:** Chrome's fake microphone starts "speaking" the recorded file the instant the page gets mic access. A real person's mic is silent until they actually talk; this one is never silent. The model's own voice-activity detection treated that as the user talking continuously from the very first instant, so it either interrupted the journalist's kickoff almost immediately or (if timing landed differently) suppressed generation entirely, waiting for a "finished speaking" signal that a continuous non-stop recording never sends.

**Fix:** not a code fix — padded each test WAV with ~6 seconds of silence up front (`ffmpeg -f lavfi -i anullsrc=r=16000:cl=mono -t 6 silence.wav`, concatenated before the spoken part) so the journalist's opening line has room to complete before the delegate's recorded voice begins. After that, three runs were consistent and interruption (confirmed via the server's own `interrupted: true` signal) happened naturally when the delegate's voice did start. See `docs/test-runs/README.md`.

## `/api/ephemeral-token` only retried quota errors, not generic network failures

**What broke:** a live Playwright run failed with the app showing "Something went wrong starting the interview. (fetch failed)" — the token route returned 502 on the first network hiccup talking to Google, with no retry.

**Cause:** `isQuotaError()` only matched quota/rate-limit wording. A transient `fetch failed` (seen more than once against the real API from this environment — see the rate-limit testing notes in `DECISIONS.md`) isn't a quota error, so it skipped the retry loop entirely and failed on the first attempt.

**Fix:** added a broader `isTransientError()` (quota wording OR `503`/`UNAVAILABLE`/`fetch failed`/`ECONNRESET`/`ETIMEDOUT`) and retry on that instead — matching the classification `/api/story` already used. Re-ran the same scenario afterward and it succeeded.

## `npm run dev` silently used a different port

**What broke:** Curling `localhost:3000` after starting the dev server returned an unrelated app's page ("Sanchay"), not this project.

**Cause:** Port 3000 was already held by another local project's dev server; Next.js printed a warning and fell back to port 3001, which was easy to miss in the log.

**Fix:** Checked `lsof -i :3000` and the dev server's own log line ("Port 3000 is in use... using available port 3001 instead") before testing, and pointed curl at 3001.
