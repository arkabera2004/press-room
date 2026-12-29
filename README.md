# Press Room

A single page where you click **Start** and have a live, spoken, interruptible conversation with an AI journalist, powered by Google's Gemini Live API.

## Run it

```bash
npm install
cp .env.example .env.local   # then fill in GEMINI_API_KEY
npm run dev
```

Open http://localhost:3000 (Next.js will use another port if 3000 is busy — check the terminal output), allow microphone access, and click **Start**.

Get a `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/). The key is only ever read server-side (`app/api/ephemeral-token/route.ts`); the browser receives a short-lived, single-use token, never the key itself.

## Model choice

Uses **`gemini-live-1`**, Google's current turn-based Live API model, on the free tier (as of December 2026). It was chosen over `gemini-live-duplex-1` (a full-duplex, vision-capable sibling model) because it's the model Google's own docs point to for this exact shape of app — one-on-one spoken dialogue with interruption — and it has native barge-in and voice-activity detection built in, so the client doesn't have to detect interruptions itself. The free tier (5 concurrent sessions, 5 requests/min) comfortably covers a single-user demo capped at 3 minutes per session.

## How it works

- `app/api/ephemeral-token/route.ts` — server route. Reads `GEMINI_API_KEY` and `prompts/journalist.md`, and asks Gemini to mint a short-lived (5 min), single-use auth token with the journalist persona and model **locked into the token itself** (so the browser can't swap the persona or model even if it wanted to).
- `lib/live-session.ts` — client-side. Fetches that token, opens a Live API session directly from the browser to Google (no audio passes through our server), captures mic audio, downsamples it to 16kHz PCM16, and streams it in. Plays back the model's 24kHz PCM audio through a scheduled buffer queue, and clears that queue the instant the server reports the user interrupted the model (barge-in).
- `components/Interview.tsx` — Start/Stop buttons, a 3-minute countdown that auto-stops the session, the live two-speaker transcript, and status messages for mic-blocked / connection-lost / quota-reached / error.
- `prompts/journalist.md` — the journalist's persona and interview style, kept separate from the code.

## Audio path, in plain terms

1. Clicking **Start** asks your browser for mic access, then calls our server for a one-time, 5-minute-lived "ticket" (the ephemeral token) — your real API key never leaves the server.
2. Your browser uses that ticket to open a direct connection to Google's Gemini Live service — our server is out of the loop from this point on.
3. Your microphone audio is chopped into small chunks, converted to the raw audio format Gemini expects (16,000 samples/second, 16-bit), and streamed up that connection continuously.
4. Gemini streams back two things at once: the journalist's spoken audio (24,000 samples/second) and text transcripts of both what you said and what it's saying.
5. The browser plays the incoming audio immediately, chunk by chunk, so it sounds like a live call rather than waiting for full sentences.
6. If you start talking while the journalist is mid-sentence, Gemini detects that (voice-activity detection) and tells the browser "you were interrupted" — the browser immediately throws away any audio it had queued up to play, so the journalist stops talking right away instead of finishing its sentence.
7. After 3 minutes (or when you click Stop), the browser closes the microphone and the connection.

## A note on the Live API's `apiVersion`

Official Gemini docs (Dec 2026) say ephemeral tokens require `apiVersion: "v1beta"`. The installed `@google/genai` SDK (3.12.0) instead warns in its own source unless you use `"v1alpha"`. Tested directly against the real API with a real key: **both versions successfully open a live session** (`onopen` fires for each) — `v1beta` is used here since it matches current docs and skips the SDK's stale warning. See `DECISIONS.md`.

## Known limitations / not tested here

See `FAILURES.md` for real issues hit during development, and `PROGRESS.md`/`HUMAN_TODO.md` for what's in flight. Verified so far: production build and type-check pass; the dev server serves the page; the API route returns `server_misconfigured` when `GEMINI_API_KEY` is unset; ephemeral token creation and opening a live socket both succeed against the real API under both `v1beta` and `v1alpha`. Not yet verified: a full spoken conversation (transcript, playback, interruption) end-to-end in a real browser — that needs the Playwright pass described in the project's later phases.
