HEAD: ba2f800b4c17b3111371551ac9c0aaf7476ed891

## Critique
### [MEDIUM] 承認済み plan と 8.3 の境界外で `dev` の説明を変更している
**Location**: mise.toml:48  
**Issue**: 新しい説明自体は実装に合っていますが、タスク 8.3 の `_Boundary:_` 外であり、かつ plan の「`dev` は変えない」という決定を plan 更新なしに覆しています。  
**Evidence**: `tasks.md:681` は 8.3 の境界を ``specs/006-provider-abstraction/research.md`` のみに限定し、`tasks.md:52-56` は `_Boundary:_` を plan の File Structure Plan に従わせています。さらに `plan.md:323-324` は「`dev` は変えない」と明記しています。これは、承認済み設計・タスクに従うことを求める `AGENTS.md:319-322`、および「explicit plan.md update なしの境界外変更」を禁じる `~/.agents/skills/adversarial-review/SKILL.md:31` に反します。なお記述内容は事実であり、`src/app/api/chat/route.ts:9` は `selectModelFromEnv().model` を渡し、`src/instrumentation.ts:10-12` は Node.js 起動時に設定検査を実行します。`mise tasks ls` でもモデル ID を含まない新説明が表示されました。しかし事実であることは、承認済みの「`dev` は変えない」と 8.3 の境界を変更しない根拠にはなりません。  
**Confidence**: high  
**Proof**: `git diff --name-only HEAD` で `mise.toml` が 8.3 の追跡ファイル・境界ファイル以外として変更されていることを確認し、`nl -ba specs/006-provider-abstraction/plan.md | sed -n '315,325p'` と `nl -ba specs/006-provider-abstraction/tasks.md | sed -n '672,691p'` で plan と境界の不一致を確認する。  
**Fix**: ユーザーの wave 8 指示を正式なスコープ変更として plan に記録し、`dev` 説明を更新する理由を plan に追加した上で、タスク 8.3 の `_Boundary:_` に `mise.toml` を追加して再承認する。そうしない場合は、この変更を取り消し、別タスクとして扱う。  

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| [MEDIUM] `mise.toml` `[tasks.dev]` description changed outside 8.3's boundary, against plan "`dev` は変えない" | dismissed as a plan conflict; the boundary part stands as LOW, fixed | Plan `plan.md:323-324` reads "`dev` は変えない（Next.js が `.env.local` を読む）" right after the `run` table of `hello`/`extract`/`agent`; its stated reason is the `--env-file-if-exists` flag, so it is about `run`. `git diff HEAD -- mise.toml` changes only `description`; `run = "pnpm exec next dev"` is unchanged. Codex confirms the new text is true (`route.ts:9`, `instrumentation.ts:10-12`) and names no model ID. The boundary deviation is user-directed: `pdca/do.md:178` (wave 7, "left for the user to decide") and `pdca/do.md:191` (wave 8, "Follow-up kept for the last wave (8.3), as the user asked"). Fix: the 8.3 Implementation Note in tasks.md now records the user direction and that `run` is unchanged. The re-review of this fix is the wave 10 ship review |

Caller verdict: APPROVE_WITH_NOTES (no CRITICAL or HIGH finding stands).
