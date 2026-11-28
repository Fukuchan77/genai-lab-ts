import { expect, type Page, test } from "./fixtures";
import {
  installStreamingChat,
  routeChat,
  type StreamingChatControl,
  sseReply,
} from "./helpers/chat-mock";

// The E2E tests of the chat screen that are not @smoke (spec 003, 8.5). Two mocks, one per kind of
// check (plan C8):
//   `routeChat`            answers each request at once, for what the page sends and shows (3.1, 3.3,
//                          3.4, 3.5, 3.9);
//   `installStreamingChat` holds a reply open and feeds it piece by piece, for what the page does while
//                          it responds (3.6, 3.7, 4.1, 4.3).
// Every test asserts that its own mock received the request (ADR-11), looks elements up by role and
// name, and waits on the mock's state or the screen's state, never on a fixed time.

const TEXT_ID = "text-1";
const ERROR_TEXT = "The response could not be generated.";

function locators(page: Page) {
  const conversation = page.getByRole("list", { name: "Conversation", exact: true });
  return {
    messages: conversation.getByRole("listitem"),
    input: page.getByRole("textbox", { name: "Message", exact: true }),
    send: page.getByRole("button", { name: "Send", exact: true }),
    stop: page.getByRole("button", { name: "Stop", exact: true }),
    // Playwright gives `status` and `alert` no name from their content, so a lookup by `{ name }` would
    // match nothing and a `toHaveCount(0)` would pass for the wrong reason (plan review r2 M1).
    liveRegion: page.getByRole("status"),
    generating: page.getByRole("status").filter({ hasText: "Generating…" }),
    errorNotice: page.getByRole("alert").filter({ hasText: ERROR_TEXT }),
  };
}

/**
 * Opens the page and waits until React has hydrated the form: a click before that would submit the
 * form natively and reload the page.
 */
async function openChat(page: Page): Promise<void> {
  await page.goto("/");
  await waitForHydration(page);
}

/**
 * Polls with a cancelable `submit` event on the (empty) form. Once React has hydrated, `handleSubmit`
 * calls `preventDefault()` first and then returns on the blank input, so nothing is sent; before
 * hydration nothing handles the event, `defaultPrevented` stays false, and a synthetic event never
 * submits the form natively. This relies on the form's behavior, not on React internals.
 */
function waitForHydration(page: Page): Promise<unknown> {
  return page.waitForFunction(() => {
    const form = document.querySelector("form");
    if (form === null) return false;
    const probe = new Event("submit", { bubbles: true, cancelable: true });
    form.dispatchEvent(probe);
    return probe.defaultPrevented;
  });
}

/** Resolves after the browser has painted twice, so React has rendered what was already delivered. */
function afterRender(page: Page): Promise<void> {
  return page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

function escapeRegExp(text: string): RegExp["source"] {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** The whole text of one list item: its label ("You" or "Assistant"), then the message text. */
function message(label: "You" | "Assistant", text: string): RegExp {
  return new RegExp(`^${label}\\s*${escapeRegExp(text)}$`);
}

/** The roles of the messages in a request body, in order. */
function rolesOf(body: unknown): string[] {
  const messages = (body as { messages?: { role: string }[] } | null)?.messages ?? [];
  return messages.map((entry) => entry.role);
}

/** Starts a streamed reply: the parts up to the first piece of text. */
async function startReply(chat: StreamingChatControl, firstPiece: string): Promise<void> {
  await chat.push({ type: "start" });
  await chat.push({ type: "text-start", id: TEXT_ID });
  await chat.push({ type: "text-delta", id: TEXT_ID, delta: firstPiece });
}

/** Ends a streamed reply in the order of the real `streamChat` output. */
async function endReply(chat: StreamingChatControl): Promise<void> {
  await chat.push({ type: "text-end", id: TEXT_ID });
  await chat.push({ type: "finish-step" });
  await chat.finish();
}

test.describe("with a reply that arrives at once (routeChat)", () => {
  test("sending adds the text as a user message, empties the input, and posts the request (3.1)", async ({
    page,
  }) => {
    const requests = await routeChat(page, () => ({
      status: 200,
      body: sseReply(["Hi", " there"]),
    }));
    await openChat(page);
    const { messages, input, send } = locators(page);

    await input.fill("Hello");
    await send.click();

    await expect(messages).toHaveText([message("You", "Hello"), message("Assistant", "Hi there")]);
    await expect(input).toHaveValue("");
    expect(requests).toHaveLength(1);
    expect(requests[0]?.body).toMatchObject({
      trigger: "submit-message",
      messages: [{ role: "user", parts: [{ type: "text", text: "Hello" }] }],
    });
  });

  test("messages are in the order they were sent and received, told apart by label (3.3)", async ({
    page,
  }) => {
    const replies = ["First answer", "Second answer"];
    const requests = await routeChat(page, (_request, index) => ({
      status: 200,
      body: sseReply([replies[index] ?? ""]),
    }));
    await openChat(page);
    const { messages, input, send, generating } = locators(page);

    await input.fill("First question");
    await send.click();
    await expect(messages).toHaveText([
      message("You", "First question"),
      message("Assistant", "First answer"),
    ]);
    await expect(generating).toHaveCount(0);

    await input.fill("Second question");
    await send.click();

    await expect(messages).toHaveText([
      message("You", "First question"),
      message("Assistant", "First answer"),
      message("You", "Second question"),
      message("Assistant", "Second answer"),
    ]);
    expect(requests).toHaveLength(2);
  });

  test("the second request carries every earlier user and assistant message (3.4)", async ({
    page,
  }) => {
    const replies = ["First answer", "Second answer"];
    const requests = await routeChat(page, (_request, index) => ({
      status: 200,
      body: sseReply([replies[index] ?? ""]),
    }));
    await openChat(page);
    const { messages, input, send, generating } = locators(page);

    await input.fill("First question");
    await send.click();
    await expect(messages).toHaveText([
      message("You", "First question"),
      message("Assistant", "First answer"),
    ]);
    await expect(generating).toHaveCount(0);

    await input.fill("Second question");
    await send.click();
    await expect(messages).toHaveCount(4);
    await expect(generating).toHaveCount(0);

    expect(requests).toHaveLength(2);
    // An array in `toMatchObject` must match in length, so no message is missing and none is extra.
    expect(requests[1]?.body).toMatchObject({
      trigger: "submit-message",
      messages: [
        { role: "user", parts: [{ type: "text", text: "First question" }] },
        { role: "assistant", parts: [{ type: "text", text: "First answer" }] },
        { role: "user", parts: [{ type: "text", text: "Second question" }] },
      ],
    });
  });

  test("an empty or whitespace-only input sends no request and leaves the list alone (3.5)", async ({
    page,
  }) => {
    const requests = await routeChat(page, () => ({ status: 200, body: sseReply(["Fine"]) }));
    await openChat(page);
    const { messages, input, send, generating } = locators(page);

    // Empty, by the button and by Enter; then whitespace only, by the button and by Enter.
    await send.click();
    await input.press("Enter");
    await input.fill("   ");
    await send.click();
    await input.press("Enter");

    // A real message as the positive control. Had any of the sends above reached the mock, the first
    // request, or the list, would show it. Nothing else is waited on, so no fixed wait is needed.
    await input.fill("Real");
    await send.click();
    await expect(messages).toHaveText([message("You", "Real"), message("Assistant", "Fine")]);
    await expect(generating).toHaveCount(0);

    expect(requests).toHaveLength(1);
    expect(requests[0]?.body).toMatchObject({
      messages: [{ role: "user", parts: [{ type: "text", text: "Real" }] }],
    });
  });

  test("a reload starts with an empty conversation (3.9)", async ({ page }) => {
    const requests = await routeChat(page, () => ({ status: 200, body: sseReply(["Welcome"]) }));
    await openChat(page);
    const { messages, input, send } = locators(page);

    await input.fill("Remember me");
    await send.click();
    await expect(messages).toHaveText([
      message("You", "Remember me"),
      message("Assistant", "Welcome"),
    ]);

    await page.reload();
    await waitForHydration(page);
    await expect(messages).toHaveCount(0);

    // The history the page sends after the reload is the new one only.
    await input.fill("Again");
    await send.click();
    await expect(messages).toHaveText([message("You", "Again"), message("Assistant", "Welcome")]);
    expect(requests).toHaveLength(2);
    expect(rolesOf(requests[1]?.body)).toEqual(["user"]);
    expect(requests[1]?.body).toMatchObject({
      messages: [{ parts: [{ type: "text", text: "Again" }] }],
    });
  });
});

test.describe("with a reply that is held open (installStreamingChat)", () => {
  test("while responding, Send is disabled and Enter sends nothing (3.6)", async ({ page }) => {
    const chat = await installStreamingChat(page);
    await openChat(page);
    const { messages, input, send, generating } = locators(page);

    await input.fill("Hello");
    await send.click();
    await chat.waitForRequest(1);
    await startReply(chat, "Hi");
    await expect(messages).toHaveCount(2);
    await expect(generating).toHaveCount(1);

    // The input stays usable while the reply is open; only sending is refused.
    await expect(input).toBeEnabled();
    await expect(send).toBeDisabled();
    await input.fill("Second");
    await input.press("Enter");
    await afterRender(page);
    expect(await chat.requestCount()).toBe(1);
    await expect(messages).toHaveCount(2);

    // The browser itself drops Enter while the form's default button (Send) is disabled, so Enter alone
    // never reaches the submit handler. A programmatic submit does reach it, and the handler must
    // refuse it too: without this step a handler that ignores `status` would pass this test.
    await input.evaluate((element: HTMLInputElement) => element.form?.requestSubmit());
    await afterRender(page);
    expect(await chat.requestCount()).toBe(1);
    await expect(messages).toHaveCount(2);

    // Once the reply ends, the same Enter sends. The first request was the only one until now.
    await endReply(chat);
    await expect(send).toBeEnabled();
    await expect(generating).toHaveCount(0);
    await input.press("Enter");
    const second = await chat.waitForRequest(2);
    expect(rolesOf(second.body)).toEqual(["user", "assistant", "user"]);
    expect(await chat.requestCount()).toBe(2);
  });

  test("a live region is there before the reply and says Generating… only while it lasts (3.7)", async ({
    page,
  }) => {
    const chat = await installStreamingChat(page);
    await openChat(page);
    const { input, send, liveRegion, generating } = locators(page);

    // The element exists, and is polite, before any response: a live region that is added later may
    // not be announced.
    await expect(liveRegion).toHaveCount(1);
    await expect(liveRegion).toHaveAttribute("aria-live", "polite");
    await expect(generating).toHaveCount(0);

    await input.fill("Hello");
    await send.click();
    await chat.waitForRequest(1);
    await expect(generating).toHaveCount(1);

    await startReply(chat, "Hi");
    await expect(generating).toHaveCount(1);

    await endReply(chat);
    await expect(generating).toHaveCount(0);
    // The same element stays; only its text goes.
    await expect(liveRegion).toHaveCount(1);
  });

  test("Stop is operable only while a response is in progress (4.1)", async ({ page }) => {
    const chat = await installStreamingChat(page);
    await openChat(page);
    const { input, send, stop } = locators(page);

    await expect(stop).toBeDisabled();

    await input.fill("Hello");
    await send.click();
    await chat.waitForRequest(1);
    await expect(stop).toBeEnabled();

    await startReply(chat, "Hi");
    await expect(stop).toBeEnabled();

    await endReply(chat);
    await expect(stop).toBeDisabled();
  });

  test("after Stop there is no error text, and sending is accepted again (4.3)", async ({
    page,
  }) => {
    const chat = await installStreamingChat(page);
    await openChat(page);
    const { messages, input, send, stop, generating, errorNotice } = locators(page);

    await input.fill("Hello");
    await send.click();
    await chat.waitForRequest(1);
    await startReply(chat, "Hel");
    await expect(messages).toHaveCount(2);

    await stop.click();
    // Wait for the positive state first: a `toHaveCount(0)` on the error text alone would also pass
    // before the screen had reacted to Stop.
    await expect(stop).toBeDisabled();
    await expect(generating).toHaveCount(0);
    await expect(send).toBeEnabled();
    await expect.poll(() => chat.wasAborted()).toBe(true);
    await afterRender(page);
    await expect(errorNotice).toHaveCount(0);

    // Sending works again, with the stopped reply kept in the history.
    await input.fill("Second");
    await send.click();
    const second = await chat.waitForRequest(2);
    expect(rolesOf(second.body)).toEqual(["user", "assistant", "user"]);
    await expect(errorNotice).toHaveCount(0);
  });
});
