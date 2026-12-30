import { describe, expect, it } from "vitest";
import { verifyAgainstSource, wordCount } from "../quote-check";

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

describe("wordCount", () => {
  it("counts words ignoring punctuation", () => {
    expect(wordCount("We, support reform!")).toBe(3);
  });

  it("is zero for empty or whitespace-only text", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("   ")).toBe(0);
  });
});
