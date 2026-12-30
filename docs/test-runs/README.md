# Test runs

**SYNTHETIC TEST, NOT A REAL USER.** These three `.json` files are output from `tests/live/run-scenario.mjs` — a real Chromium browser (via Playwright), driving the real running app, against the real Gemini API, with a fake microphone fed by a pre-recorded WAV made with macOS `say`. Not a real person's interview.

| File | Delegate | Behavior |
|---|---|---|
| `clear.json` | Brazil, veto reform | Answers directly and specifically |
| `dodges.json` | France, climate finance | Answers vaguely, avoids the question |
| `almost-silent.json` | Japan, ocean plastic treaty | Says "No comment." and little else |

Each file is the full result object the test script produced: the status timeline, the transcript as it appeared in the DOM, whether the journalist spoke first, whether Stop reached the "ended" state, the story outcome, and (when a story was generated) the headline/article/quotes/dodged questions exactly as the app displayed them — meaning every quote and dodged question shown already passed `lib/quote-check.ts`'s mechanical verification, since that's how `/api/story` works.

## What these confirm

- The journalist speaks first in all three runs, without waiting for the delegate.
- Both speakers' transcript lines appear (`bothSpeakersAppeared: true`) in `clear` and `dodges`.
- Stop reliably reaches the "ended" UI state in all three.
- `almost-silent` correctly produces `"storyOutcome": "not-enough"` — the delegate said under 25 words ("No comment." twice), so no story was generated, matching the rule.
- `dodges` correctly identifies the delegate's evasive answer and the journalist's own follow-up calls it out, matching `journalist.md`'s "name the dodge" instruction.
- In `dodges`, the journalist called the France-scenario delegate "Delegate of Brazil." This is **not** a model mistake: the scripted delegate audio for that scenario was mistakenly generated with the word "Brazil" in it (`say -o dodge.aiff "...Brazil values multilateral cooperation..."`) even though the scenario's country field was "France" — a test-authoring error, not an app bug. The journalist correctly repeated back what it actually heard spoken. See `FAILURES.md`.

## Interruption

Tried with a temporary debug build that logged every `serverContent.interrupted` flag (removed again once confirmed — it's not shipped). In every one of the three runs, the server reported `interrupted: true` partway through the journalist's opening line, right as the delegate's recorded audio began — and the journalist's transcript line visibly stops mid-sentence in all three saved transcripts above. That's the barge-in behavior working, caught directly from the real API's own server-sent interruption signal, not inferred.

What this does **not** test: a timed, conversational interruption (the delegate cutting in at a specific moment in response to what the journalist is saying). The pre-recorded WAV plays on a fixed timeline, so the "interruption" here is really "the delegate starts talking shortly after the journalist," not a reaction to specific words — that part would need either a dynamically generated response or a human. Said plainly in `PROGRESS.md`/README rather than claimed as more than it is.

## Why the audio has ~6 seconds of silence first

The very first attempts used plain `say`-generated WAVs with no lead-in silence. Chrome's fake microphone starts "speaking" the instant the page gets mic access — before the journalist's kickoff line had time to reach the browser. The result was inconsistent: sometimes the journalist got cut off after a couple of words, sometimes it produced nothing at all for the whole run, because the model's own voice-activity detection treated the constant incoming "speech" as the user talking non-stop and either interrupted immediately or never started generating in the first place. Padding each WAV with ~6s of silence (`ffmpeg -f lavfi -i anullsrc ...` concatenated in front) gave the journalist room to start before the delegate's recorded voice began — after which interruption happened naturally and repeatably. See `FAILURES.md`.
