HEAD: d351993bb5cde478968f59d43390dda29e339cb4

## Critique
### [LOW] プロバイダ生成のリポジトリ走査が走査テスト自身を除外していない
**Location**: tests/unit/model-contract.test.ts:447
**Issue**: 5.3 のリポジトリ走査は `model-contract.test.ts` 自身を対象にしており、plan が定める走査テスト自身の除外規則に一致していません。
**Evidence**: `guardedFiles()` は `return codeFiles(SCANNED_DIRECTORIES);` だけで `SELF_PATH` を除外せず、`findCreations(guardedFiles())` がこれをそのまま使用しています。これに対し plan は、プロバイダ生成の走査から「**走査テスト自身と `tests/fixtures/` は除く**」と定めています（`specs/006-provider-abstraction/plan.md:345-350`）。
**Confidence**: high
**Proof**: `tests/unit/model-contract.test.ts` に実際の `vi.mock("@ai-sdk/openai")` 呼び出しを一時追加して `pnpm exec vitest run tests/unit/model-contract.test.ts` を実行すると、plan 上は除外対象の走査テスト自身が 5.3 の repository scan により違反として報告されます。
**Fix**: 5.3 専用のファイル列挙関数を追加し、`SELF_PATH` と `tests/fixtures/` を除外して `findCreations` に渡してください。5.2(B) の環境変数名走査は自己走査を維持し、`scanSource()` による `vi.mock()` / `vi.doMock()` の構文制御も維持してください。

### [LOW] task 4.3 の所有境界を否定する移行コメントが古い (prior: stage 2–5 の hello 形式は task 4.3 まで暫定許容)
**Location**: tests/unit/chat-contract.test.ts:143
**Issue**: task 4.3 がこのテストファイルと暫定分岐の削除を所有するよう改訂済みなのに、コメントが「4.3 はこのファイルを所有しない」と説明しています。
**Evidence**: コメントは ``(006 task 4.3), which does not own this file.`` としていますが、改訂後の task 4.3 は `tests/unit/chat-contract.test.ts` を `_Boundary:_` に含め、`stage2to5` 分岐を削除することを RED、`_Done when:_`、`_Prove:_` に明記しています（`specs/006-provider-abstraction/tasks.md:413-415,424,428-439`）。
**Confidence**: high
**Proof**: `rg -n 'does not own this file|tests/unit/chat-contract.test.ts' tests/unit/chat-contract.test.ts specs/006-provider-abstraction/tasks.md` により、現在のコメントと改訂済み task 4.3 の境界が矛盾することを確認できます。
**Fix**: コメントを、段 2–5 形式は task 4.3 が `helloModelProblems` から `stage2to5` 分岐を削除するまでの移行期間だけ許容され、task 4.3 がこのファイルを所有する旨へ更新してください。暫定許容の実装・テスト分岐そのものは変更しないでください。

## Verdict
APPROVE_WITH_NOTES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [LOW] The 5.3 repository scan does not exclude the scan test itself | dismissed as a code defect; plan record aligned | `guardedFiles()` does include `tests/unit/model-contract.test.ts`, but spec 5.3 makes an exception only for test fixtures ("テスト fixture は除く", spec.md:272-273); the self-exclusion in plan existed for the textual scan, where the scan test must write the specifiers as strings. A syntactic scan does not count those strings, so scanning itself is the stricter, spec-faithful form (repository scan is green). plan.md 「走査の規則」 and tasks.md 2.3 now say only `tests/fixtures/` is excluded and the scan test is scanned too. No code changed |
| [LOW] Stale comment says task 4.3 does not own `chat-contract.test.ts` | stands, fixed (mechanical: comment contradicting the amended tasks.md) | `tests/unit/chat-contract.test.ts` `helloModelProblems` doc comment now says the stage 2–5 form is allowed only until task 4.3, which owns the file and removes the `stage2to5` branch. Comment only; no behavior changed |

Caller verdict: APPROVE_WITH_NOTES — no CRITICAL/HIGH; one LOW fixed in a comment, one dismissed with the plan record aligned to spec 5.3.
