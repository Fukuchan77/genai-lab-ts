# Structure

コードの置き方のパターン。ファイルツリーを列挙せず、パターンと例を残す。

> 状態（2026-12-04 確認）: 段 1（spec 001）で足場を取り込み、段 2（spec 002、PR #10 でマージ済み）で
> `src/lib/ai/basics.ts` と `scripts/hello.ts` を足し、段 3（spec 003、PR #11 でマージ済み）で
> チャット画面とルートを足し、段 4（spec 004、PR #13 でマージ済み）で構造化出力の抽出関数とスクリプト、禁止 API の
> 走査テストを足し、段 5（spec 005、ツールと承認、PR #17 でマージ済み）でガード付きの
> エージェントとタスクのストア、承認の往復を持つ手動のスクリプト、エージェントの走査テストを足した。下表を実物と照合した。
> `src/app/` は `layout.tsx`、`page.tsx`（Server Component）、
> `chat.tsx`（`src/` で唯一の `"use client"`）、`globals.css`、`api/chat/route.ts`。`src/lib/ai/` は
> `model-allowlist.ts`、`basics.ts`、`ollama.ts`、`chat.ts`、`chat-request.ts`、`extract-task.ts`、`agent.ts`、
> `task-store.ts` で、ほかのファイル（`model.ts`、`limits.ts` など）は後続の段で作る予定の置き場である。`scripts/` の
> 実モデルを呼ぶスクリプトは `hello.ts`、`extract-task.ts`、`task-agent.ts`（承認の往復を持つ `agent-session.ts` はモデルを呼ばない）。

## Organization Pattern

**段（stage）単位の積み上げ。** 1 つの段は、互いに参照し合う 4 点で完成する（憲章 原則 2）。

```
specs/005-tools-and-approval/          # 要件・設計・タスク（spec 番号 = 段番号）
docs/stages/5-tools-and-approval.md    # 解説: 読む → 動かす → 改造する → テストで合格を確かめる
src/lib/ai/agent.ts                    # 実装（段が持つ責務の単一の置き場）
tests/unit/agent-approval.test.ts      # 合格判定テスト（解説から参照される）
```

アプリ自体は単一の Next.js App Router アプリ。AI 関連のロジックは `src/lib/ai/` に、UI と
ルートハンドラは `src/app/` に分ける。

## Directory Map (high level)

| Path | Holds |
|------|-------|
| `src/app/` | App Router のページとルートハンドラ（`layout.tsx`、`page.tsx`、チャット画面の `chat.tsx`、`globals.css`、`api/chat/route.ts`） |
| `src/lib/ai/` | LLM 呼び出し・構造化出力・エージェント・プロバイダ・上限などのサーバー側ロジック（`basics.ts`、`chat.ts`、`chat-request.ts`、`ollama.ts`、`model-allowlist.ts`、段 4 の構造化出力 `extract-task.ts`、段 5 のガード付きエージェント `agent.ts` とメモリのタスクストア `task-store.ts`） |
| `tests/unit/` | Vitest。モックモデルでロジックを検証。段 4 のテストは 4 ファイル: `extract-task.test.ts`（抽出関数の振る舞い）、`extract-task-contract.test.ts`（import・型・`server-only`・`Output.object`・Ollama の設定の契約）、`extract-task-script.test.ts`（抽出スクリプトと `extract` タスクの静的な検査）、`forbidden-apis.test.ts`（禁止 API の走査）。段 5 のテストは 8 ファイル: `task-store.test.ts`（ストア単体）、`agent-approval.test.ts`（承認と再開）、`agent-stop.test.ts`（停止と上限）、`agent-contract.test.ts`（オプションの型・import・`server-only`・時計を読まないこと・エージェントの生成が 1 件であることの契約）、`agent-scans.test.ts`（エージェントの生成と文字列のコード評価の走査）、`agent-session.test.ts`（承認の往復を偽の依存で確かめる）、`agent-script.test.ts`（エージェントスクリプトと `agent` タスクの静的な検査）、`node-run-imports.test.ts`（Node が直接実行するコードの相対 import の `.ts`。段 5 の振り返りで足した）。段 6 の前に `review-size.test.ts`（`.sdd/reviews/*.md` の行数の上限。上限の導入前の全記録 8 件は名指しで除く）を足した |
| `tests/unit/setup/` | Vitest の実行設定から読む部品: 未モック通信を失敗させるガード（`network-guard.ts`）、実行 0 件を失敗にするレポーター（`require-executed-tests.ts`）、`server-only` の代わりに読まれる空のモジュール（`server-only-stub.ts`） |
| `tests/unit/helpers/` | テスト間で共有する補助（`sandbox.ts`: 一時 git リポジトリ、ツールの絶対パス解決、隔離した環境変数、子プロセスの実行。`repo-scan.ts`: 走査の補助で、ファイルの一覧・除外・行番号つきの検出・失敗の文を持ち、`forbidden-apis.test.ts`・`agent-scans.test.ts`・`agent-contract.test.ts` が使う。`agent-mock.ts`: エージェントのテスト用のモックモデルと、呼び出しを記録するストア） |
| `tests/e2e/` | Playwright。`/api/chat` を SSE モックして UI フローを検証。`test` / `expect` は外部通信を遮断する `fixtures.ts` から import し、`helpers/` に `/api/chat` のモック（`chat-mock.ts`）、`reporters/` に実行 0 件を失敗にするレポーターを置く |
| `tests/fixtures/` | テストが入力として使うファイル。`gate/` はゲートの自己検査（`gate-self-check.test.ts`、`network-guard.test.ts`）が入れ子の Vitest / Playwright で実行する fixture と専用設定で、通常の `mise run test` / `mise run e2e` の対象には含めない。`forbidden-apis/` は禁止 API の走査（`forbidden-apis.test.ts`）が検出を確かめる入力（`uses-forbidden-api.txt`。`.txt` なので Biome と `tsc` の対象外。走査テスト自身と並んで、禁止 API の名前を書いてよい置き場）。`agent-scans/` はエージェントの走査（`agent-scans.test.ts`）が検出を確かめる入力（`uses-forbidden-agent-code.txt`。同じく `.txt` で、エージェントの生成と文字列のコード評価のパターンを書いてよい置き場） |
| `scripts/` | 実行用の小さなスクリプトとリポジトリ検査（例: `check-model-ids.mjs`）。`hello.ts`・`extract-task.ts`・`task-agent.ts` は実モデル（Ollama）を呼ぶ手動の実行例で、それぞれ `mise run hello`・`mise run extract`・`mise run agent` からだけ動かし、`verify`・フック・CI は実行しない。`agent-session.ts` は `task-agent.ts` の承認の往復で、モデルも端末も持たずに依存を引数で受け取る（単体テストが偽の依存で動かす） |
| `docs/stages/` | 段ごとの解説（段 4 は `4-structured-output.md`） |
| `docs/node27/` | Node 27 alpha の検証記録（1 検証 1 ファイル） |
| `specs/` | `000-development-plan/`（全体計画）と各段の spec |
| `.github/workflows/` | `ci.yml`（verify / verify-node27）、`security-daily.yml` |

ルート直下の設定ファイル（`mise.toml`、`package.json`、`pnpm-workspace.yaml`、`lefthook.yml`、
`biome.json`、`tsconfig.json`、各テストランナー設定）は版とゲートの正本。

## Single Points of Definition

規約を 1 か所に集約し、検査で守らせるもの。新しいコードはここを経由する。

| 概念 | 唯一の置き場 | 守らせる検査 |
|------|--------------|--------------|
| モデル ID | `src/lib/ai/model-allowlist.ts` | `check:model-ids`（テスト fixture は除く） |
| Ollama の接続先とモデルの生成 | `src/lib/ai/ollama.ts`（`OLLAMA_BASE_URL`、`OLLAMA_MODEL_ID`、`createOllamaModel`） | `tests/unit/chat-contract.test.ts` の走査（`createOpenAICompatible(` と `11434` は `src/`・`scripts/`・`tests/` のほかのファイルに現れない。テスト fixture は除く） |
| 構造化出力の API | `generateText` + `Output.object`（`src/lib/ai/extract-task.ts`）。`generateObject` / `streamObject` は使わない | `tests/unit/forbidden-apis.test.ts` の走査（`src/`・`scripts/`・`tests/` の全ファイルから 2 つの名前を拒否する。`tests/fixtures/` は除く） |
| エージェント生成 | `src/lib/ai/agent.ts` の `createGuardedAgent`（`new ToolLoopAgent` は `agent.ts` の 1 か所だけ） | `tests/unit/agent-scans.test.ts` の走査（`new ToolLoopAgent` を `src/`・`scripts/`・`tests/` の全ファイルから、コメントを含めて、`agent.ts` 以外では拒否する。同じ走査が `eval(` と `new Function` も拒否する。走査テスト自身と `tests/fixtures/` は除く）と、`tests/unit/agent-contract.test.ts` の「`agent.ts` にちょうど 1 件」の検査 |
| プロバイダ選択 | `src/lib/ai/model.ts` | 環境変数の Zod 検証テスト |
| 入力上限・レート | `src/lib/ai/limits.ts`（段 8） | 400 / 413 / 429 のテスト |

## Naming Conventions

- **spec**: `specs/<NNN>-<slug>/`。NNN は段番号（001〜008）、計画外の作業は 009 以降を順に使う。
- **解説**: `docs/stages/<n>-<slug>.md`。`n` は先頭ゼロなしの段番号、`slug` は spec と揃える。
- **Node 27 記録**: `docs/node27/YYYY-MM-DD-<topic>.md`。見出しは「結論 / 検証した版 / 通したゲート /
  未解決事項 / 再現手順」。
- **ソース・テスト**: kebab-case のファイル名（`extract-task.ts`、`agent-approval.test.ts`）。
  テストは `<subject>.test.ts`。
- **シンボル**: 関数・変数は camelCase（`createGuardedAgent`）、型は PascalCase。
- **E2E タグ**: pre-push で走らせる 1〜2 本に `@smoke` を付ける。
- **言語**: spec・解説・steering の散文は日本語。コード・識別子・コメント・パス・コミットは英語。
  ルートの `AGENTS.md` は英語。

## Import / Dependency Rules

- `src/app/` は `src/lib/ai/` を呼んでよい。逆方向（`lib` → `app`）は持たない。
- `src/lib/ai/` のうち API キー参照や AI 呼び出しを含むモジュールは `server-only` を import し、
  クライアントコンポーネントから import しない。
- `"use client"` のコンポーネントは対話が必要な末端に置き、サーバー専用モジュールに依存しない
  （段 5 の時点でも `src/app/chat.tsx` だけが持つ）。
- LLM を呼ぶ関数はモデルを引数で受け取る。モジュール内でプロバイダを直接生成しない。段 5 の時点で Ollama の
  モデルは `ollama.ts` の `createOllamaModel()` だけが作り、ルート（`api/chat/route.ts`）と `scripts/hello.ts`・
  `scripts/extract-task.ts`・`scripts/task-agent.ts` はそれを呼ぶ（`extract-task.ts` の `extractTask` と `agent.ts` の
  `createGuardedAgent` はモデルを引数で受け取る）。段 6 で `model.ts` を作るときも、Ollama の接続先とモデルの生成は `ollama.ts` に残し、`model.ts` は
  それを呼ぶ（`model.ts` が接続先を持たない）。
- テストは実 LLM・実ネットワークに依存しない。

## Where Things Go

- 新しい段 → `specs/<NNN>-<slug>/` + `docs/stages/<n>-<slug>.md` + `src/` の実装 + `tests/` の合格テスト
- 新しい AI ロジック → `src/lib/ai/<concept>.ts`（責務ごとに 1 ファイル）
- 新しいルート / ページ → `src/app/`（ルートハンドラは境界で Zod 検証する）
- リポジトリ全体の規約検査（禁止 API・モデル ID の走査など）→ `scripts/` か `tests/unit/` の走査テスト
- テスト → `tests/unit/`（Vitest）または `tests/e2e/`（Playwright）。ソースの隣には置かない
- テストの共有補助 → `tests/unit/helpers/`。全テストに効く実行設定（ガード、レポーター）→ `tests/unit/setup/`。
  テストの入力にするだけのファイル → `tests/fixtures/`（`*.test.ts` / `*.spec.ts` の名前を付けない）
- 段の範囲外になった内容 → 実装せず、卒業先の該当モジュールへのリンクを解説に書く
