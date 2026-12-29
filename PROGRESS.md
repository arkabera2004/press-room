# Progress

Resume point for the autonomous build. Update after every phase.

## Status: P1 done, starting P2

- [x] P0 — privacy fix (amended FAILURES.md to drop the unrelated repo's name, force-pushed, verified clean). Tag `checkpoint/p0`.
- [x] P1 — reliable voice: idempotent full cleanup, stop-works-while-connecting (synchronous handle + cancelled flag), close code/reason logged (never the token), `apiVersion` resolved to `v1beta` with live evidence against the real API, server-side retry-on-quota (3 attempts), README corrected. Tag `checkpoint/p1`. A real `GEMINI_API_KEY` is now available in `.env.local` (gitignored) for live testing in later phases.
- [ ] P2 — MUN journalist (start screen, server-side validation, journalist prompt rewrite, disclosure)
- [ ] P3 — story + quote check
- [ ] P4 — newspaper design
- [ ] P5 — tests (unit + Playwright live test + scripted interviews)
- [ ] P6 — docs

See `DECISIONS.md` for choices made along the way and `HUMAN_TODO.md` for anything blocked.
