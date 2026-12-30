import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mockConnect = vi.fn();

vi.mock("@google/genai", () => ({
  GoogleGenAI: vi.fn().mockImplementation(function FakeGoogleGenAI() {
    return { live: { connect: mockConnect } };
  }),
}));

import { startLiveSession } from "../live-session";

/** Flushes several microtask + one macrotask round so chained awaits in
 * startLiveSession (getUserMedia -> fetch -> json -> connect) settle. */
async function flush() {
  for (let i = 0; i < 5; i++) await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
}

class FakeAudioContext {
  currentTime = 0;
  destination = {};
  close = vi.fn().mockResolvedValue(undefined);
  createMediaStreamSource = vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() });
  createScriptProcessor = vi.fn().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn(), onaudioprocess: null });
  createBuffer = vi.fn().mockReturnValue({ copyToChannel: vi.fn(), duration: 0 });
  createBufferSource = vi.fn().mockReturnValue({ connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null });
}

function makeFakeStream() {
  const track = { stop: vi.fn() };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

function makeFakeSession() {
  return { close: vi.fn(), sendClientContent: vi.fn(), sendRealtimeInput: vi.fn() };
}

beforeEach(() => {
  vi.stubGlobal("AudioContext", FakeAudioContext);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn() } });
  vi.stubGlobal("fetch", vi.fn());
  mockConnect.mockReset();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("startLiveSession — stop while connecting", () => {
  it("never goes live if stop() is called before getUserMedia resolves", async () => {
    const { stream, track } = makeFakeStream();
    let resolveGetUserMedia!: (s: unknown) => void;
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockImplementation(
      () => new Promise((resolve) => (resolveGetUserMedia = resolve)),
    );

    const onStatus = vi.fn();
    const handle = startLiveSession({ country: "Brazil", agenda: "Veto reform" }, { onStatus, onTranscript: vi.fn() });

    handle.stop(); // cancel before the mic prompt even resolves
    resolveGetUserMedia(stream);
    await flush();

    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls.some(([s]) => s === "live")).toBe(false);
  });

  it("closes the session and never goes live if stop() is called while the socket is still opening", async () => {
    const { stream, track } = makeFakeStream();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(stream);
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ token: "auth_tokens/fake", model: "gemini-live-1" }),
    });

    const fakeSession = makeFakeSession();
    let resolveConnect!: (s: unknown) => void;
    mockConnect.mockImplementation(() => new Promise((resolve) => (resolveConnect = resolve)));

    const onStatus = vi.fn();
    const handle = startLiveSession({ country: "Brazil", agenda: "Veto reform" }, { onStatus, onTranscript: vi.fn() });

    await flush(); // let getUserMedia + token fetch settle; connect() is now pending
    handle.stop(); // cancel while the socket is still opening
    resolveConnect(fakeSession);
    await flush();

    expect(fakeSession.close).toHaveBeenCalledTimes(1);
    expect(fakeSession.sendClientContent).not.toHaveBeenCalled(); // journalist never kicked off
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls.some(([s]) => s === "live")).toBe(false);
  });
});

describe("startLiveSession — disconnect from the server side", () => {
  it("turns off the mic when the socket closes unexpectedly (onclose)", async () => {
    const { stream, track } = makeFakeStream();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(stream);
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ token: "auth_tokens/fake", model: "gemini-live-1" }),
    });
    const fakeSession = makeFakeSession();
    let capturedCallbacks: { onclose: (e: { code: number; reason: string }) => void } | undefined;
    mockConnect.mockImplementation((params: { callbacks: typeof capturedCallbacks }) => {
      capturedCallbacks = params.callbacks;
      return Promise.resolve(fakeSession);
    });

    const onStatus = vi.fn();
    startLiveSession({ country: "Brazil", agenda: "Veto reform" }, { onStatus, onTranscript: vi.fn() });
    await flush(); // reach "live"

    // Server drops the connection — never initiated by our own stop().
    capturedCallbacks!.onclose({ code: 1006, reason: "abnormal closure" });

    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls.some(([s]) => s === "connection-lost")).toBe(true);
  });

  it("turns off the mic on a socket error (onerror)", async () => {
    const { stream, track } = makeFakeStream();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(stream);
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ token: "auth_tokens/fake", model: "gemini-live-1" }),
    });
    const fakeSession = makeFakeSession();
    let capturedCallbacks: { onerror: (e: unknown) => void } | undefined;
    mockConnect.mockImplementation((params: { callbacks: typeof capturedCallbacks }) => {
      capturedCallbacks = params.callbacks;
      return Promise.resolve(fakeSession);
    });

    const onStatus = vi.fn();
    startLiveSession({ country: "Brazil", agenda: "Veto reform" }, { onStatus, onTranscript: vi.fn() });
    await flush(); // reach "live"

    capturedCallbacks!.onerror(new Event("error"));

    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(onStatus.mock.calls.some(([s]) => s === "connection-lost")).toBe(true);
  });
});

describe("startLiveSession — cleanup is idempotent", () => {
  it("stop() is safe to call twice without double side effects", async () => {
    const { stream, track } = makeFakeStream();
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockResolvedValue(stream);
    (fetch as unknown as ReturnType<typeof vi.fn>).mockResolvedValue({
      ok: true,
      json: async () => ({ token: "auth_tokens/fake", model: "gemini-live-1" }),
    });
    const fakeSession = makeFakeSession();
    mockConnect.mockResolvedValue(fakeSession);

    const handle = startLiveSession(
      { country: "Brazil", agenda: "Veto reform" },
      { onStatus: vi.fn(), onTranscript: vi.fn() },
    );
    await flush(); // reach "live"

    expect(() => {
      handle.stop();
      handle.stop();
    }).not.toThrow();

    expect(fakeSession.close).toHaveBeenCalledTimes(1);
    expect(track.stop).toHaveBeenCalledTimes(1);
  });
});
