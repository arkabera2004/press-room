import { GoogleGenAI, Modality } from "@google/genai";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const LIVE_MODEL = "gemini-live-1";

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

  const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: "v1alpha" } });

  try {
    const token = await ai.authTokens.create({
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

    return NextResponse.json({ token: token.name, model: LIVE_MODEL });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const quotaExceeded = /quota|rate.?limit|429/i.test(message);
    return NextResponse.json(
      { error: quotaExceeded ? "quota_reached" : "token_creation_failed", message },
      { status: quotaExceeded ? 429 : 502 },
    );
  }
}
