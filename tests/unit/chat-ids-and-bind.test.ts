import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseChatRequest } from "@/lib/ai/chat-request";
import { CHAT_MAX_ID_CHARS } from "@/lib/ai/limits";

/**
 * Security review 2026-12-10: the `id` / `messageId` length cap (hardening H2) and the loopback bind of every
 * server entry (finding MEDIUM, ADR 8-8 and 8-10). Static and offline: nothing starts a server.
 */

const REPO_ROOT = resolve(import.meta.dirname, "..", "..");

function body(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    id: "c1",
    trigger: "submit-message",
    messages: [{ id: "u1", role: "user", parts: [{ type: "text", text: "hi" }] }],
    ...overrides,
  });
}

describe("id length cap (ADR 8-11)", () => {
  it("accepts ids of exactly CHAT_MAX_ID_CHARS and refuses one more with invalid-shape", () => {
    const edge = "x".repeat(CHAT_MAX_ID_CHARS);
    const over = `${edge}x`;
    expect(parseChatRequest(body({ id: edge })).ok).toBe(true);
    expect(parseChatRequest(body({ id: over }))).toEqual({ ok: false, error: "invalid-shape" });
    expect(parseChatRequest(body({ trigger: "regenerate-message", messageId: over }))).toEqual({
      ok: false,
      error: "invalid-shape",
    });
    expect(
      parseChatRequest(
        body({
          messages: [{ id: over, role: "user", parts: [{ type: "text", text: "hi" }] }],
        }),
      ),
    ).toEqual({ ok: false, error: "invalid-shape" });
  });
});

describe("every server entry binds the loopback address (ADR 8-10)", () => {
  const scripts: Record<string, unknown> = JSON.parse(
    readFileSync(join(REPO_ROOT, "package.json"), "utf8"),
  ).scripts;

  it("`pnpm start` passes --hostname 127.0.0.1, because `next start` listens on 0.0.0.0 by default", () => {
    expect(scripts.start).toMatch(/\bnext start\b.*--hostname 127\.0\.0\.1\b/);
  });

  it("`pnpm dev` does too", () => {
    expect(scripts.dev).toMatch(/\bnext dev\b.*--hostname 127\.0\.0\.1\b/);
  });

  it("`mise run dev` does too", () => {
    const mise = readFileSync(join(REPO_ROOT, "mise.toml"), "utf8");
    expect(mise).toMatch(/run = "pnpm exec next dev --hostname 127\.0\.0\.1"/);
  });
});
