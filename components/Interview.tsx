"use client";

import { useEffect, useRef, useState } from "react";
import {
  startLiveSession,
  type LiveSessionHandle,
  type SessionStatus,
  type TranscriptEntry,
} from "@/lib/live-session";

const SESSION_LIMIT_SECONDS = 3 * 60;
const WRAP_UP_AT_SECONDS_LEFT = 20;
const MAX_COUNTRY_LENGTH = 60;
const MAX_AGENDA_LENGTH = 200;

type Story = {
  headline: string;
  article: string;
  quotes: string[];
  dodgedQuestions: string[];
  unverifiedRemovedCount: number;
};

type StoryState = "idle" | "loading" | "ready" | "not-enough" | "error";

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
  const [country, setCountry] = useState("");
  const [agenda, setAgenda] = useState("");
  const [status, setStatus] = useState<SessionStatus | "idle">("idle");
  const [detail, setDetail] = useState<string | undefined>();
  const [transcript, setTranscript] = useState<TranscriptEntry[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(SESSION_LIMIT_SECONDS);
  const [storyState, setStoryState] = useState<StoryState>("idle");
  const [story, setStory] = useState<Story | null>(null);
  const [storyError, setStoryError] = useState<string | undefined>();

  const sessionRef = useRef<LiveSessionHandle | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wrappedUpRef = useRef(false);
  const transcriptEndRef = useRef<HTMLDivElement>(null);
  const transcriptForStoryRef = useRef<TranscriptEntry[]>([]);

  const fetchStory = async (entries: TranscriptEntry[]) => {
    setStoryState("loading");
    setStoryError(undefined);
    try {
      const res = await fetch("/api/story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ transcript: entries.map((e) => ({ speaker: e.speaker, text: e.text })) }),
      });
      const body = await res.json();
      if (!res.ok) {
        setStoryState("error");
        setStoryError(body.message ?? "Story generation failed.");
        return;
      }
      if (body.notEnoughToReport) {
        setStoryState("not-enough");
        return;
      }
      setStory(body);
      setStoryState("ready");
    } catch (err) {
      setStoryState("error");
      setStoryError(err instanceof Error ? err.message : String(err));
    }
  };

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

  const isLive = status === "connecting" || status === "live";
  const canStart = country.trim().length > 0 && agenda.trim().length > 0 && !isLive;

  const handleStart = () => {
    if (!canStart) return;
    setDetail(undefined);
    setTranscript([]);
    setSecondsLeft(SESSION_LIMIT_SECONDS);
    setStatus("connecting");
    wrappedUpRef.current = false;
    setStory(null);
    setStoryState("idle");
    setStoryError(undefined);

    // startLiveSession returns the handle synchronously (before mic/token/
    // socket setup finishes), so Stop works immediately even mid-connect.
    sessionRef.current = startLiveSession(
      { country: country.trim(), agenda: agenda.trim() },
      {
        onStatus: (next, nextDetail) => {
          setStatus(next);
          setDetail(nextDetail);
          if (next === "live") {
            stopTimer();
            timerRef.current = setInterval(() => {
              setSecondsLeft((s) => {
                if (s === WRAP_UP_AT_SECONDS_LEFT + 1 && !wrappedUpRef.current) {
                  wrappedUpRef.current = true;
                  sessionRef.current?.notifyTimeAlmostUp();
                }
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
          if (next === "ended" && transcriptForStoryRef.current.length > 0) {
            void fetchStory(transcriptForStoryRef.current);
          }
        },
        onTranscript: setTranscript,
      },
    );
  };

  useEffect(() => {
    return () => {
      stopTimer();
      sessionRef.current?.stop();
    };
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: "smooth" });
    transcriptForStoryRef.current = transcript;
  }, [transcript]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const showBriefingForm = status === "idle" || status === "ended" || status === "mic-blocked" || status === "error" || status === "quota-reached";

  return (
    <main style={{ maxWidth: 640, margin: "0 auto", padding: "2rem 1rem", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ fontSize: "1.5rem", marginBottom: "0.25rem" }}>Press Room</h1>
      <p style={{ color: "#666", marginBottom: "1.5rem" }}>
        A live spoken Model UN press interview. Enter your country and agenda item, then face a tough AI
        journalist for up to 3 minutes.
      </p>

      {showBriefingForm && (
        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginBottom: "1rem" }}>
          <label>
            <div style={{ fontSize: "0.85rem", color: "#444", marginBottom: "0.25rem" }}>
              Country you represent
            </div>
            <input
              value={country}
              onChange={(e) => setCountry(e.target.value.slice(0, MAX_COUNTRY_LENGTH))}
              maxLength={MAX_COUNTRY_LENGTH}
              placeholder="e.g. Brazil"
              style={inputStyle}
            />
          </label>
          <label>
            <div style={{ fontSize: "0.85rem", color: "#444", marginBottom: "0.25rem" }}>Agenda item</div>
            <input
              value={agenda}
              onChange={(e) => setAgenda(e.target.value.slice(0, MAX_AGENDA_LENGTH))}
              maxLength={MAX_AGENDA_LENGTH}
              placeholder="e.g. Reforming UN Security Council veto power"
              style={inputStyle}
            />
          </label>
          <p style={{ fontSize: "0.8rem", color: "#777", margin: 0 }}>
            Use headphones for the best experience. Your audio is sent to Google&apos;s Gemini API to run this
            interview, and on the free tier that data may be used by Google to improve its products.
          </p>
        </div>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "1rem", marginBottom: "1rem" }}>
        {!isLive ? (
          <button onClick={handleStart} disabled={!canStart} style={buttonStyle("#111", !canStart)}>
            Start
          </button>
        ) : (
          <button onClick={handleStop} style={buttonStyle("#b00020", false)}>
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

      {storyState !== "idle" && (
        <div style={{ marginTop: "1.5rem", borderTop: "1px solid #ddd", paddingTop: "1.5rem" }}>
          {storyState === "loading" && <p>Writing the story…</p>}

          {storyState === "not-enough" && (
            <p>There wasn&apos;t enough said in this interview to write a story.</p>
          )}

          {storyState === "error" && (
            <div>
              <p style={{ color: "#b00020" }}>Couldn&apos;t generate the story{storyError ? `: ${storyError}` : "."}</p>
              <button
                onClick={() => void fetchStory(transcriptForStoryRef.current)}
                style={buttonStyle("#111", false)}
              >
                Retry
              </button>
            </div>
          )}

          {storyState === "ready" && story && (
            <article>
              <p style={{ fontSize: "0.75rem", color: "#999", textTransform: "uppercase", letterSpacing: "0.05em" }}>
                AI-generated practice story, not real news
              </p>
              <h2 style={{ fontSize: "1.3rem", margin: "0.25rem 0 0.75rem" }}>{story.headline}</h2>
              <p style={{ lineHeight: 1.5 }}>{story.article}</p>
              {story.quotes.length > 0 && (
                <ul>
                  {story.quotes.map((q, i) => (
                    <li key={i}>&ldquo;{q}&rdquo;</li>
                  ))}
                </ul>
              )}
              {story.dodgedQuestions.length > 0 && (
                <div>
                  <strong>Questions left unanswered</strong>
                  <ul>
                    {story.dodgedQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}
              {story.unverifiedRemovedCount > 0 && (
                <p style={{ fontSize: "0.8rem", color: "#999" }}>
                  {story.unverifiedRemovedCount} unverified quote{story.unverifiedRemovedCount === 1 ? "" : "s"} removed.
                </p>
              )}
            </article>
          )}
        </div>
      )}
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "0.5rem 0.75rem",
  fontSize: "1rem",
  border: "1px solid #ccc",
  borderRadius: 6,
  boxSizing: "border-box",
};

function buttonStyle(background: string, disabled: boolean): React.CSSProperties {
  return {
    background,
    color: "#fff",
    border: "none",
    borderRadius: 8,
    padding: "0.6rem 1.4rem",
    fontSize: "1rem",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1,
  };
}
