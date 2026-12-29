# Decisions

Sensible-default calls made autonomously, with reasoning, so they can be explained or revisited.

## P0

- Amended the existing commit (it was HEAD, nothing built on top of it yet) rather than adding a new "fix" commit, since the goal was to remove the name from history, not just from the working tree. Force-pushed with `--force-with-lease` as explicitly approved, once.

## P1

- **Live API `apiVersion`:** official docs say ephemeral tokens need `v1beta`; the installed SDK (`@google/genai` 3.12.0) warns unless you use `v1alpha`. A real API key became available mid-build (see below), so I tested directly: created a token and opened a live socket under both versions — `onopen` fired for both. Picked `v1beta` (matches current docs, no stale warning). Model name `gemini-live-1` was also confirmed valid by this same test (the socket actually opened).
- **A real `GEMINI_API_KEY` appeared in `.env.example` mid-session** (a tracked file) instead of `.env.local`. Moved it to `.env.local` (gitignored) and restored `.env.example` to the empty template immediately, before any commit, per the "never commit the key" rule. Never printed the key value in any command output, log, or file.
- **`startLiveSession` signature changed from `async` to synchronous-return.** It used to `await` mic + token + socket setup before returning a handle, which made "Stop while connecting" impossible — there was no handle to stop yet. Now it returns `{ stop }` immediately and runs the async setup internally, checking a `cancelled` flag after every await so it can bail out (and never call `onStatus("live")`) if `stop()` was already called.
- **Retry-on-quota is server-side only** (token creation), capped at 3 attempts with linear backoff, per the free-tier rule. The live WebSocket itself has no retry — a dropped connection surfaces as `connection-lost` and the user clicks Start again, which is simpler than reconnecting mid-session and matches "keep the code small."
