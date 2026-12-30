import { describe, expect, it } from "vitest";
import { verifyAgainstSource, verifyDodgedQuestions, wordCount } from "../quote-check";

describe("verifyAgainstSource", () => {
  const delegateLines = [
    "We support reform of veto power, specifically limiting its use in mass atrocity cases.",
    "Brazil believes the current system allows permanent members to block humanitarian intervention.",
  ];
  const journalistLines = ["What specific mechanism would Brazil propose to limit it?"];

  it("keeps an exact quote", () => {
    const { verified, removedCount } = verifyAgainstSource(
      ["limiting its use in mass atrocity cases"],
      delegateLines,
    );
    expect(verified).toEqual(["limiting its use in mass atrocity cases"]);
    expect(removedCount).toBe(0);
  });

  it("drops a quote with one word changed", () => {
    const { verified, removedCount } = verifyAgainstSource(
      ["limiting its use in major atrocity cases"], // "major" instead of "mass"
      delegateLines,
    );
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("ignores case, punctuation, and extra whitespace", () => {
    const { verified, removedCount } = verifyAgainstSource(
      ["LIMITING   its use, in MASS atrocity-cases!!"],
      delegateLines,
    );
    expect(verified).toEqual(["LIMITING   its use, in MASS atrocity-cases!!"]);
    expect(removedCount).toBe(0);
  });

  it("drops a journalist's line passed off as a delegate quote", () => {
    const { verified, removedCount } = verifyAgainstSource(
      ["What specific mechanism would Brazil propose to limit it?"],
      delegateLines, // checked against delegate lines, but this line is the journalist's
    );
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("verifies a dodged question against the journalist's own lines", () => {
    const { verified, removedCount } = verifyAgainstSource(
      ["What specific mechanism would Brazil propose to limit it?"],
      journalistLines,
    );
    expect(verified).toEqual(["What specific mechanism would Brazil propose to limit it?"]);
    expect(removedCount).toBe(0);
  });

  it("returns empty with no removals for an empty candidate list", () => {
    const { verified, removedCount } = verifyAgainstSource([], delegateLines);
    expect(verified).toEqual([]);
    expect(removedCount).toBe(0);
  });

  it("treats an empty-string candidate as unverifiable", () => {
    const { verified, removedCount } = verifyAgainstSource([""], delegateLines);
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("rejects a quote stitched across two separate answer lines", () => {
    // Joining lines with a space would make "we support" (end of line 1) run
    // into "nuclear weapons" (start of line 2), fabricating a quote nobody
    // actually said in one breath.
    const twoAnswers = ["We do not know who we support.", "Nuclear weapons are a threat."];
    const { verified, removedCount } = verifyAgainstSource(["we support nuclear weapons"], twoAnswers);
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });
});

describe("verifyDodgedQuestions", () => {
  it("accepts a question that ends with '?' and the delegate answered afterward", () => {
    const transcript = [
      { speaker: "journalist" as const, text: "What specific mechanism would Brazil propose?" },
      { speaker: "user" as const, text: "We'd rather not say." },
    ];
    const { verified, removedCount } = verifyDodgedQuestions(
      ["What specific mechanism would Brazil propose?"],
      transcript,
    );
    expect(verified).toEqual(["What specific mechanism would Brazil propose?"]);
    expect(removedCount).toBe(0);
  });

  it("rejects a question cut off by Stop (no trailing '?')", () => {
    const transcript = [
      { speaker: "journalist" as const, text: "Delegate of Brazil, how do you propose enforcing" },
    ];
    const { verified, removedCount } = verifyDodgedQuestions(
      ["Delegate of Brazil, how do you propose enforcing"],
      transcript,
    );
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("rejects a question cut off by interruption (ends with '?' but nothing follows it)", () => {
    const transcript = [
      { speaker: "journalist" as const, text: "What specific mechanism would Brazil propose?" },
      // session ended right here — no delegate reply after the question
    ];
    const { verified, removedCount } = verifyDodgedQuestions(
      ["What specific mechanism would Brazil propose?"],
      transcript,
    );
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("rejects a question that ends with '?' but is only followed by more journalist speech", () => {
    const transcript = [
      { speaker: "journalist" as const, text: "What specific mechanism would Brazil propose?" },
      { speaker: "journalist" as const, text: "Or would you rather not say?" },
      // still no delegate turn in between — the first question was never
      // actually left open for the delegate to answer or dodge
    ];
    const { verified, removedCount } = verifyDodgedQuestions(
      ["What specific mechanism would Brazil propose?"],
      transcript,
    );
    expect(verified).toEqual([]);
    expect(removedCount).toBe(1);
  });

  it("accepts an earlier eligible question while rejecting a later cut-off one", () => {
    const transcript = [
      { speaker: "journalist" as const, text: "What specific mechanism would Brazil propose?" },
      { speaker: "user" as const, text: "We'd rather not say." },
      { speaker: "journalist" as const, text: "Will you commit to a timeline" }, // cut off, no "?"
    ];
    const { verified, removedCount } = verifyDodgedQuestions(
      ["What specific mechanism would Brazil propose?", "Will you commit to a timeline"],
      transcript,
    );
    expect(verified).toEqual(["What specific mechanism would Brazil propose?"]);
    expect(removedCount).toBe(1);
  });
});

describe("wordCount", () => {
  it("counts words ignoring punctuation", () => {
    expect(wordCount("We, support reform!")).toBe(3);
  });

  it("is zero for empty or whitespace-only text", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("   ")).toBe(0);
  });
});
