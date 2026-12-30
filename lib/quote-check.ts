/**
 * Plain-code verification that a model's claimed quotes/dodged-questions
 * really appear in the transcript — never trusts the model's own claim.
 */

/** Lowercases, strips punctuation, and collapses whitespace. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ") // punctuation becomes a separator, not deleted —
    .replace(/\s+/g, " ") // otherwise "atrocity-cases" would wrongly collapse to one token
    .trim();
}

export function tokenize(text: string): string[] {
  const normalized = normalize(text);
  return normalized ? normalized.split(" ") : [];
}

export function wordCount(text: string): number {
  return tokenize(text).length;
}

/** True if `needle`'s tokens appear as a contiguous run inside `haystack`'s tokens. */
function containsSubsequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let matched = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false;
        break;
      }
    }
    if (matched) return true;
  }
  return false;
}

export interface VerifyResult {
  verified: string[];
  removedCount: number;
}

/**
 * Keeps only the candidates that appear word-for-word (case/punctuation/
 * whitespace-insensitive) within a SINGLE line of `sourceLines`. Each line is
 * checked separately, never joined together — joining would let a quote be
 * stitched across two unrelated lines (e.g. the end of one answer plus the
 * start of a different one) that was never actually said as one phrase.
 */
export function verifyAgainstSource(candidates: string[], sourceLines: string[]): VerifyResult {
  const lineTokenLists = sourceLines.map(tokenize);
  const verified = candidates.filter((c) => {
    const needle = tokenize(c);
    return lineTokenLists.some((lineTokens) => containsSubsequence(lineTokens, needle));
  });
  return { verified, removedCount: candidates.length - verified.length };
}

export interface TranscriptLine {
  speaker: "user" | "journalist";
  text: string;
}

/**
 * Keeps only candidates that are a real, left-open dodged question: the
 * journalist's line must actually end with "?" (a question cut off by Stop
 * or an interruption never does), AND the delegate must have spoken at some
 * point after that line — otherwise the question was never actually left
 * for the delegate to answer or dodge (e.g. the session ended, or the
 * journalist asked something else next, right after it).
 */
export function verifyDodgedQuestions(candidates: string[], transcript: TranscriptLine[]): VerifyResult {
  const eligibleJournalistLines = transcript
    .map((line, index) => ({ ...line, index }))
    .filter((line) => line.speaker === "journalist" && line.text.trim().endsWith("?"))
    .filter((line) => transcript.slice(line.index + 1).some((later) => later.speaker === "user"));

  const eligibleTokenLists = eligibleJournalistLines.map((line) => tokenize(line.text));
  const verified = candidates.filter((c) => {
    const needle = tokenize(c);
    return eligibleTokenLists.some((lineTokens) => containsSubsequence(lineTokens, needle));
  });
  return { verified, removedCount: candidates.length - verified.length };
}
