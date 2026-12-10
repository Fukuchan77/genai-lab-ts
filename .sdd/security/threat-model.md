Base: 7a834175ca7c4cbdbf24c242d7bd222c6e29a1ec

# Threat Model — genai-lab-ts

Built 2026-12-10 from scratch (no earlier threat model existed).

## 1. System Overview

A beginner hands-on lab: one Next.js App Router app (Next.js 16.5.0, AI SDK 7.1.1) plus manual CLI scripts.

| Component | Path | Role |
| --- | --- | --- |
| Chat page (client) | `src/app/chat.tsx` | `useChat`; renders model text as React text nodes |
| Chat API | `src/app/api/chat/route.ts` → `src/lib/ai/chat.ts` | `POST /api/chat`, streams the model answer |
| Boundary checks | `src/lib/ai/same-origin.ts`, `limits.ts`, `chat-request.ts` | same-origin/JSON check, global rate limit, 64 KiB body cap, strict Zod schema + count/length limits |
| Model selection | `src/lib/ai/model.ts`, `model-allowlist.ts`, `ollama.ts` | reads `AI_PROVIDER`, `AI_MODEL`, one API key; fixed base URLs |
| Startup check | `src/instrumentation.ts`, `src/lib/ai/model-startup.ts` | exits on invalid model env |
| Structured output / agent / eval | `src/lib/ai/extract-task.ts`, `agent.ts`, `task-store.ts`, `eval-*.ts` | library code used only by CLI scripts |
| CLI scripts | `scripts/hello.ts`, `extract-task.ts`, `task-agent.ts`, `agent-session.ts`, `eval.ts` | manual, local; read `.env.local` |
| CI / hooks | `.github/workflows/*.yml`, `lefthook.yml`, `pnpm-workspace.yaml` | gates, SHA-pinned actions, `contents: read` |

## 2. Deployment Intent

Intent: PRODUCTION

Fail-safe default: criteria 1 (API keys are `STANDARD`+ assets), 2 (an HTTP endpoint exists), 3 (`next start`
runtime entry in `package.json:12`) and 4 (components under `src/`) fail. The documented run mode is
`mise run dev`, bound to `127.0.0.1` (`mise.toml:62`); no deployment descriptor exists.

## 3. Trust Boundaries

| # | Boundary | Ingress |
| --- | --- | --- |
| B1 | HTTP request to `POST /api/chat` (headers + body) | `src/app/api/chat/route.ts:8` |
| B2 | Request headers judged for same-origin | `src/lib/ai/same-origin.ts:25-38` |
| B3 | Request body bytes | `src/lib/ai/limits.ts:188-230` |
| B4 | Client-supplied chat history (user **and** assistant messages) | `src/lib/ai/chat-request.ts:170-212` |
| B5 | Process environment / `.env.local` (model, API key) | `src/lib/ai/model.ts:224-226`, `mise.toml:97-116` |
| B6 | LLM output → browser (stream) | `src/lib/ai/chat.ts:86-108`, `src/app/chat.tsx:47-52` |
| B7 | LLM output → terminal | `scripts/hello.ts:53`, `scripts/extract-task.ts:64-66`, `scripts/agent-session.ts:21-33,134` |
| B8 | LLM tool calls → task store (approval-gated writes) | `src/lib/ai/agent.ts:192-219` |
| B9 | Terminal y/n input → approval decision | `scripts/agent-session.ts:26-28,97-101` |
| B10 | Third-party packages and actions (supply chain) | `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.github/workflows/ci.yml` |

## 4. Threat Actors & Vectors

| Actor | Reaches | Vector |
| --- | --- | --- |
| Malicious web page visited by the learner | B1, B2, B4 | CSRF / DNS rebinding against the loopback dev server; drive the model with the learner's key |
| Network client (only if `next start` is run on a reachable interface) | B1–B4 | unauthenticated calls that spend the API key; exhaust the global rate limit |
| Prompt-injecting content / misbehaving model | B6, B7, B8 | injected markup or terminal escapes in output; unapproved tool writes |
| Malicious local user | B5, B9 | out of scope: already holds the key |
| Compromised dependency or action | B10 | install scripts, malicious release; mitigated by 24h release age, blocked builds, SHA pins |

## 5. High-Risk Assets

| Asset | Tag |
| --- | --- |
| Cloud provider API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`) and the spend they authorise | CRITICAL |
| Availability of the learner's chat (global rate-limit bucket) | LOW_CRITICALITY |
| Integrity of the in-memory task list (agent writes) | LOW_CRITICALITY |
| Chat history (browser memory only, never stored server-side) | LOW_CRITICALITY |
| CI integrity (`protect-main` required check) | STANDARD |
