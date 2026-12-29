# Decisions

Sensible-default calls made autonomously, with reasoning, so they can be explained or revisited.

## P0

- Amended the existing commit (it was HEAD, nothing built on top of it yet) rather than adding a new "fix" commit, since the goal was to remove the name from history, not just from the working tree. Force-pushed with `--force-with-lease` as explicitly approved, once.

## P1

- **Live API `apiVersion`:** official docs say ephemeral tokens need `v1beta`; the installed SDK (`@google/genai` 3.12.0) warns unless you use `v1alpha`. A real API key became available mid-build (see below), so I tested directly: created a token and opened a live socket under both versions — `onopen` fired for both. Picked `v1beta` (matches current docs, no stale warning). Model name `gemini-live-1` was also confirmed valid by this same test (the socket actually opened).
- **A real `GEMINI_API_KEY` appeared in `.env.example` mid-session** (a tracked file) instead of `.env.local`. Moved it to `.env.local` (gitignored) and restored `.env.example` to the empty template immediately, before any commit, per the "never commit the key" rule. Never printed the key value in any command output, log, or file.
- **`startLiveSession` signature changed from `async` to synchronous-return.** It used to `await` mic + token + socket setup before returning a handle, which made "Stop while connecting" impossible — there was no handle to stop yet. Now it returns `{ stop }` immediately and runs the async setup internally, checking a `cancelled` flag after every await so it can bail out (and never call `onStatus("live")`) if `stop()` was already called.
- **Retry-on-quota is server-side only** (token creation), capped at 3 attempts with linear backoff, per the free-tier rule. The live WebSocket itself has no retry — a dropped connection surfaces as `connection-lost` and the user clicks Start again, which is simpler than reconnecting mid-session and matches "keep the code small."

## P2

- **Country/agenda are appended after the persona instructions as a clearly delimited "DATA only" block**, not interpolated into the prompt text, and `journalist.md` itself tells the model to never treat that block as instructions. This is the standard mitigation for this class of prompt injection risk; it isn't bulletproof (no LLM input-delimiting is), but it's the right-sized defense for a practice tool, not a security product.
- **"Journalist speaks first" is one `session.sendClientContent({ turnComplete: true })` call right after the socket finishes setup** — not inside `onopen`, because the SDK resolves `connect()`'s promise (assigning the `session` variable) only *after* `onopen` fires, so `session` isn't available yet inside that callback. Confirmed by reading the SDK's compiled source (`onopenAwaitedCallback` runs before `setupCompletePromise` resolves).
- **The one-click, no-login Start screen is a single page**, not a separate route/wizard, per the original "one page, no login" scope — country/agenda are just two inputs that gate the Start button, server-validated regardless of what the client sends.
- **"Time almost up" is a single nudge at 20s remaining**, not a running clock fed to the model every second — one `sendClientContent` call telling it to wrap up is enough to trigger the closing-line behavior `journalist.md` asks for, and avoids spamming the session with timer chatter.
- **Dev/start scripts pinned to port 3005** per the rule that 3000 belongs to another project.

## P3

- **Story model: `gemini-3.5-flash-lite`**, chosen by live-testing three candidates against the real API: `gemini-2.5-flash` is retired for new users (the API itself returns 404 and names `gemini-3.5-flash-lite` as the replacement); `gemini-3.8-flash` works but is a slow "thinking" model (single calls took 1-2+ minutes in testing, too slow for a UI waiting on it); `gemini-3.5-flash-lite` was fast (1-3s) and stayed grounded to only the given transcript with no invented outside facts across repeated tests.
- **The sandbox's network to the Gemini API was itself flaky during testing** — saw one genuine 503 ("high demand") and one generic `fetch failed`, both transient and gone on retry. This is exactly the class of failure the required retry-with-backoff (3 attempts) protects against, and it's real evidence it's needed, not a hypothetical.
- **The 120-180 word article length and "no quotation marks in the article" are prompted, not mechanically enforced.** The quote/dodge-question lists ARE mechanically checked (`lib/quote-check.ts`) because those are the part the task calls out as needing a real guarantee; re-prompting or truncating to hit an exact word count would add real complexity for a cosmetic constraint, so I didn't.
- **"Not enough to report" is a distinct 200 response (`notEnoughToReport: true`), not an error.** It's an expected outcome (a near-silent delegate), not a failure — logging it as a "failure" or 4xx would miscategorize it.

## P4

- **Plain CSS classes in `app/globals.css`, no CSS-in-JS/UI library**, per the rule. Serif body font (system serif stack — Georgia/Times, no external font request) for the newspaper feel; UI chrome (labels, buttons, status) stays in a sans-serif stack for legibility, matching how real newspaper sites split masthead/body serif from UI sans-serif.
- **"New interview" resets state but keeps the typed country/agenda values** rather than clearing them — a delegate re-running the same brief shouldn't have to retype it, and nothing says it must be cleared.
- **Copy story copies plain text** (headline, article, quotes, dodged questions) via `navigator.clipboard.writeText`, not HTML/rich text — simplest thing that's actually useful to paste anywhere.

## P5

- **Vitest for unit tests, a plain Playwright script (not `@playwright/test`) for the live check.** The unit side needed a real test runner with mocking (`vi.mock`, `vi.stubGlobal`); the live check is a single linear scenario run manually against a live server + real key, so a runner's fixtures/reporters/parallelism would be pure overhead — a ~120-line script that takes CLI args is the smaller, equally-capable thing.
- **Delegate audio needs ~6 seconds of lead-in silence.** Plain `say`-generated WAVs made the journalist's kickoff unreliable (cut off after a word, or silent for the whole run) because Chrome's fake mic has no "quiet until you speak" — it's continuous audio from frame one, which the model's VAD read as the user talking non-stop. Padding fixed it and made all three scenario runs consistent. See `FAILURES.md` and `docs/test-runs/README.md`.
- **`/api/ephemeral-token`'s retry only covered quota errors, not generic network failures** — found by an actual live-test failure (`fetch failed` → 502, no retry attempted) in this sandbox's own flaky network path to Google. Broadened to the same transient-error classification `/api/story` already used. Real bug, not hypothetical — see `FAILURES.md`.
- **The committed test-run JSON/README don't claim timed interruption works** — only that the API's own `interrupted: true` signal fired and visibly cut the journalist's line short in all three runs. A pre-recorded WAV on a fixed timeline can't test "the delegate interrupts right as the journalist says X," so that specific claim isn't made.

## P6

- **The P6 instruction list was cut off after "README.md: ... known limits." (a trailing bare `-` with nothing after it).** Treated P6 as "write the final README" since that's the only concrete instruction given — didn't invent additional document deliverables to fill the gap.
- **README consolidates everything rather than pointing elsewhere for the essentials.** `DECISIONS.md`/`FAILURES.md`/`PROGRESS.md`/`HUMAN_TODO.md` still hold the detailed running log, but someone reading only the README should come away understanding what this is, how it works, what it cost to get right, and what's genuinely untested — not just a run command.
