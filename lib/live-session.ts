import { GoogleGenAI, type Session } from "@google/genai";

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

/**
 * Official Gemini docs (aistudio.google.com/docs/live-api/ephemeral-tokens,
 * Dec 2026) say ephemeral tokens require apiVersion "v1beta" ("v1alpha"
 * omitted returns 404). The installed @google/genai SDK (3.12.0) instead
 * warns in its own source if apiVersion isn't "v1alpha" for the live.connect
 * step. This could not be live-tested (no API key available) — see
 * DECISIONS.md and HUMAN_TODO.md.
 */
const LIVE_API_VERSION = "v1beta";

export type SessionStatus =
  | "connecting"
  | "live"
  | "ended"
  | "mic-blocked"
  | "connection-lost"
  | "quota-reached"
  | "error";

export type TranscriptEntry = {
  id: string;
  speaker: "user" | "journalist";
  text: string;
};

export interface LiveSessionHandlers {
  onStatus: (status: SessionStatus, detail?: string) => void;
  onTranscript: (entries: TranscriptEntry[]) => void;
}

export interface LiveSessionHandle {
  /** Stops the session. Safe to call multiple times, and safe to call while
   * still connecting (the session will never go live afterwards). */
  stop: () => void;
  /** Tells the journalist time is almost up, so it wraps up with a closing
   * question instead of starting a new line of questioning. No-op if not live. */
  notifyTimeAlmostUp: () => void;
}

export interface StartLiveSessionInput {
  country: string;
  agenda: string;
}

/** Downsamples a Float32 PCM buffer from `fromRate` to `toRate` via linear interpolation. */
function downsample(input: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (fromRate === toRate) return input;
  const ratio = fromRate / toRate;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const srcIndex = i * ratio;
    const lo = Math.floor(srcIndex);
    const hi = Math.min(lo + 1, input.length - 1);
    const frac = srcIndex - lo;
    out[i] = input[lo] + (input[hi] - input[lo]) * frac;
  }
  return out;
}

function float32ToPcm16Base64(float32: Float32Array): string {
  const pcm16 = new Int16Array(float32.length);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  const bytes = new Uint8Array(pcm16.buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

function base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const pcm16 = new Int16Array(bytes.buffer);
  const float32 = new Float32Array(pcm16.length);
  for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i] / 0x8000;
  return float32;
}

/**
 * Starts a live interview session. Returns a handle synchronously so the
 * caller can stop() immediately, even before the mic/token/socket setup
 * (all async) has finished — stop() cancels whichever step is in flight and
 * the session never goes live afterwards.
 */
export function startLiveSession(
  { country, agenda }: StartLiveSessionInput,
  handlers: LiveSessionHandlers,
): LiveSessionHandle {
  let cancelled = false;
  let stopped = false;
  let notifyTimeAlmostUpFn: (() => void) | null = null;

  let stream: MediaStream | null = null;
  let session: Session | null = null;
  let captureContext: AudioContext | null = null;
  let playbackContext: AudioContext | null = null;
  let processor: ScriptProcessorNode | null = null;
  let micSource: MediaStreamAudioSourceNode | null = null;
  let activeSources: AudioBufferSourceNode[] = [];

  function clearPlaybackQueue() {
    activeSources.forEach((src) => {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    });
    activeSources = [];
  }

  /**
   * Tears down whatever resources exist right now and nulls each one out, so
   * it's safe to call repeatedly: a resource created *after* an earlier
   * cleanup() call (e.g. a session that finishes connecting after stop() was
   * already called once) still gets closed the next time cleanup() runs,
   * instead of being silently skipped by an all-or-nothing "already cleaned
   * up" flag.
   */
  function cleanup() {
    try {
      processor?.disconnect();
    } catch {
      // already disconnected
    }
    processor = null;
    try {
      micSource?.disconnect();
    } catch {
      // already disconnected
    }
    micSource = null;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    clearPlaybackQueue();
    try {
      captureContext?.close();
    } catch {
      // already closed
    }
    captureContext = null;
    try {
      playbackContext?.close();
    } catch {
      // already closed
    }
    playbackContext = null;
    try {
      session?.close();
    } catch {
      // already closed
    }
    session = null;
  }

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelled = true;
    cleanup();
    handlers.onStatus("ended");
  };

  const notifyTimeAlmostUp = () => {
    notifyTimeAlmostUpFn?.();
  };

  (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      if (!cancelled) handlers.onStatus("mic-blocked");
      return;
    }
    if (cancelled) {
      cleanup();
      return;
    }

    handlers.onStatus("connecting");

    let token: string;
    let model: string;
    try {
      const tokenRes = await fetch("/api/ephemeral-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ country, agenda }),
      });
      if (!tokenRes.ok) {
        const body = await tokenRes.json().catch(() => ({ error: "token_creation_failed" }));
        if (!cancelled) {
          const status: SessionStatus = tokenRes.status === 429 ? "quota-reached" : "error";
          handlers.onStatus(status, body.message);
        }
        cleanup();
        return;
      }
      const parsed = (await tokenRes.json()) as { token: string; model: string };
      token = parsed.token;
      model = parsed.model;
    } catch (err) {
      if (!cancelled) handlers.onStatus("error", err instanceof Error ? err.message : String(err));
      cleanup();
      return;
    }
    if (cancelled) {
      cleanup();
      return;
    }

    const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: LIVE_API_VERSION } });

    playbackContext = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
    let nextPlaybackTime = 0;

    function queuePlayback(base64Audio: string) {
      if (!playbackContext) return;
      const float32 = base64ToFloat32(base64Audio);
      const buffer = playbackContext.createBuffer(1, float32.length, OUTPUT_SAMPLE_RATE);
      buffer.copyToChannel(float32, 0);
      const source = playbackContext.createBufferSource();
      source.buffer = buffer;
      source.connect(playbackContext.destination);
      const startAt = Math.max(nextPlaybackTime, playbackContext.currentTime);
      source.start(startAt);
      nextPlaybackTime = startAt + buffer.duration;
      activeSources.push(source);
      source.onended = () => {
        activeSources = activeSources.filter((s) => s !== source);
      };
    }

    const transcript: TranscriptEntry[] = [];
    let currentUserLine: TranscriptEntry | null = null;
    let currentJournalistLine: TranscriptEntry | null = null;
    let idCounter = 0;
    const emitTranscript = () => handlers.onTranscript([...transcript]);

    try {
      session = await ai.live.connect({
        model,
        callbacks: {
          onopen: () => {
            // Fires before `session` is assigned below (SDK resolves the
            // connect() promise only after setup completes) — status only.
            if (!cancelled) handlers.onStatus("live");
          },
          onmessage: (message) => {
            if (cancelled) return;
            const content = message.serverContent;
            if (!content) return;

            if (content.interrupted) {
              nextPlaybackTime = playbackContext?.currentTime ?? 0;
              clearPlaybackQueue();
            }

            const audioData = message.data;
            if (audioData) queuePlayback(audioData);

            const inputChunk = content.inputTranscription?.text;
            if (inputChunk) {
              if (!currentUserLine) {
                currentUserLine = { id: `u-${idCounter++}`, speaker: "user", text: "" };
                transcript.push(currentUserLine);
              }
              currentUserLine.text += inputChunk;
              emitTranscript();
            }
            if (content.inputTranscription?.finished) currentUserLine = null;

            const outputChunk = content.outputTranscription?.text;
            if (outputChunk) {
              if (!currentJournalistLine) {
                currentJournalistLine = { id: `j-${idCounter++}`, speaker: "journalist", text: "" };
                transcript.push(currentJournalistLine);
              }
              currentJournalistLine.text += outputChunk;
              emitTranscript();
            }
            if (content.outputTranscription?.finished) currentJournalistLine = null;

            if (content.turnComplete) {
              currentUserLine = null;
              currentJournalistLine = null;
            }
          },
          onerror: (event) => {
            // Never log the token or the event's raw contents, which could echo it back.
            console.error("[live-session] socket error");
            const wasAlreadyCancelled = cancelled;
            cleanup(); // the connection is gone either way — mic and contexts must stop
            if (!wasAlreadyCancelled) handlers.onStatus("connection-lost");
            void event;
          },
          onclose: (event) => {
            console.log(`[live-session] closed code=${event.code} reason=${event.reason || "(none)"}`);
            const wasAlreadyCancelled = cancelled;
            cleanup(); // safe to call even if stop() already did — see cleanup()'s own doc
            if (wasAlreadyCancelled) return;
            const quota = /quota|rate.?limit/i.test(event.reason ?? "");
            handlers.onStatus(quota ? "quota-reached" : "connection-lost", event.reason);
          },
        },
      });
    } catch (err) {
      if (!cancelled) handlers.onStatus("error", err instanceof Error ? err.message : String(err));
      cleanup();
      return;
    }

    if (cancelled) {
      // Stop() was called while the socket was still opening — never go live.
      cleanup();
      return;
    }

    // The journalist opens the interview without waiting for the delegate
    // to speak first.
    session.sendClientContent({ turnComplete: true });
    notifyTimeAlmostUpFn = () => {
      try {
        session?.sendClientContent({
          turns: "The interview is almost out of time. Wrap up now: ask for the delegate's one closing line, then stop asking new questions.",
          turnComplete: true,
        });
      } catch {
        // session already closed
      }
    };

    // --- Capture (downsampled to 16kHz PCM for the model) ---
    captureContext = new AudioContext();
    micSource = captureContext.createMediaStreamSource(stream);
    processor = captureContext.createScriptProcessor(4096, 1, 1);
    micSource.connect(processor);
    processor.connect(captureContext.destination);
    processor.onaudioprocess = (event) => {
      if (cancelled || !session || !captureContext) return;
      const input = event.inputBuffer.getChannelData(0);
      const resampled = downsample(input, captureContext.sampleRate, INPUT_SAMPLE_RATE);
      const base64 = float32ToPcm16Base64(resampled);
      session.sendRealtimeInput({ audio: { data: base64, mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` } });
    };
  })();

  return { stop, notifyTimeAlmostUp };
}
