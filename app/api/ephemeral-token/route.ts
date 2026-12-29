import { GoogleGenAI, Modality } from "@google/genai";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const LIVE_MODEL = "gemini-live-1";

// See lib/live-session.ts for why v1beta: both v1beta and v1alpha were
// verified to work with a real key (onopen fired for both); v1beta matches
// the current official docs and doesn't trigger the SDK's stale warning.
const LIVE_API_VERSION = "v1beta";

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 2000;

function isQuotaError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /quota|rate.?limit|429/i.test(message);
}

async function createTokenWithRetry(
  ai: GoogleGenAI,
  journalistPrompt: string,
): Promise<Awaited<ReturnType<GoogleGenAI["authTokens"]["create"]>>> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      return await ai.authTokens.create({
        config: {
          uses: 1,
          // Session must connect within 60s of token creation, and the
          // connection itself is capped by the client's 3-minute timer.
          newSessionExpireTime: new Date(Date.now() + 60_000).toISOString(),
          expireTime: new Date(Date.now() + 5 * 60_000).toISOString(),
          liveConnectConstraints: {
            model: LIVE_MODEL,
            config: {
              responseModalities: [Modality.AUDIO],
              systemInstruction: journalistPrompt,
              inputAudioTranscription: {},
              outputAudioTranscription: {},
            },
          },
          // Lock the persona/model server-side so the browser can't override them.
          lockAdditionalFields: [],
        },
      });
    } catch (err) {
      lastErr = err;
      if (!isQuotaError(err) || attempt === MAX_RETRIES) break;
      console.warn(`[ephemeral-token] quota hit, retry ${attempt}/${MAX_RETRIES - 1}`);
      await new Promise((r) => setTimeout(r, RETRY_DELAY_MS * attempt));
    }
  }
  throw lastErr;
}

export async function POST() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "server_misconfigured", message: "GEMINI_API_KEY is not set." },
      { status: 500 },
    );
  }

  const journalistPrompt = await readFile(
    path.join(process.cwd(), "prompts", "journalist.md"),
    "utf-8",
  );

  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: LIVE_API_VERSION } });

  try {
    const token = await createTokenWithRetry(ai, journalistPrompt);
    return NextResponse.json({ token: token.name, model: LIVE_MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const quotaExceeded = isQuotaError(err);
    if (quotaExceeded) console.error("[ephemeral-token] quota still exceeded after retries");
    return NextResponse.json(
      { error: quotaExceeded ? "quota_reached" : "token_creation_failed", message },
      { status: quotaExceeded ? 429 : 502 },
    );
  }
}
