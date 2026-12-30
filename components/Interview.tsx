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
  const [copied, setCopied] = useState(false);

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
        body: JSON.stringify({
          transcript: entries.map((e) => ({ speaker: e.speaker, text: e.text })),
          country: country.trim(),
          agenda: agenda.trim(),
        }),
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
    setCopied(false);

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

  const handleNewInterview = () => {
    setStatus("idle");
    setTranscript([]);
    setStory(null);
    setStoryState("idle");
    setStoryError(undefined);
    setCopied(false);
  };

  const handleCopyStory = () => {
    if (!story) return;
    const quoteLines = story.quotes.map((q) => `"${q}"`).join("\n");
    const dodgedLines = story.dodgedQuestions.length
      ? `\n\nQuestions left unanswered:\n${story.dodgedQuestions.join("\n")}`
      : "";
    const text = `${story.headline}\n\n${story.article}\n\n${quoteLines}${dodgedLines}`;
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      })
      .catch(() => {
        // clipboard permission denied or unavailable — not critical, no-op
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
    transcriptForStoryRef.current = transcript;
  }, [transcript]);

  const minutes = Math.floor(secondsLeft / 60);
  const seconds = secondsLeft % 60;
  const showBriefingForm = status === "idle" || status === "mic-blocked" || status === "error" || status === "quota-reached";
  const statusClassName = `status${status === "live" ? " status--live" : ""}${
    status === "mic-blocked" || status === "connection-lost" || status === "quota-reached" || status === "error" ? " status--error" : ""
  }`;

  return (
    <main className="page">
      <header className="masthead">
        <div className="masthead__title">Press Room</div>
        <p className="masthead__tagline">A live spoken Model UN press interview, up to 3 minutes</p>
      </header>

      {showBriefingForm && (
        <div className="panel">
          <label>
            <span className="field__label">Country you represent</span>
            <input
              className="input"
              value={country}
              onChange={(e) => setCountry(e.target.value.slice(0, MAX_COUNTRY_LENGTH))}
              maxLength={MAX_COUNTRY_LENGTH}
              placeholder="e.g. Brazil"
            />
          </label>
          <label>
            <span className="field__label">Agenda item</span>
            <input
              className="input"
              value={agenda}
              onChange={(e) => setAgenda(e.target.value.slice(0, MAX_AGENDA_LENGTH))}
              maxLength={MAX_AGENDA_LENGTH}
              placeholder="e.g. Reforming UN Security Council veto power"
            />
          </label>
          <p className="disclosure">
            Use headphones for the best experience. Your audio is sent to Google&apos;s Gemini API to run this
            interview, and on the free tier that data may be used by Google to improve its products.
          </p>
        </div>
      )}

      <div className="controls">
        {!isLive ? (
          <button className="button" onClick={handleStart} disabled={!canStart}>
            Start
          </button>
        ) : (
          <button className="button button--danger" onClick={handleStop}>
            Stop
          </button>
        )}
        {status === "live" && (
          <span className="timer">
            {minutes}:{seconds.toString().padStart(2, "0")} remaining
          </span>
        )}
        {status === "ended" && (
          <button className="button button--secondary" onClick={handleNewInterview}>
            New interview
          </button>
        )}
      </div>

      {status !== "idle" && (
        <p className={statusClassName}>
          {STATUS_MESSAGES[status as SessionStatus]}
          {detail ? ` (${detail})` : ""}
        </p>
      )}

      <div className="transcript">
        {transcript.length === 0 ? (
          <p className="transcript__placeholder">Transcript will appear here once the interview starts.</p>
        ) : (
          transcript.map((entry) => (
            <p key={entry.id} className="transcript__line">
              <span className="transcript__speaker">{entry.speaker === "user" ? "You" : "Journalist"}</span>
              {entry.text}
            </p>
          ))
        )}
        <div ref={transcriptEndRef} />
      </div>

      {storyState !== "idle" && (
        <div>
          {storyState === "loading" && <p className="status">Writing the story…</p>}

          {storyState === "not-enough" && (
            <p className="status">There wasn&apos;t enough said in this interview to write a story.</p>
          )}

          {storyState === "error" && (
            <div>
              <p className="status status--error">
                Couldn&apos;t generate the story{storyError ? `: ${storyError}` : "."}
              </p>
              <button className="button" onClick={() => void fetchStory(transcriptForStoryRef.current)}>
                Retry
              </button>
            </div>
          )}

          {storyState === "ready" && story && (
            <article className="story">
              <p className="story__kicker">AI-generated practice story, not real news</p>
              <h2 className="story__headline">{story.headline}</h2>
              <p className="story__body">{story.article}</p>

              {story.quotes.length > 0 && (
                <ul className="pullquotes">
                  {story.quotes.map((q, i) => (
                    <li key={i} className="pullquote">
                      &ldquo;{q}&rdquo;
                    </li>
                  ))}
                </ul>
              )}

              {story.dodgedQuestions.length > 0 && (
                <div className="dodged-box">
                  <span className="dodged-box__title">Questions left unanswered</span>
                  <ul>
                    {story.dodgedQuestions.map((q, i) => (
                      <li key={i}>{q}</li>
                    ))}
                  </ul>
                </div>
              )}

              {story.unverifiedRemovedCount > 0 && (
                <p className="story__note">
                  {story.unverifiedRemovedCount} unverified quote{story.unverifiedRemovedCount === 1 ? "" : "s"}{" "}
                  removed.
                </p>
              )}

              <div className="story__actions">
                <button className="button button--secondary" onClick={handleCopyStory}>
                  {copied ? "Copied!" : "Copy story"}
                </button>
                <button className="button button--secondary" onClick={handleNewInterview}>
                  New interview
                </button>
              </div>
            </article>
          )}
        </div>
      )}
    </main>
  );
}
