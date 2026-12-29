# Progress

Resume point for the autonomous build. Update after every phase.

## Status: P4 done, starting P5

- [x] P0 — privacy fix (amended FAILURES.md to drop the unrelated repo's name, force-pushed, verified clean). Tag `checkpoint/p0`.
- [x] P1 — reliable voice: idempotent full cleanup, stop-works-while-connecting (synchronous handle + cancelled flag), close code/reason logged (never the token), `apiVersion` resolved to `v1beta` with live evidence against the real API, server-side retry-on-quota (3 attempts), README corrected. Tag `checkpoint/p1`. A real `GEMINI_API_KEY` is now available in `.env.local` (gitignored) for live testing in later phases.
- [x] P2 — MUN journalist: country/agenda inputs on the start screen, server-side validation (required, trimmed, 60/200 char caps), briefing appended as a delimited data block journalist.md tells the model never to treat as instructions, journalist speaks first (`sendClientContent` kickoff after setup completes), rewritten `journalist.md` (one short question, name dodges, never assert facts, ask for a closing line near the end — nudged at 20s left), pre-Start disclosure (headphones, audio to Google, free-tier data use). Dev/start pinned to port 3005. Tested live against the real API: validation, and successful token creation with a real country/agenda. Tag `checkpoint/p2`.
- [x] P3 — story + quote check: `/api/story` (server-validated transcript, max size/entries, `gemini-3.5-flash-lite` with structured JSON output and retry-on-transient-failure), `lib/quote-check.ts` (pure, mechanical verification — never trusts the model's own claim of a quote or dodged question), "not enough to report" path for a near-silent delegate, Retry button on failure, "AI-generated practice story, not real news" label. Live-tested: normal interview (2 verified quotes, 1 verified dodge, 0 removed), near-silent delegate (`notEnoughToReport`), empty transcript (400). Tag `checkpoint/p3`.
- [x] P4 — newspaper design: masthead, serif headline/article, pull-quote styling, "Questions left unanswered" box, phone-width media query, `:focus-visible` outline, distinct live/error status coloring, Copy story + New interview buttons. Plain CSS in `app/globals.css`, no UI library. Verified in a real browser (Chrome via claude-in-chrome): masthead/typography render correctly in dark mode, `:focus-visible` shows a visible ring on the agenda input, disabled→enabled Start button contrast is correct. Could NOT confirm the phone-width (`max-width:480px`) layout visually — `resize_window` didn't change the screenshot's actual render dimensions in this sandbox, so that media query is unverified by eye (code review only). See HUMAN_TODO.md. Tag `checkpoint/p4`.
- [ ] P2 — MUN journalist (start screen, server-side validation, journalist prompt rewrite, disclosure)
- [ ] P3 — story + quote check
- [ ] P4 — newspaper design
- [ ] P5 — tests (unit + Playwright live test + scripted interviews)
- [ ] P6 — docs

See `DECISIONS.md` for choices made along the way and `HUMAN_TODO.md` for anything blocked.
