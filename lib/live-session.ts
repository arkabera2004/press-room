import { GoogleGenAI, type Session } from "@google/genai";

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;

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
  stop: () => void;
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

export async function startLiveSession(handlers: LiveSessionHandlers): Promise<LiveSessionHandle> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    handlers.onStatus("mic-blocked");
    throw new Error("mic-blocked");
  }

  handlers.onStatus("connecting");

  const tokenRes = await fetch("/api/ephemeral-token", { method: "POST" });
  if (!tokenRes.ok) {
    stream.getTracks().forEach((t) => t.stop());
    const body = await tokenRes.json().catch(() => ({ error: "token_creation_failed" }));
    const status: SessionStatus = tokenRes.status === 429 ? "quota-reached" : "error";
    handlers.onStatus(status, body.message);
    throw new Error(body.error ?? "token_creation_failed");
  }
  const { token, model } = (await tokenRes.json()) as { token: string; model: string };

  const ai = new GoogleGenAI({ apiKey: token, httpOptions: { apiVersion: "v1alpha" } });

  const transcript: TranscriptEntry[] = [];
  let currentUserLine: TranscriptEntry | null = null;
  let currentJournalistLine: TranscriptEntry | null = null;
  let idCounter = 0;
  let stoppedByUser = false;

  const emitTranscript = () => handlers.onTranscript([...transcript]);

  // --- Playback (24kHz PCM from the model) ---
  const playbackContext = new AudioContext({ sampleRate: OUTPUT_SAMPLE_RATE });
  let nextPlaybackTime = 0;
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
    nextPlaybackTime = playbackContext.currentTime;
  }

  function queuePlayback(base64Audio: string) {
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

  let session: Session;
  try {
    session = await ai.live.connect({
      model,
      callbacks: {
        onopen: () => handlers.onStatus("live"),
        onmessage: (message) => {
          const content = message.serverContent;
          if (!content) return;

          if (content.interrupted) {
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
        onerror: () => {
          if (!stoppedByUser) handlers.onStatus("connection-lost");
        },
        onclose: (event) => {
          if (stoppedByUser) return;
          const quota = /quota|rate.?limit/i.test(event.reason ?? "");
          handlers.onStatus(quota ? "quota-reached" : "connection-lost", event.reason);
        },
      },
    });
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop());
    playbackContext.close();
    handlers.onStatus("error", err instanceof Error ? err.message : String(err));
    throw err;
  }

  // --- Capture (downsampled to 16kHz PCM for the model) ---
  const captureContext = new AudioContext();
  const micSource = captureContext.createMediaStreamSource(stream);
  const processor = captureContext.createScriptProcessor(4096, 1, 1);
  micSource.connect(processor);
  processor.connect(captureContext.destination);
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    const resampled = downsample(input, captureContext.sampleRate, INPUT_SAMPLE_RATE);
    const base64 = float32ToPcm16Base64(resampled);
    session.sendRealtimeInput({ audio: { data: base64, mimeType: `audio/pcm;rate=${INPUT_SAMPLE_RATE}` } });
  };

  const stop = () => {
    stoppedByUser = true;
    processor.disconnect();
    micSource.disconnect();
    stream.getTracks().forEach((t) => t.stop());
    captureContext.close();
    clearPlaybackQueue();
    playbackContext.close();
    session.close();
    handlers.onStatus("ended");
  };

  return { stop };
}
