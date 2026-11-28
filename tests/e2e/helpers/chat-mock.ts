import type { Page } from "../fixtures";

/**
 * E2E mock for the chat route that streams a reply piece by piece (spec 003, plan ADR-7, C8).
 *
 * `installStreamingChat` wraps `window.fetch` before the page loads. A `POST /api/chat` gets a
 * `ReadableStream` that the test feeds with `push`, so the test decides when each piece arrives and
 * when the reply ends. Every other request goes to the original `fetch`. The wrapped `fetch` never
 * touches the network, so the guard in `fixtures.ts` never sees `/api/chat`.
 *
 * Rules that keep the mock honest:
 * - It does not look at the request's signal when it decides what to deliver. `push` enqueues without
 *   condition until the stream's `cancel` callback has run (which is what `useChat` causes with
 *   `reader.cancel()`), and returns `false` afterwards. A signal that fires is only recorded, for
 *   `wasAborted()`. A test therefore proves "no text after Stop" against a mock that is still willing to
 *   send text, not against a mock that stopped by itself.
 * - The parts a test pushes follow the order of the real `streamChat` output: `start`, `text-start`,
 *   `text-delta` ..., `text-end`, `finish-step`, `finish`, then `[DONE]` (no `start-step`).
 */

/** A request that the page sent through the wrapped `fetch`. */
export interface RecordedChatRequest {
  /** The parsed JSON body, or the raw text when the body was not JSON. */
  readonly body: unknown;
}

export interface StreamingChatControl {
  /** Resolves once the page has sent the n-th request (from 1) through the wrapped fetch. */
  waitForRequest(n?: number): Promise<RecordedChatRequest>;
  /**
   * Enqueues one UI message stream part as an SSE event on the latest request's stream. `false` only
   * after the reader has cancelled that stream (or it has ended).
   */
  push(part: object): Promise<boolean>;
  /**
   * Ends the latest response with a `finish` part and `[DONE]`, then closes the stream. A caller that
   * wants the real order pushes `text-end` and `finish-step` before this.
   */
  finish(): Promise<void>;
  /** True once the latest request's signal fired (the page called `stop()`). Recorded only. */
  wasAborted(): Promise<boolean>;
}

interface PageRequest {
  readonly body: unknown;
  controller: ReadableStreamDefaultController<Uint8Array> | null;
  cancelled: boolean;
  aborted: boolean;
}

interface PageMock {
  readonly requests: PageRequest[];
}

declare global {
  interface Window {
    __streamingChatMock?: PageMock;
  }
}

/**
 * Runs in the page before any of its scripts (`addInitScript`). Playwright serializes the function, so
 * it must not refer to anything outside its own body.
 */
function installFetchWrapper(): void {
  const mock: PageMock = { requests: [] };
  window.__streamingChatMock = mock;
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    if (url.pathname !== "/api/chat" || method !== "POST") {
      return originalFetch(input, init);
    }

    const rawBody = typeof init?.body === "string" ? init.body : null;
    let body: unknown = rawBody;
    if (rawBody !== null) {
      try {
        body = JSON.parse(rawBody);
      } catch {
        body = rawBody;
      }
    }

    const entry: PageRequest = {
      body,
      controller: null,
      cancelled: false,
      aborted: init?.signal?.aborted === true,
    };
    init?.signal?.addEventListener(
      "abort",
      () => {
        entry.aborted = true;
      },
      { once: true },
    );
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        entry.controller = controller;
      },
      cancel() {
        entry.cancelled = true;
      },
    });
    mock.requests.push(entry);

    return Promise.resolve(
      new Response(stream, {
        status: 200,
        headers: {
          "content-type": "text/event-stream",
          "x-vercel-ai-ui-message-stream": "v1",
        },
      }),
    );
  };
}

/** Runs in the page. Enqueues SSE text on the latest request's stream; `false` when it cannot. */
function writeSse(args: { payloads: string[]; close: boolean }): boolean {
  const entry = window.__streamingChatMock?.requests.at(-1);
  if (entry === undefined || entry.controller === null || entry.cancelled) return false;
  try {
    const encoder = new TextEncoder();
    for (const payload of args.payloads) entry.controller.enqueue(encoder.encode(payload));
    if (args.close) entry.controller.close();
    return true;
  } catch {
    // The controller is closed: the reader cancelled, or the reply already ended.
    return false;
  }
}

function sseEvent(part: object): string {
  return `data: ${JSON.stringify(part)}\n\n`;
}

/** Wraps `window.fetch` before the page loads. Call it before `page.goto`. */
export async function installStreamingChat(page: Page): Promise<StreamingChatControl> {
  await page.addInitScript(installFetchWrapper);

  return {
    async waitForRequest(n = 1) {
      await page.waitForFunction(
        (count) => (window.__streamingChatMock?.requests.length ?? 0) >= count,
        n,
      );
      const body = await page.evaluate(
        (index) => window.__streamingChatMock?.requests[index]?.body ?? null,
        n - 1,
      );
      return { body };
    },

    push(part) {
      return page.evaluate(writeSse, { payloads: [sseEvent(part)], close: false });
    },

    async finish() {
      await page.evaluate(writeSse, {
        payloads: [sseEvent({ type: "finish" }), "data: [DONE]\n\n"],
        close: true,
      });
    },

    wasAborted() {
      return page.evaluate(() => window.__streamingChatMock?.requests.at(-1)?.aborted ?? false);
    },
  };
}
