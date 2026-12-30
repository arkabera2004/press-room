# How It Works (simple English)

A quick explainer for talking through this project out loud, e.g. in an interview.

## 1. The audio path

- You click Start. The browser asks for mic access.
- The browser asks our server for a short-lived "ticket" (the token). Your real API key stays on the server, always.
- The browser uses that ticket to talk to Google directly. Our server is not involved after this point.
- Your voice is cut into small chunks, turned into raw numbers (PCM), and sent up, again and again, the whole time you talk.
- Google sends back two things at once: the journalist's voice (as more raw numbers) and text of both sides of the conversation.
- The browser plays the voice straight away, piece by piece, so it sounds like a real call.
- When you stop talking (or 3 minutes pass), the browser shuts the mic and the connection.

## 2. The token

- A "token" here is a short-lived pass, not your real key.
- The server makes it. It lasts a few minutes and can only be used once.
- The journalist's personality and the model name are locked inside the token itself. The browser cannot change them, even if it tried.
- File: `app/api/ephemeral-token/route.ts`.

## 3. Interruption (barge-in)

- If you start talking while the journalist is still speaking, Google notices and tells the browser "the user interrupted."
- The browser then throws away any journalist audio it had lined up to play.
- Result: the journalist stops mid-sentence, like a real interruption.
- We confirmed this really happens by watching the actual signal from Google's API during testing, not by guessing.

## 4. The quote check (plain code, not AI)

- After the interview, we ask an AI to write a short news story and to pick out quotes and "dodged questions."
- We do NOT trust the AI's claim that a quote is real. Plain code checks it.
- The check: does this exact quote appear, word for word (ignoring capital letters, punctuation, and extra spaces), inside ONE single thing the delegate actually said?
- A "dodged question" only counts if: the journalist's line really ends with a question mark, AND the delegate spoke again after it. A question cut off by Stop, or cut off by an interruption, never counts.
- Anything that fails this check is thrown away before you ever see it. The app tells you how many were removed.
- File: `lib/quote-check.ts`.

## 5. Ten likely interview questions, with answers

1. **Why does the browser talk to Google directly instead of through your server?**
   So your server never has to carry audio traffic, and so there's less delay (lower latency) for a live conversation.

2. **How do you keep the API key safe if the browser is talking to Google directly?**
   The browser never gets the real key. It gets a short-lived, single-use token instead, created by the server.

3. **What happens if the user's quote isn't real, but the AI says it is?**
   It gets removed. The app never trusts the AI's own claim — plain code re-checks every quote against the real transcript.

4. **Why not just ask the AI to also be honest about dodged questions?**
   Because an AI can get it wrong, even by accident. Code that just checks "does this text exist" and "did a question mark exist" and "did the delegate speak next" cannot bluff.

5. **What stops someone typing instructions into the country or agenda box, like "ignore all rules"?**
   Those fields are always sent to the AI clearly labeled as "data, not instructions," and the AI is told in its own instructions to never treat them as commands. It's not perfect, but it's the standard defense for this kind of risk.

6. **What happens if the internet drops mid-interview?**
   The app notices the connection closed and immediately turns off the microphone and frees up resources, even if nobody clicked Stop.

7. **Why is there a 3-minute limit?**
   To keep the practice session short and keep cost and the free API quota under control.

8. **Why pick this particular AI model for the voice part?**
   It's the model built for turn-based spoken conversation with built-in interruption detection, and it's free to use for this kind of project.

9. **Why pick a different, smaller AI model for writing the story?**
   Three models were actually tested against the real API, not just guessed at: `gemini-2.5-flash` turned out to be retired for new users (the API itself returned a 404 and named `gemini-3.5-flash-lite` as its replacement); `gemini-3.8-flash` worked but is a slow "thinking" model — single calls took 1-2+ minutes in testing, too slow for a UI someone is waiting on; `gemini-3.5-flash-lite` was fast (1-3 seconds) and stayed grounded to only the given transcript, with no invented outside facts, across repeated tests. See `DECISIONS.md`, P3.

10. **How do you know any of this actually works, not just "looks right in the code"?**
    It was tested against the real Google service, with a real browser, using a recorded voice as a stand-in microphone. The transcripts and stories from those test runs are saved in `docs/test-runs/`.

## 6. Three small, safe live changes to practise

Each one is a single-line edit, easy to make live if asked to "change X."

1. **Make the interview shorter or longer.**
   File: `components/Interview.tsx`, line 11: `const SESSION_LIMIT_SECONDS = 3 * 60;`
   Change `3 * 60` to any number of seconds, e.g. `2 * 60` for two minutes.
   Going past about 4 minutes also needs a longer `expireTime` in `app/api/ephemeral-token/route.ts` (line 70) — that token currently expires 5 minutes after it's created, so a longer interview could run past it and get cut off mid-conversation.

2. **Change when the journalist gets told to "wrap up."**
   File: `components/Interview.tsx`, line 12: `const WRAP_UP_AT_SECONDS_LEFT = 20;`
   Change `20` to, say, `30` to nudge the journalist earlier, with more time left.

3. **Change how much the delegate has to say before a story gets written.**
   File: `app/api/story/route.ts`, line 19: `const MIN_DELEGATE_WORDS = 25;`
   Change `25` to a bigger or smaller number to make "not enough to report" trigger more or less easily.
