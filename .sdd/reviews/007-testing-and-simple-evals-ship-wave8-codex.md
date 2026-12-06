HEAD: 578ba833ea03d0836ff36451b3d4aca734b643b0

## Critique
### [MEDIUM] `beforeAll` の 120 秒上限が 1 秒要件を実質的に無効化している
**Location**: tests/unit/gate-values.test.ts:35  
**Issue**: `gate-values` のセットアップは `describe` の 1 秒上限を明示的に 120 秒へ上書きしており、argv 取得が遅延・停止しても要件 8.3 の範囲で失敗しません。  
**Evidence**: コードは `beforeAll(() => { ... }, 120_000);` としており、spec 8.3 は「段 7 のモックだけのユニットテスト SHALL それぞれ 1 秒以内」、plan C9 は `gate-values` を含む各 `describe` に `{ timeout: 1000 }` を求め、長い上限の例外には `gate-values` を含めていません。  
**Confidence**: high  
**Proof**: `beforeAll` 内で `await new Promise((resolve) => setTimeout(resolve, 1_100))` を一時的に追加して `pnpm exec vitest run tests/unit/gate-values.test.ts` を実行すると、1 秒を超えても hook は 120 秒まで許容されます。  
**Fix**: `beforeAll` の明示的な `120_000` を削除して 1 秒制約を適用し、必要なら `mise tasks ls --json` の取得を 1 回にまとめて 1 秒以内に収めてください。  

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| MEDIUM: `beforeAll` carries an explicit 120 s limit | stands, fixed | tasks.md says the argv is read once in `beforeAll` with each test under the 1 s limit, and the other mock-only files use the default hook limit. The explicit `120_000` was removed (the default hook limit of Vitest applies). `mise run gate` after the fix: 43 files / 1640 tests, Branches 94.11% (256/272), E2E @smoke 2 passed. |

Verdict after adjudication: APPROVE_WITH_NOTES (no finding stands).
