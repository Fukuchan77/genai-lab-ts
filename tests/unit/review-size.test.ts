import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Size of the review records in `.sdd/reviews/` (stage 5 reflection, Learnings → Rules). A review
 * file keeps the reviewer's final message and the adjudication, not the whole `codex exec`
 * transcript (save it with `codex exec -o`). The longest such file so far is under 350 lines;
 * a transcript runs to thousands.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");
const REVIEWS_DIR = join(REPO_ROOT, ".sdd", "reviews");

/** Upper bound on the lines of one review file. */
const MAX_REVIEW_LINES = 400;

/**
 * Full transcripts saved before the limit existed. Constitution 11 forbids overwriting a past
 * round, so they stay as they are; no file may be added to this list.
 */
const LEGACY_TRANSCRIPTS: readonly string[] = [
  "001-dev-environment-and-gates-plan-codex.md",
  "003-streaming-ui-4.1-fix-codex.md",
  "003-streaming-ui-6.2-fix-codex.md",
  "003-streaming-ui-wave1-codex.md",
  "003-streaming-ui-wave2-codex.md",
  "003-streaming-ui-wave3-codex.md",
  "005-tools-and-approval-wave2-codex.md",
  "005-tools-and-approval-wave3-codex.md",
];

function reviewFiles(): string[] {
  return readdirSync(REVIEWS_DIR)
    .filter((name) => name.endsWith(".md"))
    .sort();
}

/** Number of lines, counted like `wc -l` plus a last line without a newline. */
function lineCount(path: string): number {
  const text = readFileSync(path, "utf8");
  if (text === "") return 0;
  const lines = text.split("\n");
  return text.endsWith("\n") ? lines.length - 1 : lines.length;
}

describe("review records in .sdd/reviews", { timeout: 1000 }, () => {
  it("has review files to check", () => {
    expect(reviewFiles().length).toBeGreaterThan(0);
  });

  it(`keeps every review file within ${MAX_REVIEW_LINES} lines`, () => {
    const oversized = reviewFiles()
      .filter((name) => !LEGACY_TRANSCRIPTS.includes(name))
      .map((name) => ({ name, lines: lineCount(join(REVIEWS_DIR, name)) }))
      .filter(({ lines }) => lines > MAX_REVIEW_LINES);
    expect(oversized).toEqual([]);
  });

  it("lists only legacy transcripts that still exist and exceed the limit", () => {
    const files = reviewFiles();
    const stale = LEGACY_TRANSCRIPTS.filter(
      (name) => !files.includes(name) || lineCount(join(REVIEWS_DIR, name)) <= MAX_REVIEW_LINES,
    );
    expect(stale).toEqual([]);
  });
});
