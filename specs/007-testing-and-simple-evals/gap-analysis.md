# Gap Analysis: 007-testing-and-simple-evals

調査日 2026-12-05、HEAD `b1edd55`（main）。要件は [spec.md](spec.md)（承認済み）。

## Analysis Summary

- 段 7 の中心は「新しい純粋なロジック（採点関数・評価セット・評価の流れ）」と「既存のテスト基盤の小さな拡張（子プロセスの遮断、
  `startCommand` の片付け、カバレッジ、E2E の時間上限）」の 2 つに分かれる。前者は段 4 の `extractTask` の上に新しいファイルとして
  建て、後者は既存のファイルを延ばすのが自然（Hybrid）。
- 既存の部品で満たせるもの: モデルの注入（`extractTask(model, …)`）、モデル選択と案内（`chooseModel`・`connectionHelp`）、
  `ExtractFailedError` の `reason` / `violations`（閉じた語彙で漏えいしない）、ユニット・E2E のネットワークの遮断、0 件の失敗。
- 新しく作るもの: `src/lib/ai/` の採点・評価セット・評価の流れ、`scripts/` の評価スクリプトと mise タスク `eval`、子プロセス用の
  ネットワークの遮断（preload）、カバレッジの設定、E2E の時間上限、解説。
- 主な課題: (1) カバレッジは新しい依存（`@vitest/coverage-v8` か `-istanbul`）が要る（原則 10。plan で宣言）。(2) 子プロセスの遮断は
  Node の `--import` preload を `NODE_OPTIONS` か argv で渡す必要があり、ループバックの扱い（Ollama のポートだけは塞ぐ）が設計点。
  (3) Playwright の時間上限は `--global-timeout` / `globalTimeout` で表せるが、`e2e` と `e2e:all` が同じ設定を共有する。
- 推奨: Hybrid。評価は新しいファイル群、テスト基盤は既存ファイルの延長。カバレッジの道具と 2 つの値は research で実測して決める。

## Requirement-to-Asset Map

| Req | 必要な能力 | 既存の資産（根拠） | 分類 |
|-----|------------|--------------------|------|
| R1 採点関数 | `Task` と評価ケースからルールごとの合否 | `Task` 型と `TASK_FIELDS`・`TASK_PRIORITIES`（`src/lib/ai/extract-task.ts`）。採点そのものは無い | 🆕 |
| R2 評価セット | 固定ケース + 読み込み時の Zod 検証 | `CALENDAR_DATE = z.iso.date()`（`extract-task.ts`、非公開）、strict スキーマの書き方（`chat-request.ts`、`TASK_SCHEMA`） | 🆕（検証の部品は流用可） |
| R3 評価の流れ | モデル注入、ケースごとに `extractTask`、失敗の分類 | `extractTask(model, { text, referenceDate, maxRetries })`、`ExtractFailedError`（`reason`・`violations`、`cause` なし）、`CallFailedError`（`basics.ts`） | 🔧（呼ぶだけ。新しい関数） |
| R4 評価スクリプト | モデル選択・表示・終了コード・案内 | `scripts/extract-task.ts` の形（`chooseModel` → 呼び出し → `explain` → `process.exitCode`）、`scripts/model-choice.ts`、mise タスク `extract` の起動形（`node --env-file-if-exists=.env.local --conditions=react-server`） | 🔧（同じ形で新規） |
| R5.1–5.3 子プロセスの遮断 | 子の Node で `fetch` / socket を塞ぐ | ユニットの遮断 `tests/unit/setup/network-guard.ts` は Vitest の `afterEach` に依存し、子には効かない。子を起こすのは `model-choice.test.ts:318`（`hello`）だけ。`runCommand` / `startCommand`（`tests/unit/helpers/sandbox.ts`）は `env` を受け取れる | 🆕（preload）+ 🔧（起動側） |
| R5.4–5.5 片付け | 止めるべきプロセスが終わっていても失敗しない、グループを 1 手順で止める | `startCommand.stop()` は SIGTERM → 待つ → `signalGroup(0)` でポーリング → SIGKILL（`sandbox.ts`）。`model-startup.test.ts:433-435` の `finally` が `isAlive(pid)` → `process.kill(pid, "SIGKILL")` の check-then-kill（段 6 の LOW (b)） | 🔧 |
| R6 分岐カバレッジ | 計測・しきい値・verify で失敗 | カバレッジの提供元は未導入（`package.json`）。Vitest 5.1.2 の `coverage.thresholds`（`node_modules/vitest/dist/node.d.ts`: "Sets exit code to 1 when thresholds not reached"）。`@vitest/coverage-v8@5.1.2` と `@vitest/coverage-istanbul@5.1.2` は公開済み（`pnpm view`、peer は `vitest: 5.1.2`、2026-11-30 更新） | 🆕（依存の宣言が要る） |
| R7 E2E の時間上限 | `mise run e2e` が上限超えで失敗 | `playwright test --global-timeout <ms>`（`pnpm exec playwright test --help`）。`playwright.config.ts` は `e2e` と `e2e:all` で共有。`gate-self-check.test.ts` が `taskArgv("e2e")` を入れ子で動かす | 🔧 |
| R8 verify の独立 | オフライン・0 件の失敗 | `mise run verify`、`require-executed-tests.ts`、`verify-offline-contract.test.ts` | ✅（維持。段 7 のテストを足すだけ） |
| R9 合格判定テスト | モックモデル、子プロセスか偽の依存 | `MockLanguageModelV4`（`ai/test`）、`tests/unit/extract-task.test.ts` のモックの書き方、`agent-session.test.ts` の偽の依存の型 | 🔧（書き方は既存） |
| R10 解説 | 4 見出し、リンク | `tests/unit/docs-structure.test.ts`（見出しの順・存在するパス）、`check:model-ids` が `docs/` を読む | 🔧（新規文書。検査は既存） |
| R11 統治文書 | 憲章の改正、AGENTS.md・steering・README | 憲章の TODO は 3 か所（`.sdd/memory/constitution.md:41-42, 270, 272, 307-309`）。tech.md Constraints の末尾に未決の 2 件 | 🔧 |

## Integration Challenges

1. **評価のロジックの置き場と `server-only`**: `extract-task.ts` は `server-only` を import し、スクリプトは `--conditions=react-server`
   で読む。評価の流れは `extractTask` を呼ぶので同じ条件で動く。採点関数と評価セットは AI を呼ばないので `server-only` は要らないが、
   置き場の一貫性（`src/lib/ai/` に 1 概念 1 ファイル）と、Node が直接読む規則（消せる構文・`.ts` 拡張子・`import type`。
   `node-run-imports.test.ts` がスクリプトからたどれるファイルを検査）を守る必要がある。
2. **日付の検証の共有**: `CALENDAR_DATE` は `extract-task.ts` の非公開定数。評価セットの基準日・期待日の検証で同じ規則を使うには、
   公開する（段 4 のファイルを変える。spec の Out of scope は「`extractTask` と `TASK_SCHEMA` の変更」なので、定数の export は
   範囲内と読めるが plan で明示が要る）か、評価セット側で `z.iso.date()` を書き直す。
3. **評価セットの形式**: TypeScript のモジュール（型が効き、Node が直接読める）か JSON（`check:model-ids` は JSON も読む。Biome の
   対象）。2.5 の「読み込むときに一度だけ Zod で検証」と 2.6 の「モデルを呼ぶ前に失敗」をどちらでも満たせる。
4. **子プロセスの遮断の届け方**: 子に効かせるには Node の preload（`--import <file>`）を `NODE_OPTIONS` か argv に入れる。
   - 子は `taskArgv("hello")` の argv（`mise.toml` の文字列）で起動されるので、argv を変えずに `NODE_OPTIONS` で渡すのが侵襲が小さい。
   - preload は Vitest の外で動くので、`afterEach` ではなく「投げる + 0 以外の終了コード / 標準エラーの印」でテストに失敗を伝える。
     握りつぶされた例外でも分かるよう、違反を `process.on("exit")` で印として出す形が要る（ユニットの遮断の「記録して後で失敗」と同じ考え）。
   - 5.1 は「ループバック以外と Ollama のポート」を塞ぐ。ループバック全体を塞がないのは、`next dev` の子（`model-startup.test.ts`）が
     自分のポートを開き、探り役が `127.0.0.1` に `GET /` するため。Ollama の既定ポートの値は `ollama.ts` の唯一の定義
     （`11434` は他のファイルに書けない走査がある。`chat-contract.test.ts`）なので、preload が値をどこから得るかが設計点。
   - preload は `.mjs`（`loopback-probe.mjs` と同じ）なら型の除去なしで読める。
5. **片付けの変更の波及**: `startCommand.stop()` は `model-startup.test.ts` の 9 か所と `sandbox.test.ts` が使う。段 6 の wave 4 で
   並列負荷による揺れ（14/160）を直した経緯があり、遅延の変異と並列の再現率で確かめ直す必要がある（段 6 の act.md の Pattern）。
6. **カバレッジと既存の入れ子の実行**: `gate-self-check.test.ts` と `network-guard.test.ts` は入れ子の Vitest を `taskArgv("test")`
   と専用の設定で動かす。`mise run test` に `--coverage` を足すと入れ子にも及ぶかを確かめる必要がある（設定ファイルに
   `coverage.enabled` を書くか、タスクの argv に付けるかで変わる）。カバレッジの計測で verify の時間が増える（NFR で記録）。
   カバレッジの出力先（`coverage/`）を `.gitignore` に入れ、CI の「追跡ファイルが変わったら失敗」に触れないようにする。
7. **E2E の時間上限の置き場**: `playwright.config.ts` の `globalTimeout` は `e2e:all` にも掛かる。`mise.toml` の `e2e` タスクに
   `--global-timeout` を付ければ `e2e` だけに掛かるが、`gate-self-check.test.ts` の `editArgv(taskArgv("e2e"), …)` と
   `sandbox.test.ts:172` が argv の形を前提にしているので、そのテストとの整合が要る。7.1 の「超えたことを表示」は Playwright の
   既定の文（"Timed out waiting … for the entire test run" 相当）で足りるかを実測する。
8. **0 件の失敗との関係**: 時間切れで実行が止まった場合に `require-executed-tests.ts`（E2E のレポーター）がどう振る舞うかを確かめる。
9. **憲章の改正**: TODO は 3 か所（Sync Impact Report の行、Additional Constraints の 270・272 行、未決事項の 307〜309 行）。
   改正は原則 11 の手順（版番号・Sync Impact Report・改訂履歴）に従う。

## Approach Options

| Option | 内容 | Cost | Risk |
|--------|------|------|------|
| A. Extend existing | 採点・評価を `extract-task.ts` に足し、評価は `scripts/extract-task.ts` の分岐にする | Low | 段 4 のファイルと契約テスト（`extract-task-contract.test.ts` の import の制限など）を壊す。spec の「`extractTask` を変えない」と衝突しやすい |
| B. Build new | 評価を新しいファイル群に置き、テスト基盤も新しい補助（例: `tests/unit/helpers/child-network-guard.mjs`、新しい停止の補助）にする | Medium〜High | `startCommand` と別の停止の仕組みが並び、二重の定義になる |
| **C. Hybrid（推奨）** | 評価（採点・評価セット・評価の流れ・スクリプト）は新しいファイル。子プロセスの遮断は新しい preload を 1 つ足し、起動側（`sandbox.ts` か呼ぶテスト）を延ばす。片付けは `startCommand.stop()` を直し、`model-startup.test.ts` の `finally` をそれに寄せる。カバレッジと時間上限は既存の設定（`vitest.config.ts`・`mise.toml`）に足す | Medium | 既存テストの変更（`model-startup.test.ts`、`model-choice.test.ts`、`gate-self-check.test.ts`）が要る。tasks で境界とレビューの契機を明示する |

C の内訳の候補（plan で決める）:

- `src/lib/ai/eval-score.ts`（採点関数）、`src/lib/ai/eval-cases.ts`（評価セットとスキーマ）、`src/lib/ai/eval-run.ts`（評価の流れ）。
  1 ファイルにまとめる案もある（概念は「簡易評価」1 つ）。
- `scripts/eval.ts`（評価スクリプト）と mise タスク `eval`。
- 子プロセスの preload: `tests/unit/helpers/child-network-guard.mjs`（または `tests/unit/setup/`）。

## Research Needed (plan phase)

1. **カバレッジの道具**: `@vitest/coverage-v8` と `-istanbul` の比較（Node 26 / 27 alpha での動作、TypeScript 7 の型の除去との相性、
   決定論性。6.4）。`node_modules/vitest` の同梱の型と、実際の install と実行で確かめる。どちらも exact pin 5.1.2 で 24 時間条件は満たす。
2. **カバレッジの対象とベースライン**: `include` を `src/lib/**` にしたときの実測値（日付・コミット・値）。`server-only` の alias、
   `src/lib/ai/ollama.ts` などの扱い、子プロセスで動く `scripts/` が入らないこと。しきい値の余裕の決め方（同一コミットで値が
   変わらないこと）。
3. **入れ子の Vitest とカバレッジ**: `gate-self-check.test.ts` の入れ子の実行が `coverage` を継承するか、継承したら失敗するか。
4. **verify の時間の増分**: カバレッジありとなしの `mise run test` の時間（NFR）。
5. **E2E の時間上限**: ローカルと CI の `mise run e2e` の実測（CI は直近の `verify` の実行ログから）。`--global-timeout` を超えた
   ときの出力と終了コード、E2E の 0 件のレポーターとの関係。`webServer` の起動時間が上限に含まれるか。
6. **子プロセスの preload**: Node 26 の `--import` を `NODE_OPTIONS` で渡せること、`fetch`（undici）と `net.Socket.prototype.connect`
   の両方を塞げること、`--conditions=react-server` と `--env-file-if-exists` との共存、Ollama のポートの値の受け渡し
   （走査の規則 `11434` の唯一の置き場と衝突しない形）。
7. **`ai/test` の `MockLanguageModelV4`**: 評価の流れのテストで、ケースごとに違う応答を返す書き方（`doGenerate` の関数形）を
   `node_modules/ai/docs/` で確かめる。
8. **Playwright の `globalTimeout` / `--global-timeout`**: `node_modules/@playwright/test` の同梱の型と実行で確かめる。

## Risks from earlier stages (to carry into plan)

- 段 6 の Prevention: plan の走査・禁止の規則はいまの木に当てた結果を書く。移行期のコードには `removed by <id>`。失敗の形の表に
  OS のプロセス・ファイル・時計を入れる。子プロセス・タイマーを持つテストの PROVE に遅延の変異。記録の数の横にコマンド。
- 段 6 の wave 4 の MEDIUM（探り役の準備の合図）は spec の Out of scope。ただし片付けの変更（R5）が同じテストに触れるので、
  境界で巻き込まないことを tasks に書く。
- 段 4・6 で 2 回、ゲートの外（`specs/`）にモデル ID が入った。評価セット・解説・spec でモデル ID を書かない（2.7、10.7）ことを、
  波ごとの grep で確かめる。
