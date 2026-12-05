HEAD: 9946dc655321375ed8ba1873d4355df112d79407

## Resolution
| Finding | Status | Evidence |
|---|---|---|
| F1 | resolved | C1 は「`AI_PROVIDER` と `AI_MODEL` を読み」、「生の値が…`openai`・`anthropic`・`google` と完全に一致するときだけ、そのプロバイダのキーの変数を 1 つ読む。未設定・`ollama`・不正な値ではキーの変数を 1 つも読まない」と明記した。`EnvReader` も「`selectModel` は必要な名前だけを渡して呼ぶ」と定義され、ADR-2 は 5 値のオブジェクトを渡す案を「全部を写す時点でキーを読んでしまう」として不採用にしている。`specs/006-provider-abstraction/plan.md:85-92,209`、`research.md:179-191`。 |
| F2 | resolved | C7 は「`next dev` を非同期の子プロセスで起動し、終わるまで loopback の `GET /` を 0.25 秒ごとに試して成功の応答が一度も無いこと」を検査し、専用の `loopback-probe.mjs` は「`127.0.0.1` の指定のポートだけ」に接続するとした。ADR-9 も非 0 終了・固定文・値非漏えい・二重起動でないこと・30 秒・全 probe 失敗を併せて検査する。`sandbox.ts` には並行実行と後始末を行う `startCommand` を追加する対象も明記されている。`specs/006-provider-abstraction/plan.md:165-168,372-373`、`research.md:252-262`。 |
| F3 | resolved | 走査規則は AST ベースの二段階方式へ改められた。(A) は `process.env`、別名、`Object.entries(process.env)` の出発点を検出し、(B) はプロパティ、文字列添字、分割代入での 5 変数名の読み取りを、別名・`Object.fromEntries(...)` の結果も含めて拒否する。`tests/` は (A) の対象外とし、既存の `sandbox.ts` の generic な子プロセス環境受け渡しを明示的に許容している。拒否・許可の fixture 対照も列挙されている。`specs/006-provider-abstraction/plan.md:323-346`。 |
| F4 | partially resolved | ADR-1 は「`baseURL` には公式の URL を明示して渡す」とし、これにより ambient の `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` が送信先を変更できないとしている。C1 とトレーサビリティも固定 URL と捕捉した URL の検査を加えた。ただし、同じ C1 がクラウド factory を「`{ apiKey }` だけを渡す」となお規定しており、固定 `baseURL` と矛盾するため、実装契約は一意でない。`specs/006-provider-abstraction/research.md:166-172`、`plan.md:87,95-96,172-173`。 |
| F5 | resolved | I-8 は pinned runtime の Node 26.13.1 で再実測され、「`{"a":"shell","b":"","c":"file"}`」と「`./nope.env not found. Continuing without it.`」が得られたこと、および日付 `2026-12-05` を記録している。`specs/006-provider-abstraction/research.md:116-124`。 |

## Critique
### [MEDIUM] C1 のクラウド factory 契約が固定 base URL と矛盾している
**Location**: `specs/006-provider-abstraction/plan.md:87,95-96`  
**Issue**: 同一コンポーネントが factory に `{ apiKey }` のみを渡すと規定する一方で公式 `baseURL` も明示的に渡すと規定しており、F4 を防ぐ実装が一意に決まらない。  
**Evidence**: C1 は「`createOpenAI`・`createAnthropic`・`createGoogleGenerativeAI` に `{ apiKey }` だけを渡す」とする一方、直後の非所有事項では「`baseURL` に公式の URL（`PROVIDER_BASE_URLS`）を明示して渡し、パッケージが `OPENAI_BASE_URL`・`ANTHROPIC_BASE_URL` を読まないようにする」とする。  
**Confidence**: high  
**Proof**: `OPENAI_BASE_URL=https://unexpected.example/v1` および `ANTHROPIC_BASE_URL=https://unexpected.example` を子プロセス環境に入れ、各 cloud model の最初の fetch を stub して origin を検査するテストを追加する。`{ apiKey }` のみの実装では ambient URL へ向かい、固定 `baseURL` の実装では公式 origin のままになる。  
**Fix**: C1 の `{ apiKey }` だけという記述を、各 provider の `PROVIDER_BASE_URLS` を明示する `{ apiKey, baseURL: PROVIDER_BASE_URLS[provider] }` に置き換える。さらに `model.test.ts` の URL 検査では hostile な `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` も設定し、それらが無視されることを確認する。  

## Verdict
REQUEST_CHANGES

## Adjudication

Adjudicated by the orchestrating session (Claude) on 2026-12-05.

| # | Finding | Decision | Evidence |
|---|---------|----------|----------|
| R2-1 | MEDIUM: C1 still says `{ apiKey }` only, contradicting the fixed `baseURL` (F4 partially resolved) | stands; fixed | plan.md C1 "`{ apiKey }` だけを渡す" next to "`baseURL` に公式の URL ... を明示して渡し". Fixed to `{ apiKey, baseURL: PROVIDER_BASE_URLS[provider] }`. The proposed check was refined: a URL check alone is vacuous because `PROVIDER_BASE_URLS` equal the package defaults (research.md ADR-1), so the check runs in a child process (`tests/unit/helpers/base-url-probe.ts`) whose environment sets `OPENAI_BASE_URL` / `ANTHROPIC_BASE_URL` to a hostile loopback URL, keeping 6.3 (the test process neither reads nor writes its environment) |

F1, F2, F3, F5: resolved per the Resolution table. Remediation round 2 of 2 ends here; R2-1 was a wording contradiction with a
mechanical fix, so no further review round is run (AGENTS.md: stop after 2 fix-and-re-review rounds).
