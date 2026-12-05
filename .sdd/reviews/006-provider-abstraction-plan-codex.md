HEAD: 9946dc655321375ed8ba1873d4355df112d79407

## Critique
### [HIGH] Ollama 選択時にも全クラウド API キーを `process.env` から読む設計になっている
**Location**: `specs/006-provider-abstraction/plan.md:85-90,239-240`
**Issue**: `selectModelFromEnv()` が「5 つの名前」を無条件に `process.env` から取得する設計は、Ollama 時に API キーを一切読まないという 1.6、および未選択プロバイダのキーを読まない前提に直接反する。  
**Evidence**: plan は C1 の所有物を「`process.env` から **5 つの名前だけを拾う**」とし、インターフェースも「the five names picked from `process.env`」としている一方、spec 1.6 は「`ollama` のとき、API キーの変数を **1 つも読まず**」と要求し、spec の前提も「選ばなかったプロバイダのキーは読まず、検証もしない」とする（`specs/006-provider-abstraction/spec.md:170-171,108-109`）。  
**Confidence**: high  
**Proof**: `OPENAI_API_KEY`・`ANTHROPIC_API_KEY`・`GOOGLE_GENERATIVE_AI_API_KEY` を getter 化した `process.env` 相当の読み取り依存、またはキーごとの読取記録を使い、`AI_PROVIDER=ollama` で選択した場合に 3 つの getter が一度も呼ばれないことを検証する；現計画どおり 5 キーを列挙コピーすれば失敗する。  
**Fix**: `selectModelFromEnv()` はまず `AI_PROVIDER` と `AI_MODEL` だけを読み、未設定・`ollama`・不正 provider では API キーを読まず、既知のクラウド provider の場合だけ対応する 1 キーを読んで `selectModel()` に渡すよう契約を改める；provider の最終受理・既定・拒否は `selectModel()` の単一 Zod スキーマに残し、各 provider と不正 provider について「読まれたキーの集合」を検証するテストを `model.test.ts` に明記する。

### [HIGH] 7.6 の子プロセス試験は終了だけを見ており、要求を受け付けなかったことを実証しない
**Location**: `specs/006-provider-abstraction/plan.md:160,241-248,341`
**Issue**: 専用ポートで `next dev` が非 0 終了し固定文を出すことだけでは、起動途中に一度でも HTTP 要求を受け付けてから終了する実装を検出できない。  
**Evidence**: spec 7.6 は実サーバープロセスで「要求を受け付けずに終わる」ことを要求する（`specs/006-provider-abstraction/spec.md:321-322`）が、ADR-9 が列挙する確認は終了コード、固定文、値非漏えい、二重起動文不在、30 秒以内の終了だけであり、接続・HTTP 応答の観測を含まない（`specs/006-provider-abstraction/research.md:241-248`）。I-5 の根拠実験は 0.5 秒ごとに `GET /` を試していたため、計画の検証は根拠より弱い（`research.md:73-83`）。これは「非空虚なテスト」を要求する憲章原則 3（`.sdd/memory/constitution.md:102-108`）にも不足する。  
**Confidence**: high  
**Proof**: instrumentation の失敗処理を、固定メッセージを出す前に短時間サーバーを生かしてから `exit(1)` する変異に替える；現在の ADR-9 の条件は満たし得るが、起動直後の loopback `GET /` が一度でも成功するなら 7.6 違反である。  
**Fix**: 7.6 を、制御した専用ポートで非同期に `next dev` を起動し、終了まで loopback の `GET /` を試して成功応答が一度もないこと、固定文、非 0 終了、30 秒上限、二重起動文不在を確認する試験として定義する；現行 `runCommand()` は `spawnSync` のため並行 probe を行えないので、`tests/unit/helpers/sandbox.ts` を File Structure Plan に追加し、確実な後始末を持つ非同期子プロセス補助を変更対象に含める。

### [MEDIUM] 環境変数走査は既存 helper を避けつつ実際の別名・列挙経由の読み取りも防ぐ規則になっていない (prior: R2-2 env var check for 9.8 fixed)
**Location**: `specs/006-provider-abstraction/plan.md:307-318`
**Issue**: `process.env.AI_PROVIDER` と要素アクセスだけを拒否する記述では、既存の `sandbox.ts` にある正当な `Object.entries(process.env)` をどう扱うかが未定義である一方、別名や列挙から設定値を取り出す本当の違反を見逃せる。  
**Evidence**: 走査規則は tests では「5 つの名前をプロパティとして、要素として読むこと」を拒否すると限定する（plan 312-313）が、既存 helper は `Object.entries(process.env)` で親環境を複製し、`"inherit"` 時には `process.env` 自体を返す（`tests/unit/helpers/sandbox.ts:118-137,237-239`）。例えば `const all = Object.fromEntries(Object.entries(process.env)); all.AI_PROVIDER` は設定値を実際に読むが、計画の property/element の対象が `process.env` に直接結び付くか、alias を追うかが定義されていない。stage 5 でも「環境変数を読まない検査」が対象ファイルに届かない問題は解決対象だった（`.sdd/reviews/005-tools-and-approval-plan-codex-r2.md:25-30`）。  
**Confidence**: high  
**Proof**: fixture に (a) `const key = process.env.AI_PROVIDER`、(b) `const { AI_MODEL } = process.env`、(c) `const env = process.env; void env.OPENAI_API_KEY`、(d) `Object.fromEntries(Object.entries(process.env)).ANTHROPIC_API_KEY`、(e) 現行 `sandbox.ts` の一般的な環境複製、を置く；規則は (a)–(d) を拒否し (e) を許可しなければならない。  
**Fix**: 走査の対象構文、1 段以上の alias／destructuring／`Object.entries`・`Object.fromEntries` の扱い、許可する helper の正確なパスと許可理由を明文化する；可能なら設定名を取得する構文木・データフローだけを拒否し、`sandbox.ts` の generic な環境受け渡しは明示的 allowlist とする。fixture は上記の許可・拒否の両方を固定する。

### [MEDIUM] クラウド API キーの送信先が ambient の `*_BASE_URL` により上書き可能なままである
**Location**: `specs/006-provider-abstraction/research.md:44-53,259-260`
**Issue**: `create*({ apiKey })` に `baseURL` を渡さない決定により、`OPENAI_BASE_URL` または `ANTHROPIC_BASE_URL` を持つ実行環境では API キーが任意の送信先へ送られ得るが、計画の対策は解説での注意だけである。  
**Evidence**: research 自身が「パッケージは `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を読む」と確認し（`research.md:44-49`）、リスクとして「キーがその宛先へ送られる」と記録している（`research.md:259-260`）。一方 C1 は `baseURL` を渡さないと明記する（`plan.md:87-91`）。秘密情報を安全に扱う原則は API キーをサーバー側だけで参照し、生の秘密を出力しないことを求める（`.sdd/memory/constitution.md:181-186`）ため、意図しない宛先への bearer-key 送信を説明だけで受容するのは不十分である。  
**Confidence**: medium  
**Proof**: `OPENAI_BASE_URL=https://unexpected.example/v1` または `ANTHROPIC_BASE_URL=https://unexpected.example` を制御環境に置き、既に計画されている fetch stub で cloud model の最初の要求を実行する；実装どおりなら origin がその環境値となり、`Authorization` または `x-api-key` ヘッダーに API キーが載る。  
**Fix**: provider factory に公式 API の固定 `baseURL` を明示して ambient override を無効化するか、override を正式な Zod 検証済み設定として scope・allowlist・テストに追加する；前者なら fetch stub で公式 origin と期待する認証ヘッダーの双方を検証し、任意の `*_BASE_URL` が影響しないテストを追加する。

### [LOW] `.env.local` 読み込みの根拠がプロジェクトの固定 Node 版で再現されていない
**Location**: `specs/006-provider-abstraction/research.md:116-122`
**Issue**: 手動スクリプトの主要な実装根拠である `--env-file-if-exists` の優先順位と stderr 挙動は Node v26.14.0 での実測であり、プロジェクトが固定する Node 26.13.1 での確認記録がない。  
**Evidence**: I-8 の実測は「Node v26.14.0」と明記する一方（`research.md:119-122`）、採用ランタイムは `mise.toml` で `node = "26.13.1"` に固定されている（`mise.toml:6`）。ライブラリ・ツール挙動はインストール済みの採用版で実測して記録することが憲章原則 9（`.sdd/memory/constitution.md:203-207`）およびプロジェクト規則（`AGENTS.md:266-270`）で求められている。  
**Confidence**: medium  
**Proof**: `mise exec -- node --version` が 26.13.1 を返す環境で、I-8 と同じ shell 値、空文字列、`.env.local` 不在の probe を実行し、値の優先順位と stderr の一行を記録する。  
**Fix**: 既定 mise レーンの Node 26.13.1 で I-8 を再実行して research に出力と日時を記録し、差異があれば `mise.toml` の手動タスク設計とテスト期待をその結果に合わせて更新する。

## Verdict
REQUEST_CHANGES
## Adjudication

Adjudicated by the orchestrating session (Claude) on 2026-12-05. The Step 3 own review (plan-review.md) raised F1 and F2
independently before this report was read.

| # | Finding | Decision | Evidence |
|---|---------|----------|----------|
| F1 | HIGH: `selectModelFromEnv()` reads all five names, so Ollama reads the key variables (1.6) | stands (both reviews) | plan.md C1 "process.env から 5 つの名前だけを拾う"; spec 1.6 "API キーの変数を 1 つも読まず" and the assumption "選ばなかったプロバイダのキーは読まず" |
| F2 | HIGH: 7.6 checks exit and output only, not that no request was served | stands (both reviews; own review rated it MEDIUM) | research.md ADR-9 lists (a)-(e) with no HTTP probe; I-5 itself probed `GET /` every 0.5 s; `tests/unit/helpers/sandbox.ts` `runCommand` uses `spawnSync` (line 1 import) so it cannot probe while the child runs |
| F3 | MEDIUM: env-read scan rules undefined for aliases, `Object.entries`, and the generic copy in `sandbox.ts` | stands | plan.md "走査の規則" names only `process.env` property/element reads in `tests/`; `sandbox.ts` copies `process.env` generically |
| F4 | MEDIUM: ambient `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` can redirect the key | stands | `@ai-sdk/openai` 4.0.128 `createOpenAI`: `loadOptionalSetting({ settingValue: options.baseURL, environmentVariableName: "OPENAI_BASE_URL" }) ?? "https://api.openai.com/v1"`; `@ai-sdk/anthropic` 4.0.113 the same with `ANTHROPIC_BASE_URL` and `https://api.anthropic.com/v1`; Google has a constant `DEFAULT_BASE_URL` and no env read |
| F5 | LOW: I-8 measured on Node 26.14.0, not the pinned 26.13.1 | stands, closed by re-measurement | `mise exec -- node -v` → v26.13.1; same probe → `{"a":"shell","b":"","c":"file"}` and the stderr line `./nope.env not found. Continuing without it.` |

Verdict after adjudication: REQUEST_CHANGES (two HIGH stand). All five go to `/sdd-remediate`.
