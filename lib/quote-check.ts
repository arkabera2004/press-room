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

/** Keeps only the candidates that appear word-for-word (case/punctuation/whitespace-insensitive) in `sourceLines`. */
export function verifyAgainstSource(candidates: string[], sourceLines: string[]): VerifyResult {
  const haystack = tokenize(sourceLines.join(" "));
  const verified = candidates.filter((c) => containsSubsequence(haystack, tokenize(c)));
  return { verified, removedCount: candidates.length - verified.length };
}
