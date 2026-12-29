# Press Room

A voice practice tool for Model UN delegates. Enter your country and agenda item, click **Start**, and face a tough AI journalist for up to 3 minutes — live, spoken, and interruptible. Afterward, it publishes a short practice news story built only from what you actually said: a headline, a short article, your exact quotes, and the questions you dodged.

This is a job-application task, so the code is kept small enough to walk through line by line, and every design choice below is one I can explain and defend.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in GEMINI_API_KEY
npm run dev
```

Open http://localhost:3005, allow microphone access, enter a country and agenda item, and click **Start**.

Get a `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/). The key is only ever read server-side; the browser receives a short-lived, single-use ephemeral token, never the key itself. `GEMINI_API_KEY` is also never printed or logged anywhere in this codebase.

```bash
npm test   # unit tests (vitest)
```

The live end-to-end test (`tests/live/run-scenario.mjs`) needs a running dev server, a real API key, and macOS (to generate test audio with `say`) — it's not part of `npm test`. See "Testing" below.

## How it works

- **`app/api/ephemeral-token/route.ts`** — server route. Validates the delegate's `country`/`agenda` (required, trimmed, ≤60/≤200 characters), reads `prompts/journalist.md`, and asks Gemini to mint a short-lived, single-use auth token with the journalist persona, the delegate's briefing, and the model **locked into the token itself** — the browser can't swap the persona or model even if it tried. Retries transient failures (quota limits, 503s, network blips) up to 3 times before giving up.
- **`lib/live-session.ts`** — client-side. Fetches that token, opens a Live API session directly from the browser to Google (no audio passes through our server), captures mic audio, downsamples it to 16kHz PCM16, and streams it in continuously. Plays back the model's 24kHz PCM audio through a scheduled buffer queue, clearing that queue the instant the server reports an interruption (barge-in). Returns its handle synchronously so Stop works even mid-connect, and its cleanup is safe to call any number of times.
- **`components/Interview.tsx`** — the whole UI: country/agenda inputs with a pre-Start disclosure, Start/Stop, a 3-minute countdown (with a one-time "wrap up" nudge to the journalist at 20 seconds left), the live two-speaker transcript, status messages for mic-blocked / connection-lost / quota-reached / error, and the generated story panel with Copy story / New interview.
- **`app/api/story/route.ts`** — once the interview ends, the full transcript is sent here (server-validated: shape, entry count, max total size). If the delegate said fewer than 25 words, it returns `notEnoughToReport` instead of generating anything. Otherwise it asks a text model for a headline, a 120-180 word article, 2-3 quotes, and any dodged questions, as structured JSON.
- **`lib/quote-check.ts`** — plain code, not AI: every claimed quote and dodged question is mechanically checked against the transcript's own lines (case/punctuation/whitespace-insensitive, exact word sequence) before it's ever shown. Anything that doesn't verify is silently dropped, and the UI shows "N unverified quotes removed" when that happens.
- **`prompts/journalist.md`** / **`prompts/story.md`** — the two system prompts, kept as plain text separate from the code.

## The audio path, in plain terms

1. Clicking **Start** asks your browser for mic access, then calls the server for a one-time, short-lived "ticket" (the ephemeral token) — your real API key never leaves the server.
2. Your browser uses that ticket to open a direct connection to Google's Gemini Live service — the server is out of the loop from this point on.
3. Your microphone audio is chopped into small chunks, converted to the raw format Gemini expects (16,000 samples/second, 16-bit), and streamed up that connection continuously.
4. The journalist speaks first (the server sends an empty "go ahead" turn right after the socket is ready, no waiting for you). Gemini streams back the journalist's spoken audio (24,000 samples/second) and text transcripts of both sides of the conversation.
5. The browser plays incoming audio immediately, chunk by chunk, so it sounds like a live call rather than waiting for full sentences.
6. If you start talking while the journalist is mid-sentence, Gemini detects that and tells the browser "you were interrupted" — the browser immediately discards any audio it had queued, so the journalist stops talking right away. Confirmed directly against the real API (see "Testing").
7. After 3 minutes (or Stop), the browser closes the mic and the connection, then sends the transcript off for the story.

## Model choices

- **Live conversation: `gemini-live-1`**, chosen over `gemini-live-duplex-1` (a full-duplex, vision-capable sibling) because it's the model Google's own docs point to for this exact shape of app — one-on-one spoken dialogue with interruption — and it has native barge-in/VAD built in. The free tier (5 concurrent sessions, 5 requests/min) comfortably covers a single-user demo capped at 3 minutes.
- **Story generation: `gemini-3.5-flash-lite`**, picked by testing three candidates live: `gemini-2.5-flash` is retired for new users (the API itself 404s and names this model as the replacement), `gemini-3.8-flash` works but is a slow "thinking" model (1-2+ minutes per call in testing — too slow for a UI waiting on it), and `gemini-3.5-flash-lite` was fast (1-3s) and stayed grounded to only the given transcript across every test.
- **Ephemeral token `apiVersion`**: official docs say `v1beta`; the installed SDK's own source warns unless you use `v1alpha`. Tested directly: both actually work (`onopen` fires for either). `v1beta` is used since it matches current docs and skips the SDK's stale warning.

## Trade-offs and what was left out

Scoped out on purpose, per the original brief: login, a database, an avatar, phone calls, scores, interview history, and multiple journalist personas. This is a single-session practice tool, not an account-based product.

Smaller trade-offs made along the way (each with its reasoning in `DECISIONS.md`):
- The 120-180 word article length and "no quotation marks in the article" are prompted, not mechanically enforced — only the quotes and dodged questions get a real, code-level guarantee.
- No retry/reconnect for a dropped live session mid-conversation — the user just clicks Start again. Reconnecting mid-call would add real complexity for a demo-scale app.
- No UI library; the newspaper design is plain CSS in `app/globals.css`.
- The "journalist speaks first" and "wrap up near the end" behaviors are both a single `sendClientContent` call each — no separate turn-management system.

## Known limitations

- **Port 3005 may already be in use** by a stray process from this build's own testing — see `HUMAN_TODO.md` if `npm run dev` refuses to start.
- **The phone-width (`max-width: 480px`) layout is unverified by eye** — a browser resize tool in this sandbox didn't actually change the rendered viewport, so that media query has only been code-reviewed, not screenshotted. See `HUMAN_TODO.md`.
- **A continuous, non-stop fake microphone (as used in automated testing) can confuse the live model's voice-activity detection** — see the "Continuous fake-microphone audio" entry in `FAILURES.md`. A real person's mic, which is silent until they speak, doesn't have this problem; it's specifically a testing-environment artifact, but worth knowing if you ever drive this app with a continuously-open audio input.
- **Timed/conversational interruption** (the delegate cutting in at a specific moment in response to what the journalist is saying) hasn't been tested — only that the API's own interruption signal works. See `docs/test-runs/README.md`.
- Full real-world robustness (e.g. a genuinely bad network mid-conversation, or sustained free-tier rate-limit exhaustion) is retried up to 3 times server-side but not exhaustively tested beyond what's in `FAILURES.md`.

## Testing

- `npm test` — unit tests (quote verification, input validation, session cleanup/cancellation). See `lib/__tests__/`, `app/api/*/__tests__/`.
- `tests/live/run-scenario.mjs` — drives the real app in real Chromium (Playwright) with a fake microphone fed by a pre-recorded WAV (made with macOS `say`), against the real running server and real Gemini API. Run manually, e.g.:
  ```bash
  node tests/live/run-scenario.mjs --audio /path/to/delegate.wav \
    --country Brazil --agenda "Veto reform" --label clear \
    --out docs/test-runs/clear.json
  ```
- `docs/test-runs/` — three saved scripted interviews (a clear delegate, one who dodges, one who says almost nothing), labeled **SYNTHETIC TEST, NOT A REAL USER**, with a README explaining what each one shows.

See `FAILURES.md` for every real problem hit while building this (cause and fix), `DECISIONS.md` for autonomous judgment calls and why, `PROGRESS.md` for the phase-by-phase build log, and `HUMAN_TODO.md` for anything still blocked.
