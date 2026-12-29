import { describe, expect, it } from "vitest";
import { validateTranscript } from "../route";

describe("validateTranscript", () => {
  const valid = [
    { speaker: "journalist", text: "What is your position?" },
    { speaker: "user", text: "We support reform." },
  ];

  it("accepts a well-formed transcript", () => {
    const result = validateTranscript({ transcript: valid });
    expect(result).toEqual({ entries: valid });
  });

  it("rejects a missing transcript", () => {
    expect(validateTranscript({})).toEqual({ error: "transcript must be a non-empty array." });
  });

  it("rejects an empty transcript", () => {
    expect(validateTranscript({ transcript: [] })).toEqual({ error: "transcript must be a non-empty array." });
  });

  it("rejects a non-array transcript", () => {
    expect(validateTranscript({ transcript: "not an array" })).toEqual({
      error: "transcript must be a non-empty array.",
    });
  });

  it("rejects more than 500 lines", () => {
    const tooMany = Array.from({ length: 501 }, () => ({ speaker: "user", text: "hi" }));
    expect(validateTranscript({ transcript: tooMany })).toEqual({
      error: "transcript must have 500 lines or fewer.",
    });
  });

  it("rejects a bad speaker value", () => {
    expect(validateTranscript({ transcript: [{ speaker: "moderator", text: "hi" }] })).toEqual({
      error: "each transcript line needs a speaker (user|journalist) and text.",
    });
  });

  it("rejects a non-string text field", () => {
    expect(validateTranscript({ transcript: [{ speaker: "user", text: 123 }] })).toEqual({
      error: "each transcript line needs a speaker (user|journalist) and text.",
    });
  });

  it("rejects a transcript over the max total character size", () => {
    const huge = [{ speaker: "user", text: "x".repeat(20001) }];
    expect(validateTranscript({ transcript: huge })).toEqual({
      error: "transcript must be 20000 characters or fewer.",
    });
  });
});
