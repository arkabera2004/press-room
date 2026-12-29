"use client";

import { useEffect, useRef, useState } from "react";
import {
  startLiveSession,
  type LiveSessionHandle,
  type SessionStatus,
  type TranscriptEntry,
} from "@/lib/live-session";

const SESSION_LIMIT_SECONDS = 3 * 60;

const STATUS_MESSAGES: Partial<Record<SessionStatus, string>> = {
  connecting: "Connecting to the journalist…",
  live: "Live — speak any time, you can interrupt the journalist.",
  ended: "Interview ended.",
  "mic-blocked": "Microphone access blocked. Allow microphone access in your browser and try again.",
  "connection-lost": "Connection lost. Tap Start to reconnect.",
  "quota-reached": "Rate limit reached for the free tier. Wait a bit and try again.",
  error: "Something went wrong starting the interview.",
};

export default function Interview() {
  const [status, setStatus] = useState<SessionStatus | "idle">("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(SESSION_LIMIT_SECONDS);

  const sessionRef = useRef<LiveSessionHandle | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const handleStop = () => {
    stopTimer();
    sessionRef.current?.stop();
    sessionRef.current = null;
  };

  const handleStart = () => {
    if (isLive) return; // already connecting/live — ignore a second click
    setDetail(undefined);
    setTranscript([]);
    setSecondsLeft(SESSION_LIMIT_SECONDS);
    setStatus("connecting");

    // startLiveSession returns the handle synchronously (before mic/token/
    // socket setup finishes), so Stop works immediately even mid-connect.
    sessionRef.current = startLiveSession({
      onStatus: (next, nextDetail) => {
        setStatus(next);
        setDetail(nextDetail);
        if (next === "live") {
          stopTimer();
          timerRef.current = setInterval(() => {
            setSecondsLeft((s) => {
              if (s <= 1) {
                handleStop();
                return 0;
              }
              return s - 1;
            });
          }, 1000);
        }
        if (next === "ended" || next === "mic-blocked" || next === "connection-lost" || next === "quota-reached" || next === "error") {
          stopTimer();
        }
      },
      onTranscript: setTranscript,
    });
  };

  useEffect(() => {
    return () => {
      stopTimer();
      sessionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [transcript]);

  const isLive = status === "connecting" || status === "live";
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "2rem 1rem", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>Press Room</h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        A live spoken interview with an AI journalist. Click Start and talk — you can interrupt at any time.
      </p>

      <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1rem" }}>
        {!isLive ? (
          <button onClick={handleStart} style={buttonStyle("#111")}>
            Start
          </button>
        ) : (
          <button onClick={handleStop} style={buttonStyle("#b00020")}>
            Stop
          </button>
        )}
        {status === "live" && (
          <span style={{ fontVariantNumeric: "tabular-nums", color: "#444" }}>
            {minutes}:{seconds.toString().padStart(2, "0")} remaining
          </span>
        )}
      </div>

      {status !== "idle" && (
        <p style={{ color: status === "live" ? "#117a37" : "#444", marginBottom: "1.5rem" }}>
          {STATUS_MESSAGES[status as SessionStatus]}
          {detail ? ` (${detail})` : ""}
        </p>
      )}

      <div
        style={{
          border: "1px solid #ddd",
          borderRadius: 8,
          padding: "1rem",
          minHeight: 240,
          maxHeight: 420,
          overflowY: "auto",
          background: "#fafafa",
        }}
      >
        {transcript.length === 0 ? (
          <p style={{ color: "#999" }}>Transcript will appear here once the interview starts.</p>
        ) : (
          transcript.map((entry) => (
            <p key={entry.id} style={{ margin: "0 0 0.75rem" }}>
              <strong>{entry.speaker === "user" ? "You" : "Journalist"}:</strong> {entry.text}
            </p>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>
    </main>
  );
}

function buttonStyle(background: string): React.CSSProperties {
  return {
    background,
    color: "#fff",
    border: "none",
    borderRadius: 8,
    padding: "0.6rem 1.4rem",
    fontSize: "1rem",
    cursor: "pointer",
  };
}
