# Security Review (Triage, Stages 3-5) — genai-lab-ts @ 7a834175ca7c4cbdbf24c242d7bd222c6e29a1ec

- Date: 2026-12-10
- Scope: whole app, trust boundaries B1-B9 of `.sdd/security/threat-model.md` (Intent: PRODUCTION)
- Method: static analysis only, 11 candidates handed over as location + claim. No server started, no request sent.
- Rules: `~/.claude/skills/security-audit/triage-rules.md` (R01-R12, Critic, Calibrate)
- Prior security reviews: none (`.sdd/reviews/security-review-*.md` did not exist), so no `(prior: ...)` tags apply.

## Summary

| Band | Count |
| --- | --- |
| CRITICAL | 0 |
| HIGH | 0 |
| MEDIUM | 1 |
| LOW | 1 |
| Dismissed: FALSE_POSITIVE | 9 (2 of them moved to Hardening notes under R07 -> R02) |
| Dismissed: NON_VIABLE / SAMPLE_OR_TEST | 0 |
| NEEDS_RESEARCH | 0 |

Framework facts that the verdicts depend on (read from installed code, Next.js 16.5.0):

- `request.url` in a route handler is built from `initURL`
  (`node_modules/next/dist/server/web/spec-extension/adapters/next-request.js:85-98`), and `initURL` is
  `${protocol}://${opts.hostname || 'localhost'}:${opts.port}${req.url}` unless `experimental.trustHostHeader` is set
  (`node_modules/next/dist/server/lib/router-utils/resolve-routes.js:119`). The bind hostname is used, not the
  client's `Host` header. `next.config.ts` does not set `trustHostHeader`.
- `blockCrossSiteDEV` only guards `/_next` and `/__nextjs` paths (`block-cross-site-dev.js`, `isInternalEndpoint`);
  it does not protect `/api/chat`.
- `next start` and `next dev` default to `0.0.0.0` (`node_modules/next/dist/bin/next`, the `-H, --hostname`
  option text, and `start-server.js:266` `server.listen(port, hostname)` with `hostname` undefined).
  `mise run dev` passes `--hostname 127.0.0.1` (`mise.toml:62`); `package.json:12` `"start": "next start"` passes none.
- The auto-implemented `OPTIONS` handler returns only `Allow`, no `Access-Control-Allow-*`
  (`node_modules/next/dist/server/route-modules/app-route/helpers/auto-implement-methods.js:49-73`), so a cross-site
  JSON preflight fails.

---

## Scored findings

### [MEDIUM] `/api/chat` has no caller authentication; under `next start` any network client can spend the configured provider quota

- **Location**: `src/app/api/chat/route.ts:8`
- **CWE**: CWE-306 (Missing Authentication for Critical Function)
- **Ingress**: `src/app/api/chat/route.ts:8` (`POST(request)`), headers judged at `src/lib/ai/same-origin.ts:25-38`
- **Review**: `VALID`
  - R01 PASS: the route itself is the exposed caller; `handleChatRequest` (`src/lib/ai/chat.ts:119-150`) has no identity check.
  - R02 PASS: not a local-only test helper; this is the production chat route and spends a CRITICAL asset.
  - R03 PASS: trigger is a plain HTTP POST with `Content-Type: application/json` and no `Origin` / `Sec-Fetch-Site`;
    `checkSameOriginJson` explicitly accepts it (`same-origin.ts:22-23`, `:35-38`).
  - R04 N/A. R05 PASS. R06 N/A.
  - R07 N/A (the claim is unauthorised use, not size).
  - R08 N/A.
  - R09 PASS: the same-origin check and the 64 KiB / 20,000-char / 20-per-minute limits are real but none of them
    authenticates; the bypass input is the header-less request quoted above.
  - R10 PASS: the route is the entry that lacks the control.
  - R11 PASS: `route.ts:8`, `package.json:12` exist as cited; `next start` default bind `0.0.0.0` confirmed in installed Next.js.
  - R12 PASS: any host that can reach the port controls the request.
- **Viability**: `CONDITIONAL_VIABLE`. Needs two non-default choices: a cloud provider with its API key
  (`AI_PROVIDER` != `ollama`; the default is local Ollama with no key) and a server bound to a reachable interface
  (`pnpm start` / `next start`, or the documented `next dev --hostname 0.0.0.0` of ADR 8-8). The documented default
  `mise run dev` binds `127.0.0.1` and is not affected. Note that under `next start` without `-H`, `request.url` is
  `http://localhost:3000/...`, so a remote *browser* is refused by the Origin check, but curl-style clients are not.
- **Score**: Impact 3 (unauthorised spend of the CRITICAL-tagged key's quota; the key itself is never disclosed, and the
  global limiter caps it at 20 calls per minute, each up to 20,000 input chars plus an uncapped output, see Hardening
  note H1) + Likelihood 3 (no exploit needed, trivial to script) = 6; Multiplier 0.8 (internal network / LAN: the
  barrier is reachability of the port) x 0.7 (`CONDITIONAL_VIABLE`) = 0.56; `(3 + 3) x 0.56 = 3.36` -> **MEDIUM**.
  No cap applied. If the optional 1-point likelihood deduction for non-default configuration is also applied, the
  score is `(3 + 2) x 0.56 = 2.8` (LOW); I did not apply it because the 0.7 multiplier already prices the same condition.
- **Confidence**: high (code path), medium (severity, depends on how a learner deploys).
- **Fix**: make the production entry match ADR 8-8: `"start": "next start --hostname 127.0.0.1"` (or a `mise run start`
  task with the same flag), and/or refuse to serve `/api/chat` with a cloud provider unless a shared secret header
  configured in the environment is present. Pair with H1 (`maxOutputTokens`) so each allowed call has a bounded cost.

### [LOW] One global rate-limit bucket lets any single client lock every other caller out of `/api/chat`

- **Location**: `src/lib/ai/chat.ts:130` (key defined at `src/lib/ai/limits.ts:34`)
- **CWE**: CWE-770 (Allocation of Resources Without Limits or Throttling) — more precisely a shared-quota denial of service
- **Ingress**: `src/app/api/chat/route.ts:8`
- **Review**: `VALID`
  - R01 PASS. R02 PASS (availability effect on the real route, not a missing header).
  - R03 PASS: 20 requests inside 60 s (`limits.ts:28-31`) from one client make every later request 429 until the
    window resets. The bucket is consumed before the body is read (`chat.ts:129-141`), so even 20 empty or invalid
    JSON bodies (no model call, no cost to the attacker) exhaust it. Repeatable every minute.
  - R04 N/A. R05 PASS. R06 N/A.
  - R07 PASS: the attacker controls the request count on an exposed path; the limiter is the only throttle.
  - R08 N/A. R09 PASS: cross-site browser requests are refused before the limiter (`chat.ts:124-127`), so this needs a
    direct client, which is what CONDITIONAL_VIABLE below captures.
  - R10 PASS. R11 PASS. R12 PASS (request count is attacker-chosen).
- **Viability**: `CONDITIONAL_VIABLE`. With the documented `mise run dev` (loopback only) the only clients are local
  processes (out of scope per the threat model) and same-origin pages; it bites only with a reachable bind (same
  precondition as the MEDIUM finding). The single bucket is a recorded design choice (ADR 8-3) for a one-learner lab;
  docs show intent, not safety.
- **Score**: Impact 2 (availability of one learner's chat, asset tagged LOW_CRITICALITY) + Likelihood 3 = 5;
  Multiplier 0.8 (internal network) x 0.7 (CONDITIONAL) = 0.56; `(2 + 3) x 0.56 = 2.8` -> **LOW**. Cap: single-user
  availability, Impact capped at 2.
- **Confidence**: high (behaviour), low (that it matters for the lab's intended single-user use).
- **Fix**: keep as documented for the loopback lab; if the app is ever served to several users, key the limiter by an
  authenticated identity (or by the socket address when no proxy is in front), and consider charging the bucket only
  after the body passed `parseChatRequest`, with a separate cheap limiter for rejected requests.

---

## NEEDS_RESEARCH

None.

---

## Hardening notes (R02, LOW at most, not findings)

- **H1 — `streamText` without `maxOutputTokens`** (`src/lib/ai/chat.ts:75-84`, candidate 3). The comment at
  `chat.ts:66` says this is intentional. The caller cannot set a size; it can only ask the model for a long answer,
  and each call is bounded by the provider's per-model ceiling and the 20/min limiter, so R07 fails. The ceiling is
  large, though: the installed Anthropic provider sends `max_tokens: maxOutputTokens ?? maxOutputTokensForModel`
  (`node_modules/@ai-sdk/anthropic/dist/index.js:5207-5210`), with model maxima such as `128e3`
  (`index.js:196`). This multiplies the cost of the MEDIUM finding. Suggested: a `CHAT_MAX_OUTPUT_TOKENS` constant in
  `limits.ts` passed to `streamText` (the CLI scripts already set `maxOutputTokens: 256`, `scripts/hello.ts:48`).
- **H2 — `id` / `messageId` unbounded in the schema** (`src/lib/ai/chat-request.ts:37,44,54,58`, candidate 7). Their
  size is bounded by the 64 KiB body cap read before parsing (`chat.ts:141`, `limits.ts:188-230`), and `id` is
  documented as unused; message IDs do not reach the model. A `.max()` would only tidy the contract.
- **H3 — `X-Forwarded-Proto` steers the protocol of `request.url`** (`resolve-routes.js:117`). A non-browser client
  can make `new URL(request.url).origin` read `https://...`; this does not let a browser page pass the Origin check
  (browsers cannot forge `Origin`), so it has no effect beyond what the header-less path already allows.
- **Observation (functional, not security)**: because `request.url` follows the bind hostname, under `mise run dev`
  a browser that opens `http://localhost:3000` (instead of `http://127.0.0.1:3000`) sends
  `Origin: http://localhost:3000` and is refused with 403 at `same-origin.ts:31`. Confidence medium; worth one line in
  the stage guide if learners report it.

---

## Dismissed

| # | Location | CWE | Claim (short) | Status | Failed rule / reason |
| --- | --- | --- | --- | --- | --- |
| 1 | `src/lib/ai/same-origin.ts:31` | CWE-346 | `request.url` follows the client's `Host`, so DNS rebinding passes the Origin check | FALSE_POSITIVE | R11, R09: `request.url` is built from the bind hostname and port (`resolve-routes.js:119`, `next-request.js:85-98`), not `Host`; `trustHostHeader` is off. A rebinding page sends `Origin: http://<attacker-host>:3000`, which differs from `http://127.0.0.1:3000` and gets 403. `blockCrossSiteDEV` does not cover `/api/chat`, but the app's own check does. |
| 3 | `src/lib/ai/chat.ts:75` | CWE-770 | No `maxOutputTokens`, the request decides output length | FALSE_POSITIVE | R07 -> R02: the caller influences, not sets, the size; provider per-model ceiling and the global limiter bound it. See H1 (it amplifies finding MEDIUM). |
| 5 | `src/lib/ai/same-origin.ts:35` | CWE-352 | Header-less clients accepted on Content-Type alone | FALSE_POSITIVE | R05, R09: CSRF needs a victim browser, and every current browser sends `Origin` on a cross-origin POST (plus `Sec-Fetch-Site`); a cross-site page cannot set `application/json` without a preflight, and the auto `OPTIONS` returns no `Access-Control-Allow-*`. A header-less client is a direct caller, i.e. the MEDIUM finding's class, not CSRF. |
| 6 | `src/lib/ai/chat-request.ts:43` | CWE-345 | Client-supplied assistant turns forge model history | FALSE_POSITIVE | R05 / R12: the history is the caller's own client-side state by design (`useChat`, nothing stored server-side); no trust decision rests on it (no tools, no approvals, fixed system text at `chat.ts:28-30,77`, `providerMetadata` refused at `chat-request.ts:21-31`). Forging one's own conversation crosses no boundary. |
| 7 | `src/lib/ai/chat-request.ts:54` | CWE-20 | `id` / `messageId` have no length limit | FALSE_POSITIVE | R07 -> R02: bounded upstream by the 64 KiB body cap. See H2. |
| 8 | `src/lib/ai/limits.ts:197` | CWE-400 | Reader accepts more than `maxBytes` when Content-Length is absent or wrong | FALSE_POSITIVE | R11, R09: the header check only *rejects early*; the loop at `limits.ts:213-222` counts actual streamed bytes and cancels with `payload-too-large` as soon as `totalBytes > maxBytes`, before decoding that chunk. No input yields `ok: true` with more than `maxBytes` bytes. |
| 9 | `scripts/hello.ts:53` | CWE-150 | Model reply printed without stripping control characters | FALSE_POSITIVE | R12, R03: the prompt and system text are constants (`hello.ts:13-14`), the model is the operator's own choice (B5, trusted), output capped at 256 tokens; no attacker ingress. Would need a malicious provider. |
| 10 | `scripts/extract-task.ts:64` | CWE-150 | Extracted title printed without stripping control characters | FALSE_POSITIVE | R12, R03: input sentence is a constant (`extract-task.ts:15`), model is operator-chosen; no attacker ingress. Same reasoning as #9. |
| 11 | `src/lib/ai/agent.ts:466` | CWE-345 | `resume` trusts caller-supplied `previous.history` | FALSE_POSITIVE | R01, R12: the only caller (`scripts/agent-session.ts:145,156`) passes back the object `start`/`resume` returned, in process; there is no network or file ingress for `history` (agent is CLI-only). Model output cannot add `role: "tool"` approval responses: those are built only at `agent.ts:477-488` from the y/n decisions. Tampering requires a malicious caller in the same process. |

## Verdict

APPROVE_WITH_NOTES — one MEDIUM (unauthenticated chat route when bound beyond loopback) and one LOW (shared bucket),
both conditional on a non-default deployment; no finding affects the documented `mise run dev` mode.

## Hallucination Signal

forced: false
