# Progress

Resume point for the autonomous build. Update after every phase.

## Status: P7 done — review fixes complete

- [x] P0 — privacy fix (amended FAILURES.md to drop the unrelated repo's name, force-pushed, verified clean). Tag `checkpoint/p0`.
- [x] P1 — reliable voice: idempotent full cleanup, stop-works-while-connecting (synchronous handle + cancelled flag), close code/reason logged (never the token), `apiVersion` resolved to `v1beta` with live evidence against the real API, server-side retry-on-quota (3 attempts), README corrected. Tag `checkpoint/p1`. A real `GEMINI_API_KEY` is now available in `.env.local` (gitignored) for live testing in later phases.
- [x] P2 — MUN journalist: country/agenda inputs on the start screen, server-side validation (required, trimmed, 60/200 char caps), briefing appended as a delimited data block journalist.md tells the model never to treat as instructions, journalist speaks first (`sendClientContent` kickoff after setup completes), rewritten `journalist.md` (one short question, name dodges, never assert facts, ask for a closing line near the end — nudged at 20s left), pre-Start disclosure (headphones, audio to Google, free-tier data use). Dev/start pinned to port 3005. Tested live against the real API: validation, and successful token creation with a real country/agenda. Tag `checkpoint/p2`.
- [x] P3 — story + quote check: `/api/story` (server-validated transcript, max size/entries, `gemini-3.5-flash-lite` with structured JSON output and retry-on-transient-failure), `lib/quote-check.ts` (pure, mechanical verification — never trusts the model's own claim of a quote or dodged question), "not enough to report" path for a near-silent delegate, Retry button on failure, "AI-generated practice story, not real news" label. Live-tested: normal interview (2 verified quotes, 1 verified dodge, 0 removed), near-silent delegate (`notEnoughToReport`), empty transcript (400). Tag `checkpoint/p3`.
- [x] P4 — newspaper design: masthead, serif headline/article, pull-quote styling, "Questions left unanswered" box, phone-width media query, `:focus-visible` outline, distinct live/error status coloring, Copy story + New interview buttons. Plain CSS in `app/globals.css`, no UI library. Verified in a real browser (Chrome via claude-in-chrome): masthead/typography render correctly in dark mode, `:focus-visible` shows a visible ring on the agenda input, disabled→enabled Start button contrast is correct. Could NOT confirm the phone-width (`max-width:480px`) layout visually — `resize_window` didn't change the screenshot's actual render dimensions in this sandbox, so that media query is unverified by eye (code review only). See HUMAN_TODO.md. Tag `checkpoint/p4`.
- [x] P5 — tests:
  - Unit (vitest, `npm test`, 27 tests, all passing): `lib/quote-check.test.ts` (exact/changed-word/case-punctuation/journalist-line-as-delegate-quote/empty), `app/api/ephemeral-token/__tests__/validate-briefing.test.ts`, `app/api/story/__tests__/validate-transcript.test.ts`, `lib/live-session.test.ts` (mocked `@google/genai` + browser globals: cleanup safe to call twice, stop while `getUserMedia` is pending, stop while the socket is still opening).
  - Two real bugs found and fixed by these tests: `normalize()` deleting punctuation instead of treating it as a separator (quote-check), and `cleanup()`'s all-or-nothing guard leaking an open session that connected *after* `stop()` already ran once (live-session). Both logged in `FAILURES.md`.
  - Live test (`tests/live/run-scenario.mjs`, plain Playwright script, not part of `npm test` — needs a live server + real key + macOS): real Chromium, fake microphone fed by a `say`-generated, silence-padded WAV, against the real running app and real Gemini API. Confirmed: journalist speaks first, both transcripts appear, Stop reaches the "ended" state, story generation and quote verification work end-to-end (0 unverified quotes removed across all 3 runs), and `notEnoughToReport` correctly triggers for a near-silent delegate. A real bug found this way: `/api/ephemeral-token` only retried quota errors, not a generic network failure that actually happened — fixed, re-ran, confirmed.
  - Interruption: confirmed via a temporary debug build (removed again) that the API's own `interrupted: true` signal fires and visibly cuts the journalist's line short in all three runs. Explicitly NOT claiming a timed/conversational interruption works — a pre-recorded WAV can't test that, and `docs/test-runs/README.md` says so.
  - Three scripted interviews (clear / dodges / near-silent) saved to `docs/test-runs/{clear,dodges,almost-silent}.json`, labeled SYNTHETIC TEST, NOT A REAL USER, with a README explaining what they show.
  - Tag `checkpoint/p5`.
- [x] P6 — docs: rewrote `README.md` (what it is, how to run, how it works, audio path, model choices with evidence, trade-offs, what was left out, known limits, testing). The P6 instruction list was cut off after "README.md ... known limits." (trailing bare `-`), so P6 was treated as README-only — see `DECISIONS.md`. Tag `checkpoint/p6`.

- [x] P7 — review fixes (found after the build was first called complete, during a dedicated review pass):
  1. `verifyAgainstSource` no longer joins transcript lines before searching — a quote can't be stitched from two separate answers. Failing test written first.
  2. `verifyDodgedQuestions()` added: a journalist line only counts as dodged if it ends with "?" AND the delegate spoke after it. Wired into `/api/story`.
  3. `onclose`/`onerror` in `lib/live-session.ts` now call `cleanup()`, so a server-side disconnect (not just a user-initiated Stop) turns off the mic.
  4. `/api/story` now receives and validates `country`/`agenda` (reusing `validateBriefing`), appended as a data-only block so the story names the right country.
  5. `docs/test-runs/README.md` corrected — the "Brazil" mix-up was a test-authoring mistake (wrong word in the scripted audio), not a model quality issue.
  6. All of the above logged in `FAILURES.md`, explicitly noting they were found in review, not in the original P0-P6 build.
  7. `HOW_IT_WORKS.md` added — plain-English explainer: audio path, token, interruption, quote check, 10 likely interview Q&A, 3 small practice edits with exact file/line.
  - All tests pass (38), build passes. Tag `checkpoint/p7`.

All phases given are complete. If resumed with "continue" and no new instructions, there is nothing further queued — check with the user for next steps.

See `DECISIONS.md` for choices made along the way and `HUMAN_TODO.md` for anything blocked.
