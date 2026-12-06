HEAD: 9a9a0d3f816289c703a6281194329e8311f53196

## Critique
### [LOW] （prior: F4）時計の巻き戻しで `Map` の期限順序が崩れ、先頭削除が期限切れキーを残す
**Location**: specs/008-safety-and-next-steps/plan.md:267
**Issue**: `resetAt` が挿入順に単調増加する前提は注入時計の巻き戻し時に成り立たず、先頭が未期限なら後方の期限切れエントリが残留する。
**Evidence**: 「`resetAt` 昇順で `Map` に挿入されるため…最初の未期限エントリで打ち切る」とある一方、同じ箇所は「時計の微小な巻き戻し」も扱う。たとえば `A` を `now=100`（`resetAt=160`）で登録後、`now=99` で `B`（`resetAt=159`）を登録すると、`now=159` の掃除は先頭 `A` で停止し、期限切れの `B` を削除しない。
**Confidence**: high
**Proof**: 注入時計で上記の順序を再現する `pnpm exec vitest run tests/unit/limits.test.ts` のテストを追加し、期限順が保たれないことを確認する。現在計画された「大きく進んだ後」の検査だけでは、両エントリが期限切れになりこの欠陥を検出できない。
**Fix**: `check()` ごとに `effectiveNow = Math.max(lastNow, now())` のような単調な論理時計を使って `resetAt` の挿入順を保証するか、順序を保証できる期限キュー／min-heap に切り替える。巻き戻し中の新規キー登録を含む専用テストと、その変異確認を Mutation Evidence 表に追加する。

## Verdict
REQUEST_CHANGES

## Adjudication

| Finding | Severity | Decision | Evidence & Action |
| --- | --- | --- | --- |
| R2-1 (`prior: F4`): Clock rollback breaks Map insertion-order invariant for head-eviction | LOW | stands (below threshold `medium`) | Reproduced at `plan.md:267`: if `now` moves backwards between insertions (`100` then `99`), `resetAt` order (`160`, `159`) is briefly non-monotonic until `160` passes. Zero CRITICAL/HIGH/MEDIUM remain (all Round 1 HIGH/MEDIUM findings F1, F2, F3 and F5 cleared). Reported to user at `checkpoint: design` with recommended 1-line fix (`effectiveNow = Math.max(lastNow, rawNow)`) for tasks/implementation. |

**Adjudicated Verdict**: `APPROVE_WITH_NOTES` / **GO** (0 CRITICAL, 0 HIGH, 0 MEDIUM; 1 LOW below threshold).
