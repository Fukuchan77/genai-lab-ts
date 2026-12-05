HEAD: b29a8a93ed7373a1bd82f3b258cf1b31eaf03c53

## Critique

### [MEDIUM] 段 2 が実モデルの入口を `hello.ts` だけと誤記している
**Location**: docs/stages/2-llm-call-basics.md:17  
**Issue**: `scripts/hello.ts` だけが本物のモデルを呼ぶという説明は、現在のチャットルートも選択済みモデルで `streamText` を呼ぶ実装と矛盾します。  
**Evidence**: 解説は「`本物のモデルを呼ぶのは scripts/hello.ts だけ`」と述べますが、`src/app/api/chat/route.ts:8-9` は `handleChatRequest(request, selectModelFromEnv().model)` を返し、`src/lib/ai/chat.ts:62-69` は受け取った `model` を `streamText({ model, ... })` に渡します。タスク 6 は段 2〜5 の解説が段 6 の決定と「食い違わない」ことを完了条件とし（`specs/006-provider-abstraction/tasks.md:559-560`）、憲章も解説・実装・合格テストの一致を求めます（`.sdd/memory/constitution.md:73-86`）。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E '本物のモデルを呼ぶのは|handleChatRequest\(request, selectModelFromEnv|streamText\(\{' -- docs/stages/2-llm-call-basics.md src/app/api/chat/route.ts src/lib/ai/chat.ts`  
**Fix**: `hello.ts` は段 2 の手動実行入口である、と限定して説明し、実モデルを呼ぶ入口にはチャットルート、`extract`、`agent` もあることを明記してください。

### [MEDIUM] 未実測の `.env.local` ホットリロードと 500 を事実として断定している (prior: None — out of the verify scope; the guide says to restart)
**Location**: docs/stages/6-provider-abstraction.md:129-130  
**Issue**: `.env.local` の変更を `next dev` が読み直し、次の要求が 500 になるという記述は、research が未実測として手動確認へ回した挙動を根拠なしに断定しています。  
**Evidence**: 解説は「`next dev は .env.local の変更を読み直すので、... 次の要求は 500 になる`」と述べますが、`specs/006-provider-abstraction/research.md:85-88` は `.env.local` を実作業ツリーに書く実験を「`実施していない（手動の確認に回す。Risks）`」と記録しています。ツールの振る舞いの主張は公式文書の確認と実インストール・実行で記録する MUST です（`.sdd/memory/constitution.md:203-207`）。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E '読み直すので|次の要求は 500|実施していない|手動の確認に回す' -- docs/stages/6-provider-abstraction.md specs/006-provider-abstraction/research.md`  
**Fix**: 実測済みの「環境変数を変えたらサーバーを止めて `mise run dev` をやり直す」だけを残してください。ホットリロードと 500 の説明を維持するなら、実際に変更後の要求を検証し、結果を `research.md` の Evidence に記録してください。

### [MEDIUM] E2E 環境分離テストの実行時保証を静的検査以上に説明している
**Location**: docs/stages/6-provider-abstraction.md:283  
**Issue**: `repo-policy.test.ts` は Playwright 設定を静的に読むだけなのに、解説は学習者のシェルや `.env.local` が実際の E2E サーバーへ届かないことまで同テストが確認するように説明しています。  
**Evidence**: 解説の「見ているもの」は「`学習者のシェルや .env.local に何があっても、既定の状態で起動する`」ですが、`tests/unit/repo-policy.test.ts:443-470` は「`Reads the exported config object, so that no child process runs`」として `webServer.env` の5変数が空文字列であることを静的に確認するだけです。実際に学習者の不正な環境値でも `verify` の結果が不変であることは、未完了の task 8.3 が後続の実行証拠として予定しています（`specs/006-provider-abstraction/tasks.md:672-689`）。これは、解説が合格条件と対応するテストを正確に示すという憲章の趣旨（`.sdd/memory/constitution.md:73-86`）に反します。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E '学習者のシェル|Reads the exported config object|no child process runs|オフライン・学習者の環境' -- docs/stages/6-provider-abstraction.md tests/unit/repo-policy.test.ts specs/006-provider-abstraction/tasks.md`  
**Fix**: 表は「`webServer.env` に5変数を空文字列で設定していることを静的に検査する」と記述し、実行時の環境分離の断定は task 8.3 の実測記録後に追加してください。

### [MEDIUM] Directory Map が手動スクリプトを Ollama 専用のまま記述している
**Location**: .sdd/steering/structure.md:44  
**Issue**: 手動スクリプトが呼ぶ実モデルを Ollama に限定しており、クラウドを含む選択済みプロバイダを呼べる段 6 実装と一致しません。  
**Evidence**: steering は「`hello.ts`・`extract-task.ts`・`task-agent.ts` は実モデル（Ollama）を呼ぶ`」と述べますが、`scripts/hello.ts:38` は `chooseModel({ select: selectModelFromEnv, ... })` を渡し、`src/lib/ai/model.ts:153-181` は OpenAI、Anthropic、Google、Ollama の各分岐からモデルを返します。spec は `structure.md` の Directory Map を段 6 のファイルと依存に同期することを要求し（`specs/006-provider-abstraction/spec.md:384-385`）、task 7.2 も一致を完了条件にしています（`specs/006-provider-abstraction/tasks.md:616-617`）。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E '実モデル（Ollama）|chooseModel\(|selectModelFromEnv|case "(openai|anthropic|google|ollama)"' -- .sdd/steering/structure.md scripts/hello.ts src/lib/ai/model.ts`  
**Fix**: 「`AI_PROVIDER` / `AI_MODEL` が選ぶ実モデル（既定は Ollama）」のように、既定値と選択可能なクラウドプロバイダを区別する記述へ変更してください。

### [MEDIUM] traceability が未保存の wave 7 ship review を完了済み根拠としている
**Location**: specs/006-provider-abstraction/traceability.md:22-23,29  
**Issue**: 散文要件を「ship review」で確認済みと記録していますが、対応する wave 7 の正式レビュー記録ファイルが存在しません。  
**Evidence**: `REQ-008` は「`8.2–8.4, 8.7: ship review (prose)`」、`REQ-009` は「`9.4: ship review (prose)`」「`9.5: ship review (prose)`」と記録し、Gaps も「`ship のレビューで確かめ`」と述べます。しかし `.sdd/reviews/` に `006-provider-abstraction-*wave7*` はなく、憲章は各実装フェーズ後の敵対的レビューと「`1 ラウンド 1 ファイル`」の記録を MUST とします（`.sdd/memory/constitution.md:232-243`）。  
**Confidence**: high  
**Proof**: `mise exec -- find .sdd/reviews -maxdepth 1 -type f -name '006-provider-abstraction-*wave7*' -print`  
**Fix**: このレビューの最終メッセージと adjudication を wave 7 専用の新規レビュー記録に保存してから、traceability の根拠をその正確なファイル名と verdict に更新してください。保存前は根拠を `pending ship review` と記録してください。

### [LOW] `chooseModel` が `selectModelFromEnv()` を直接呼ぶと誤記している
**Location**: docs/stages/6-provider-abstraction.md:38,125  
**Issue**: 解説は `chooseModel` 自身が `selectModelFromEnv()` を呼ぶと説明しますが、実装は呼び出し元から受け取る `select` 依存を呼びます。  
**Evidence**: 解説は「`chooseModel が selectModelFromEnv() を呼ぶ`」「`chooseModel が、モデルを呼ぶ前に selectModelFromEnv() を呼ぶ`」と記述します。一方、`scripts/model-choice.ts:12-18` は `readonly select: () => SelectedModel` を受け取り、同:26-39 は `selected = deps.select()` を実行します。`selectModelFromEnv` を渡すのは `scripts/hello.ts:38` など各スクリプトです。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E 'chooseModel が.*selectModelFromEnv|readonly select:|deps\.select\(\)|select: selectModelFromEnv' -- docs/stages/6-provider-abstraction.md scripts/model-choice.ts scripts/hello.ts scripts/extract-task.ts scripts/task-agent.ts`  
**Fix**: 「各手動スクリプトが `selectModelFromEnv` を `chooseModel` の `select` 依存として渡し、`chooseModel` はその依存を呼ぶ」と記述してください。

### [LOW] 段 3 が Ollama のモデル ID を常に allowlist 先頭と読める形で説明している
**Location**: docs/stages/3-streaming-ui.md:24  
**Issue**: `AI_MODEL` が指定された段 6 では選択済みの allowlist 内 ID を渡すため、先頭 ID だけを使うように読める説明は不正確です。  
**Evidence**: 段 3 は「`モデル ID は allowlist の ollama の先頭のエントリを使う`」と記述しますが、`src/lib/ai/ollama.ts:16-24` で先頭 ID は既定引数であり、`src/lib/ai/model.ts:179-181` は `allowedModelId(...)` の結果を `createOllamaModel(modelId)` に渡します。task 6 は段 2〜5 の解説が段 6 の決定と食い違わないことを求めます（`specs/006-provider-abstraction/tasks.md:559-560`）。  
**Confidence**: medium  
**Proof**: `mise exec -- git grep -n -E '先頭のエントリ|by default OLLAMA_MODEL_ID|createOllamaModel\(modelId\)' -- docs/stages/3-streaming-ui.md src/lib/ai/ollama.ts src/lib/ai/model.ts`  
**Fix**: 「未指定時の既定 ID は先頭のエントリであり、段 6 では `model.ts` が選んだ allowlist 内の ID を渡す」と条件付きで説明してください。

### [LOW] `model-contract.test.ts` の入口検査を実際より強く説明している
**Location**: docs/stages/6-provider-abstraction.md:281  
**Issue**: 表は4入口が実際に `selectModelFromEnv` からモデルを得ることを同テストが確認すると述べますが、テストが直接検査するのは value import の存在と `ollama.ts` を直接 load しないことだけです。  
**Evidence**: 解説は「`4 つの入口が selectModelFromEnv から得る`」と記述しますが、`tests/unit/model-contract.test.ts:1016-1043` の `entryImports` は import 宣言内の `selectModelFromEnv` だけを `selectsFromEnv: true` とし、同:1060-1067 は `{ selectsFromEnv: true, ollamaLoads: [] }` を期待します。未使用 import でもこの検査は通るため、呼び出しや `SelectedModel.model` の受け渡し自体をこのテスト単独では証明しません。  
**Confidence**: high  
**Proof**: `mise exec -- git grep -n -E '4 つの入口が selectModelFromEnv|function entryImports|selectsFromEnv = true|ollamaLoads: \[\]' -- docs/stages/6-provider-abstraction.md tests/unit/model-contract.test.ts`  
**Fix**: 表の説明を「4入口が `selectModelFromEnv` を value import し、`ollama.ts` を直接 load しないこと」と狭めるか、実際の呼び出し・受け渡しを検査するテストを併記してください。

### [LOW] traceability の Commit 列が未コミットの README 修正をコミット済みのように記録している
**Location**: specs/006-provider-abstraction/traceability.md:23  
**Issue**: `T-7.1` の根拠にある `wave 7 ship fix` は現在未コミットの README 変更であり、Commit 列の事実として不正確です。  
**Evidence**: traceability は `T-7.1` の Commit を「`bc374d2 + wave 7 ship fix`」と記録しますが、`specs/006-provider-abstraction/pdca/do.md:154-158` の task 7.1 は commit を `bc374d2` のみと記録し、現在の `README.md:13` の段 6 リンクは作業ツリーの未コミット差分です。事実は実測で確定・記録する MUST です（`.sdd/memory/constitution.md:203-207`）。  
**Confidence**: high  
**Proof**: `mise exec -- git status --short`  
**Fix**: README 修正をコミットするまでは `bc374d2 + uncommitted ship fix` と明示するか、コミット後に実際の SHA を記録してください。併せて `pdca/do.md` の task 7.1 または wave 7 integration に、この修正を追記してください。

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [MEDIUM] Stage 2 says only `hello.ts` calls a real model | stands, fixed in 26e6562 | `docs/stages/2-llm-call-basics.md:17` (unchanged since stage 2) against `src/app/api/chat/route.ts` `selectModelFromEnv().model`; now scoped to "この段で", naming the route, `extract` and `agent` for later stages |
| [MEDIUM] The `.env.local` reload and the 500 are stated without measurement | dismissed | The claim is recorded decision ADR-5 (research.md:216-222), based on the source `next-server.js` `loadEnvConfig({ forceReload })`. The experiment research.md:85-88 left undone is a different one: whether `register` sees `.env.local` at startup. That one is task 8.1 (b). The guide's instruction (restart after changing values) is ADR-5's |
| [MEDIUM] The repo-policy row claims a runtime guarantee | stands, fixed in 26e6562 | `tests/unit/repo-policy.test.ts:443` "Reads the exported config object, so that no child process runs"; the row now says the config is read and no child runs. The runtime measurement belongs to task 8.3 and is not cited ahead of time |
| [MEDIUM] structure.md says the scripts call Ollama only | stands, fixed in 26e6562 | `scripts/hello.ts` passes `selectModelFromEnv` to `chooseModel`; `model.ts` returns four providers; the row now reads "`AI_PROVIDER` / `AI_MODEL` が選ぶ実モデル（既定は Ollama）" |
| [MEDIUM] traceability cites a ship review that was not saved | stands, fixed in the records commit | The review was in progress when Codex read the tree; traceability now names this file and the fix re-review |
| [LOW] The guide says `chooseModel` calls `selectModelFromEnv()` | stands, fixed in 26e6562 | `scripts/model-choice.ts:14` `readonly select`, `:29` `deps.select()`; both guide lines now say the scripts pass it as `select` |
| [LOW] Stage 3 reads as if the Ollama ID were always the first entry | stands, fixed in 26e6562 | `src/lib/ai/ollama.ts:23` default parameter `= OLLAMA_MODEL_ID`; the row now says "既定" and that `model.ts` passes the chosen ID |
| [LOW] The entry check is described as stronger than it is | stands, fixed in 26e6562 | `entryImports` checks the import declaration only; the row now says "import し、`ollama.ts` を読み込まない" |
| [LOW] traceability records an uncommitted README fix as a commit | stands, fixed in the records commit | The README line is committed in 26e6562, and traceability and do.md name that SHA |

Re-review of the fix diff (`.sdd/reviews/006-provider-abstraction-ship-wave7-fix-codex.md`, scope `git show 26e6562`): APPROVE, no findings.

Caller verdict: APPROVE_WITH_NOTES. No CRITICAL or HIGH finding. Four MEDIUM and four LOW findings stand and are fixed (prose only, no behavior). One MEDIUM is dismissed under ADR-5.
