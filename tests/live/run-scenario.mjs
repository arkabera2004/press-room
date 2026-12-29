// Live E2E check against the real running app + real Gemini API, driving a
// real Chromium with a fake microphone fed by a pre-recorded WAV (made with
// macOS `say`). Not part of `npm test` (needs a live server + API key +
// macOS); run manually: node tests/live/run-scenario.mjs <options>
//
// Usage:
//   node tests/live/run-scenario.mjs --url http://localhost:3001 \
//     --audio /tmp/clear.wav --country Brazil --agenda "Veto reform" \
//     --label clear --run-seconds 25 --out docs/test-runs/clear.json
import { chromium } from "playwright";
import { writeFile } from "node:fs/promises";

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? fallback : process.argv[i + 1];
}

const url = arg("url", "http://localhost:3001");
const audio = arg("audio");
const country = arg("country", "Brazil");
const agenda = arg("agenda", "Veto reform");
const label = arg("label", "scenario");
const runSeconds = Number(arg("run-seconds", "25"));
const out = arg("out");

if (!audio || !out) {
  console.error("Usage: --audio <wav path> --out <json path> [--url] [--country] [--agenda] [--label] [--run-seconds]");
  process.exit(1);
}

const consoleLogs = [];
const pageErrors = [];

const browser = await chromium.launch({
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
    `--use-file-for-fake-audio-capture=${audio}`,
  ],
});
const context = await browser.newContext({ permissions: ["microphone"] });
const page = await context.newPage();
page.on("console", (msg) => consoleLogs.push(msg.text()));
page.on("pageerror", (err) => pageErrors.push(err.message));

const result = { label, note: "SYNTHETIC TEST, NOT A REAL USER", country, agenda };

try {
  await page.goto(url);
  await page.fill('input[placeholder="e.g. Brazil"]', country);
  await page.fill('input[placeholder^="e.g. Reforming"]', agenda);
  await page.click("text=Start");

  // Diagnostic: sample the status line over the first stretch of the run so
  // we can see what state the session reached, even if no transcript showed.
  result.statusTimeline = [];
  for (let i = 0; i < 8; i++) {
    await page.waitForTimeout(2000);
    const text = await page.locator(".status").first().textContent().catch(() => null);
    result.statusTimeline.push(text);
  }

  // Journalist should speak first, without waiting for the delegate.
  const journalistFirst = await page
    .locator(".transcript__line", { hasText: "Journalist" })
    .first()
    .waitFor({ timeout: 1000 })
    .then(() => true)
    .catch(() => false);
  result.journalistSpokeFirst = journalistFirst;

  // Give the fake mic audio time to be heard and transcribed, and the
  // journalist time to respond, before we stop.
  await page.waitForTimeout(Math.max(0, runSeconds * 1000 - 16000));

  result.transcript = await page.locator(".transcript__line").allTextContents();
  result.bothSpeakersAppeared =
    result.transcript.some((l) => l.startsWith("You")) && result.transcript.some((l) => l.startsWith("Journalist"));

  await page.click("text=Stop");
  const ended = await page
    .locator(".status", { hasText: "Interview ended." })
    .waitFor({ timeout: 5000 })
    .then(() => true)
    .catch(() => false);
  result.stopReachedEndedState = ended;

  // Wait for the story panel: ready, not-enough-to-report, or error.
  const storyOutcome = await Promise.race([
    page
      .locator(".story__headline")
      .waitFor({ timeout: 30000 })
      .then(() => "ready"),
    page
      .locator("text=wasn't enough said")
      .waitFor({ timeout: 30000 })
      .then(() => "not-enough"),
    page
      .locator("text=Couldn't generate the story")
      .waitFor({ timeout: 30000 })
      .then(() => "error"),
  ]).catch(() => "timeout");
  result.storyOutcome = storyOutcome;

  if (storyOutcome === "ready") {
    result.headline = await page.locator(".story__headline").textContent();
    result.article = await page.locator(".story__body").textContent();
    result.quotes = await page.locator(".pullquote").allTextContents();
    result.dodgedQuestions = await page
      .locator(".dodged-box li")
      .allTextContents()
      .catch(() => []);
    result.unverifiedNote = await page
      .locator(".story__note")
      .textContent()
      .catch(() => null);
  }
} catch (err) {
  result.error = err instanceof Error ? err.message : String(err);
} finally {
  result.consoleLogs = consoleLogs;
  result.pageErrors = pageErrors;
  await browser.close();
  await writeFile(out, JSON.stringify(result, null, 2));
  console.log(`Wrote ${out}`);
  console.log(JSON.stringify(result, null, 2));
}
