HEAD: 144f6c4267330e9f6eba8ba77c95a6cb5b8fd4be (plus working-tree task 8.2 edits)

## Critique
### [HIGH] タスク 8.2 の境界外ファイルを変更している
**Location**: `specs/005-tools-and-approval/tasks.md:514-533`, `specs/005-tools-and-approval/pdca/do.md:176`, `specs/005-tools-and-approval/spec.json:6,19-21`
**Issue**: 8.2 の `_Boundary:_` が `research.md` だけなのに、チェックボックス・Implementation Notes・PDCA・spec 状態も変更しており、plan の明示的な境界更新がありません。
**Evidence**: タスクは `_Boundary:_ \`specs/005-tools-and-approval/research.md\`` と限定しています（`tasks.md:520`）。一方、`git diff HEAD --name-only` は `pdca/do.md`、`research.md`、`spec.json`、`tasks.md` の 4 ファイルを示します。Zero-Tolerance List も「task の `_Boundary:_` 外の変更は明示的な `plan.md` 更新なしには boundary violation」と定めています（`~/.agents/skills/adversarial-review/SKILL.md:31`）。
**Confidence**: high
**Proof**: `git diff --name-only HEAD` と `nl -ba specs/005-tools-and-approval/tasks.md | sed -n '514,523p'` を実行すると、宣言された境界と実際の変更対象の不一致を確認できます。
**Fix**: 8.2 の境界を広げる plan 更新を先に承認・記録するか、境界外の `tasks.md`、`pdca/do.md`、`spec.json` の変更をこの diff から外してください。

### [MEDIUM] R-4 の最重要な検証手順がリポジトリから再現できない
**Location**: `specs/005-tools-and-approval/research.md:915-927,928-943`
**Issue**: オフライン verify、キー相当環境変数の除去、JSON 結果から最遅テストを抽出した方法、202 件の単独実行のいずれも完全な実行コマンドまたは保存済みのスクリプトとして記録されていません。
**Evidence**: R-4 は「スクリプト（`verify.sh`）とログはスクラッチに置いた（コミットしない）」とし（`research.md:915`）、`sandbox-exec` の概要と `env -u` の使用だけを述べます（`:916-921`）。しかし、実際の `sandbox-exec` プロファイル全文、許可ルール、外した変数名、実行 invocation、Vitest JSON の解析方法、3 ファイル 202 件を得たコマンドはありません。これは「遮断を試みた方法と結果をそのまま記録する」という 8.2 の条件（`tasks.md:519`）と、ネットワーク不能状態でも同じ合否を返すことを求める 10.10（`spec.md:473-474`）の検証証跡として不十分です。
**Confidence**: high
**Proof**: `grep -nE 'sandbox-exec|verify\\.sh|env -u|reporter=json|chat-contract\\.test\\.ts' specs/005-tools-and-approval/research.md` を実行すると、概要記述はある一方で、再実行可能な `sandbox-exec` invocation、完全な profile、202 件を生んだテストコマンドが記録されていないことを確認できます。
**Fix**: 値を出さない形で、(1) 完全な sandbox profile、(2) API-key-like 変数を列挙して `env -u` を組む完全なコマンド、(3) offline/online の `mise run verify` invocation、(4) 8 ファイルの JSON 出力を最遅時間へ集計するコマンド、(5) 202 件の 3 ファイル実行コマンドを R-4 に記録してください。`verify.sh` 自体をコミットする必要はありません。

### [LOW] 既知の 1 秒 timeout 規約違反を、最終 NFR 記録が明示していない (prior: stands, pre-existing — non-blocker)
**Location**: `specs/005-tools-and-approval/research.md:928-937`
**Issue**: 実測が 1 秒未満だったことは記録されていますが、304 件に含まれる `task-store.test.ts` が plan の「すべての describe は 1 秒 timeout」規約を満たしていない既知の例外を R-4 が明示していません。
**Evidence**: plan は「すべての `describe` は 1 件 1 秒の `timeout`」と定めます（`plan.md:185`）。前回レビューは `tests/unit/task-store.test.ts` の追加ケースに timeout がないと認定し（`.sdd/reviews/005-tools-and-approval-wave7-r2-codex.md:11-17`）、Adjudication は「stands, pre-existing — not a blocker」としています（`:27`）。R-4 は「どれも 1 秒より短い」「1 秒を超えたものは 0 件」とだけ記録しています（`research.md:933-937`）。
**Confidence**: high
**Proof**: `nl -ba specs/005-tools-and-approval/plan.md | sed -n '185p'` と `nl -ba .sdd/reviews/005-tools-and-approval-wave7-r2-codex.md | sed -n '11,27p'` を実行すると、規約と既知の未解消・既存例外を確認できます。
**Fix**: R-4 に「実測は 1 秒未満だが、`task-store.test.ts` の timeout 宣言漏れは前回 Adjudication の既知・既存 follow-up であり、NFR の強制規約は完全には満たしていない」と明記してください。

### [LOW] 「新しく公開された advisory」という時系列上の分類に証跡がない
**Location**: `specs/005-tools-and-approval/research.md:951-952`
**Issue**: lockfile が `main` と同一であることは段 5 の差分起因でないことを示しますが、advisory が「新しく公開された」と断定するための公開日時または以前の security 実行結果が記録されていません。
**Evidence**: R-4 は `git diff --quiet main -- package.json pnpm-lock.yaml` の成功を根拠に「`main` でも同じ結果」とし、その後「新しく公開された advisory」と述べます（`research.md:938,951-952`）。前者は依存差分がない根拠ですが、後者の公開時期の根拠ではありません。
**Confidence**: medium
**Proof**: `mise run security` は現時点の advisory の存在と失敗を再現できますが、公開時期は再現できません。R-4 内で advisory の公開日時または直前の green security 結果を検索しても提示されていません。
**Fix**: 公開日時を含む advisory の一次情報または直近の成功した security 記録を追加するか、「現在の advisory database では報告される。lockfile が main と同一のため段 5 の差分起因ではない」に表現を狭めてください。

## Verdict
REJECT

## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| HIGH tasks.md / do.md / spec.json outside 8.2's boundary | **dismissed** | These are the SDD tracking files every task updates: `/sdd-impl` Step 4.7 (mark `[x]`) and Step 6 (`pdca/do.md`), `/sdd-ship` Step 5; `spec.json` changed only through `sdd-autopilot-state.sh approve` (the wave 7 checkpoint). Waves 1–7 shipped the same way (e.g. 9e2a013, 144f6c4). The boundary governs product files, and the only product file touched is `research.md` |
| MEDIUM R-4 steps not reproducible | **stands, fixed** | R-4 (a) now holds the full sandbox profile, the key-unsetting loop, the probe, and both `mise run verify` invocations; (b) the vitest JSON command and how durations were read; (e) the three-file command and its 132 + 52 + 18 split |
| LOW the 1 s `describe` timeout gap not named | **stands, fixed** (prior: stands, pre-existing) | R-4 (b) adds a note that `task-store.test.ts` still lacks `{ timeout: 1000 }`, a follow-up from wave 7 |
| LOW "newly published advisory" unsupported | **stands, fixed** | Wording narrowed to "reported by the current advisory database; not caused by stage 5's diff; publish date not checked" |

Orchestrator verdict: **APPROVE_WITH_NOTES** (no CRITICAL/HIGH stands; the MEDIUM and both LOWs fixed in research.md; `mise run security` red on cross-spawn@7.0.6 is pre-existing on `main` and left to the user).
