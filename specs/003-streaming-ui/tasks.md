# 003-streaming-ui — Implementation Tasks

`/sdd-tasks` が生成した。規則は `~/.claude/sdd/rules/tasks-generation.md` と
`tasks-parallel-analysis.md`。要件は [spec.md](spec.md)、設計は [plan.md](plan.md)、根拠と実装時の記録は
[research.md](research.md)、要件との対応表は [traceability.md](traceability.md)。

## 規約

- `- [ ]` 未着手、`- [x]` 完了、`- [ ]*` 後回し可の任意テスト（本 spec にはない。合格判定テストはすべて必須）。
- `(P)` は、依存がなく、`_Boundary:_` が同時に動けるどのタスクとも重ならないタスクだけに付ける。
- すべてのタスク（major と sub）が `_Boundary:_` と `_Depends:_` を持つ。`_Requirements:_` は受け入れ基準の
  番号だけをカンマ区切りで並べる。
- `_Traces:_` の ID: `REQ-00n` は spec.md の Requirement n（`REQ-010` は Requirement 10）。`DES-3.n` は plan.md
  「Components」の C`n` の見出しにある ID（DES-3.1 = C1 DependencyDeclaration … DES-3.10 = C10 GovernanceSync）。
  「Interfaces / Contracts」と「Error Handling & Edge Cases」は ID を持たず、それを実装する C の ID に含める。
- 括弧に入れた数字（`（1.1）`）は受け入れ基準の番号。タスクを指すときは「タスク 1.1」と書く。
- **タスクごとに RED → GREEN**: 各タスクは、先に失敗するテストを書いて **RED を確認してから**実装し（憲章 原則 4、
  8.9）、`mise run verify` が緑の状態で終わる。`/sdd-fleet` のワーカーと `/sdd-ship` がタスク単位で gate を求めるため、
  テストだけを先に積む段階は置かない。前のタスクの実装で、追加したテストが最初から通るときは、そのタスクの中で
  対象を 1 か所わざと壊して失敗を確かめ（PROVE）、戻してから報告に書く（fleet のワーカーは PROVE の証拠が
  ないと却下される）。タスク 10.1 はそのうえで段 3 全体の非空虚をまとめて確かめる。
- **PROVE の証拠**: 新しいテストを持たないタスク（1.2、8、9.1、9.2）も、各タスクに書いた「PROVE」の行のとおり
  壊して確かめるか、N/A とその理由を報告する。
- **sub-task を持つ major の注記**: major の `_Boundary:_`・`_Depends:_`・`_Requirements:_` は、その sub-task の
  和集合の要約である。波は sub-task と、sub-task を持たない major（2、3、7、8）だけから作る。
- **記録の置き場**: research.md に次の R 節を足す。R-1 版と security（タスク 1.1）、R-2 RED と GREEN（タスク 10.1 が
  まとめる）、R-3 非空虚（タスク 10.1）、R-4 verify・オフライン・実行時間（タスク 10.2）、R-5 Ollama の手動確認
  （タスク 7）、R-6 Tailwind の CSS の生成（タスク 1.2）、R-7 採用版での API の確認（タスク 1.1）。research.md の
  「Risks & open questions」の R1〜R5 とは別の番号である。research.md を書くのはタスク 1.1、1.2、7、10.1、10.2
  だけにする（同じ波のタスクと境界が重ならないようにするため）。ほかのタスクは、RED の失敗のメッセージと GREEN の
  コマンドを作業の報告（`/sdd-impl` か fleet のワーカーの報告）に残し、オーケストレーターがその major タスクの
  Implementation Notes に 1 行で写す。タスク 10.1 がそれを R-2 にまとめる。
- `_Boundary:_` は plan.md「File Structure Plan」の表のファイルだけ。タスク 10.1 で一時的に壊して戻すファイルは
  境界に含める。`specs/003-streaming-ui/spec.json` は SDD コマンドが更新するため担当タスクを置かない。
  `.sdd/reviews/` の敵対的レビューの記録は `/sdd-impl` と `/sdd-ship` の手順で作る。File Structure Plan のうち
  `specs/003-streaming-ui/spec.md`（plan 時の Clarifications）、`.sdd/memory/constitution.md`（1.1.1）、
  `specs/000-development-plan/plan.md`（§5 段 7）、`.sdd/steering/tech.md` の Testing は `/sdd-remediate`
  （2026-11-28）で更新済みなので、担当タスクを置かない。
- **ブランチとコミット**: `/sdd-autopilot` の impl 段は `specs/003-streaming-ui/` だけを `docs(spec)` でコミットし、
  その外に未コミットの変更があると止まる（`/sdd-fleet` も汚れた作業ツリーを拒む）。そのため、tasks の承認のあと、
  impl 段を始める前に、ユーザー（またはユーザーに頼まれたセッション）が `main` から作業ブランチ
  （`feat/<topic>`）を作り、plan 時に更新した未コミットの統治文書（`.sdd/memory/constitution.md`、
  `.sdd/steering/tech.md`、`specs/000-development-plan/plan.md`）、レビューの記録
  （`.sdd/reviews/003-streaming-ui-*.md`）、`specs/003-streaming-ui/` を 1 つの `docs(spec)` コミットにする。
  各波は `/sdd-ship` がコミットする。`build(deps):` はタスク 1.1 の
  依存の追加に使う。
- `pnpm add`、`pnpm install`、`next dev`、`next build` などが auto mode で拒否されたら、ユーザーに実行を頼み、貼られた
  出力を記録する（spec 001・002 の実績）。
- **脅威の範囲**: 2.8・6.4・6.5 の検査は、通常の実装の回帰（SDK のエラー本文をそのまま返す・ログに出す変更など）を
  防ぐためのもので、テストを意図的にすり抜ける書き換えまでは対象にしない（spec「前提」、plan「Error Handling &
  Edge Cases」）。この範囲を敵対的レビューの依頼文にも書く（段 2 の振り返りの Mistake Record）。同じ種類の回避の
  指摘が 2 回続いたら、範囲をユーザーに確かめる。
- 大きくなりやすいタスク（1.1、4.1、4.2、6.1、8、10.1）は、実装中に 3 時間を超えそうなら次の継ぎ目で分け、番号は
  振り直さず Implementation Notes に記録する。継ぎ目は各タスクの末尾に書く。

## 波と並列化

`/sdd-fleet` は `_Depends:_` の依存グラフから波を作り、境界の重なるタスクを同じ波に入れない
（`tasks-parallel-analysis.md`）。次の表はその規則で作った波で、`/sdd-autopilot` の impl 段はこの順に 1 波ずつ進める。
`chat-contract.test.ts`（タスク 3 → 4.1 → 5.1 → 5.2）、`chat.tsx`（6.1 → 6.2 → 6.3）、`research.md`（1.1 → 1.2 →
7 → 10.1 → 10.2）は複数のタスクが書くため、依存でつないで直列にした。

| 波 | タスク | 前提 | 境界が重ならない根拠 |
|----|--------|------|----------------------|
| 1 | 1.1、2、3 | なし | 1.1 は依存と `repo-policy.test.ts`、2 は E2E のガードと gate の自己検査、3 は `ollama.ts`・hello・`chat-contract.test.ts` |
| 2 | 1.2、4.1、6.1 | 1.1、2、3 | 1.2 は Tailwind の設定と `layout.tsx`、4.1 は `chat.ts`・`chat-request.ts`・`chat-stream.test.ts`・`chat-contract.test.ts`、6.1 は `page.tsx`・`chat.tsx`・E2E の `@smoke` |
| 3 | 4.2、5.1、6.2 | 4.1、6.1 | 4.2 は要求の検証と往復テスト、5.1 は `mise.toml`・`ci.yml`・`hooks-config.test.ts`・`chat-contract.test.ts`、6.2 は `chat.tsx`・`chat.spec.ts`・`chat-mock.ts` |
| 4 | 5.2、6.3 | 4.2、5.1、6.2 | 5.2 は `route.ts`・`chat-contract.test.ts`、6.3 は `chat.tsx`・`chat.spec.ts`・`chat-mock.ts` |
| 5 | 7 | 1.2、5.2、6.3 | 1 つだけ。ユーザーの環境（Ollama）と操作が要るので `/sdd-impl` で対話しながら行う |
| 6 | 8、9.1、9.2、10.1 | 7 | 8 は解説、9.1 は `AGENTS.md`・`README.md`、9.2 は steering、10.1 は research.md と一時的に壊して戻す実装のファイル（8・9.x はそれらに触れない） |
| 7 | 10.2 | 8、9.1、9.2、10.1 | 1 つだけ。すべてのファイルが確定してから verify を行う |

**同じ波のワーカーの gate（E2E のポート）**: `playwright.config.ts` は E2E のサーバーのポートを 3100 に固定し、
`reuseExistingServer: false` なので、同じ波で 2 つのワーカーが E2E を同時に走らせると、後のほうがタスクと無関係に
落ちる（`playwright.config.ts` は plan で変えないと決めている）。そこで、各波で E2E を走らせるワーカーを 1 つに
限る（E2E の担当）。担当は波 1 がタスク 2、波 2 がタスク 6.1、波 3 がタスク 6.2、波 4 がタスク 6.3、波 6 が
タスク 10.1（波 5・7 は 1 タスク）。担当のワーカーは `mise run verify` を、それ以外のワーカーは `verify` のうち
`e2e` を除く 5 つ（`mise run check`、`typecheck`、`check:model-ids`、`check:secrets`、`test`）を自分の gate にする。
タスクの完了条件に書いた `mise run e2e`・`mise run e2e:all` のうち担当でないもの（1.1、1.2、3、5.1 など）は、
`/sdd-fleet` の統合 gate（Step 6、マージ後の `mise run verify`。波 3 以降は `mise run e2e:all` も）で 1 回だけ
確かめる。各タスクの完了条件の「`mise run verify` が緑」は、担当でないワーカーではこの 5 つの gate を指す。
統合 gate のあとの `mise run e2e:all`（波 3 以降）は、`/sdd-fleet` を呼んだオーケストレーター（`/sdd-autopilot`
の impl 段）が `/sdd-ship` の前に実行する。`next dev` を別のポート（既定の 3000）で起動する確認（タスク 1.2）は
3100 と衝突しない。各 worktree は
最初に `mise trust` と `pnpm install --frozen-lockfile` を行う。

`(P)` は、同じ波のほかのタスクと境界が重ならず、自分のテストで完結するタスクに付けた。タスク 7 は境界が
重ならないが、ユーザーとのやりとりが要るので `(P)` を付けない。タスク 8 と 10.2 は波に 1 つだけ入る（8 は
9.x・10.1 と並ぶが、一つの解説ファイルを 1 タスクで書くので単独の major タスクにした）。

---

## 1. 依存の導入と Tailwind の組み込み

_Boundary:_ `package.json`, `pnpm-lock.yaml`, `tests/unit/repo-policy.test.ts`, `next.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `specs/003-streaming-ui/research.md`
_Depends:_ none
_Requirements:_ 10.1, 10.2, 10.3, 10.4, 10.5
_Traces:_ REQ-010, DES-3.1, DES-3.6, DES-3.8

plan C1 の表が段 3 の依存の宣言の正本。入れるのは「`package.json` の dependencies に `@ai-sdk/react`、
devDependencies に `tailwindcss` と `@tailwindcss/turbopack`」の 3 つだけで、`postcss`、`@tailwindcss/postcss`、
shadcn/ui とその部品は入れない（ADR-1、10.4）。

- [x] 1.1 (P) 宣言した依存の集合の検査を先に書き、3 つの依存を exact 版で入れて、採用版で API の前提を確かめる
  - RED: `tests/unit/repo-policy.test.ts` の「versions and supply chain」節に、`package.json` の `dependencies` と
    `devDependencies` の名前の集合が「段 2 までの既存の依存 + C1 の 3 つ」と一致すること（10.2）と、shadcn/ui と
    その部品の依存（`shadcn`、`@radix-ui/` で始まる名前、`class-variance-authority`、`tailwind-merge`、`clsx`、
    `lucide-react`。判定に使う名前の一覧をテストに書く）がないこと（10.4）を足す。既存の exact pin の検査（10.3）は
    そのまま 3 つにも効く。追加したテストだけが失敗することを確かめる。
  - 版の選び方: `@ai-sdk/react` は、`package.json` の `ai` と同じ版を exact に依存に持つ版
    （`pnpm view @ai-sdk/react@<v> dependencies.ai`）のうち、公開から 24 時間以上たった最新のもの（調査時の候補は
    4.0.188。research.md I-1）。`ai` の版はこの段で上げない（`ai` を上げるのは週次の `build(deps):`）。
    `tailwindcss` と `@tailwindcss/turbopack` は同じ版で、公開から 24 時間以上たった最新の安定版（調査時 4.3.5）。
    `pnpm view <pkg> time --json` で公開日時を確かめる。
  - 導入: `pnpm add -E @ai-sdk/react@<v>` と `pnpm add -E -D tailwindcss@<v> @tailwindcss/turbopack@<v>`。
    `minimumReleaseAge: 1440` を満たさない版は install が失敗するので、その場合は版を下げる
    （`minimumReleaseAgeExclude` を書かない）。`pnpm-workspace.yaml` は変えない。「Ignored build scripts」や
    「Agent skills awaiting approval」が出たら STOP してユーザーに報告する（`allowBuilds` の追加は plan にない）。
  - R-7（API の確認）: 採用版の `node_modules/ai/docs/`、`node_modules/@ai-sdk/react` の型定義、`ai` の実装で、
    research.md I-3（`createUIMessageStreamResponse` と `toUIMessageStream`、SSE の並び）、I-4（`useChat` が送る本文
    `{ id, messages, trigger, messageId? }`）、I-5（`streamText` と `toUIMessageStream` の `onError`）、I-6（中断）、
    I-7（`stop()`・`regenerate()`・`status` の値）、I-11（`start-step` の除去）、I-13（`TextUIPart` の項目）と、
    `useChat` が `status`・`sendMessage`・`stop`・`regenerate` を返し、既定の `DefaultChatTransport` が `/api/chat` を
    使うことを確かめ、「主張 / 同梱文書 / 型定義・実装」の対応表にする。`pnpm why ai` で `ai` が 1 版だけで
    あることも書く。**主張が変わっていたら、タスク 4・6 に進む前に STOP し、plan.md の直し方をユーザーと決める**
    （`plan.md` はこのタスクの境界に含めない）。
  - R-1（版と security）: 3 つの版・公開日時・確認日と、`mise run security`（osv-scanner、
    `pnpm audit --audit-level=high`）の結果を記録する。advisory が出たら、`main` にもあるものと段 3 の依存で新しく
    出たものを分け、後者は版を変える。受容が要るとき（除外の設定ファイルはこのタスクの境界と plan の File
    Structure Plan にない）は STOP し、ユーザーと plan.md を直してから進める。ネットワークが使えずに実行できない
    ときは、未実行のまま完了にしない。
  - 完了条件: `pnpm install --frozen-lockfile` が終了コード 0 で上の警告を出さない。追加したテストが GREEN。
    `mise run verify` が緑。R-1 と R-7 が research.md にある。
  - 継ぎ目: 依存の追加と R-1 ／ R-7。
  _Boundary:_ `package.json`, `pnpm-lock.yaml`, `tests/unit/repo-policy.test.ts`, `specs/003-streaming-ui/research.md`
  _Depends:_ none
  _Requirements:_ 10.1, 10.2, 10.3, 10.4, 10.5
  _Traces:_ REQ-010, DES-3.1, DES-3.8
- [x] 1.2 (P) Tailwind を Turbopack に組み込み、`next dev` で CSS が生成されることを確かめる
  - `next.config.ts`: `turbopack.rules` に `'*.css': { loaders: ['@tailwindcss/turbopack'] }` を足す。既存の
    `cacheComponents: true`、`partialPrefetching: false`、`agentRules: false`、`experimental.agentUpgrade: false` と
    コメントは変えない（`repo-policy.test.ts` の「Next.js configuration」節が検査する）。
  - `src/app/globals.css`: `@import "tailwindcss";` だけを持つ。
  - `src/app/layout.tsx`: `./globals.css` を import し、`<html lang="en">` にする（画面の文言が英語のため。ADR-6）。
    Server Component のままで、AI と環境変数を読まない（`repo-policy.test.ts` の既存の検査）。確認用に `<body>` へ
    ユーティリティクラスを 1 つ付けてよい。
  - このタスクの振る舞いは CSS の生成で、自動テストの対象にしない（plan の Risks R3 は実行で確かめると決めた）。
    代わりに次の 2 つを R-6 に記録する: (1) `next dev` がローダーつきでエラーなく起動する（既存の `@smoke` が通る
    ことは、波 2 の E2E の担当でないため、`/sdd-fleet` の統合 gate の `mise run e2e` で確かめる）。(2) 開発サーバーが返す CSS（`next dev` のページが読む CSS）に、`layout.tsx` で使った
    ユーティリティクラスの規則が含まれる（`next dev` の起動が拒否されたら、`pnpm exec next build` の出力の CSS で
    確かめ、その旨を書く）。
  - PROVE: `turbopack.rules` の項目を一時的に外すと、(2) の規則が CSS から消えることを確かめて戻す。
  - 完了条件: R-6 に確かめた方法・見つけた規則・PROVE の結果・確認日がある。gate が緑（「波と並列化」の E2E の
    担当の規則に従う）。
  _Boundary:_ `next.config.ts`, `src/app/globals.css`, `src/app/layout.tsx`, `specs/003-streaming-ui/research.md`
  _Depends:_ 1.1
  _Requirements:_ 10.1
  _Traces:_ REQ-010, DES-3.1, DES-3.6

### Implementation Notes

- RED: `repo-policy.test.ts` の 10.2 が `expected [ '@ai-sdk/openai-compatible', …(6) ] to deeply equal [ …(7) ]` で失敗（10.4 は RED で通り、PROVE で検出を確認）。GREEN: `pnpm exec vitest run tests/unit/repo-policy.test.ts`（50 件緑）。版は `@ai-sdk/react@4.0.188`、`tailwindcss`・`@tailwindcss/turbopack` は `4.3.5`。コミット `a50b39d`（統合 `a7c6c72`）。
- 1.2: `turbopack.rules` を外すと CSS が 117 バイトに縮み `.min-h-screen` が消える（PROVE）。Tailwind v4 はリポジトリの文書も走査するので、research.md に書いたクラス名も CSS に出る（R-6）。`<body>` のクラスは `min-h-screen` だけ。コミット `3e53ed1`（統合 `fa2fa9e`）。

---

## 2. E2E のガードが同じオリジンの `/api/chat` を違反にする

- [x] 2 (P) モックなしの `/api/chat` を落とす自己検査を先に書き、ガードを直す
  - 決定（ADR-11）: ガードは「context のルートに届いた同じオリジンの `/api/chat`（パスの前方一致）を、他のオリジンと
    同じく abort して記録し、teardown でテストを落とす」。`page.route` は context のルートより先に応答するので、
    モック済みの要求はガードに届かない。違反の文に出すのは固定のパス `/api/chat` だけで、クエリや本文は出さない
    （既存の (e) の「オリジンだけを出す」の趣旨。`fixtures.ts` のコメント「Origins only」）。
  - RED: `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts` を作る。`playwright.fixture.config.ts` は `baseURL` を
    持たず、既存のガードがすべてを遮断するので、fixture は自分で `node:http` の小さなサーバーをループバックに立て、
    その URL を `test.use({ baseURL })` で渡す。fixture はページを `/` で開き、モックなしで `/api/chat` へ POST する。
    fixture のタイトルに `@smoke` を付ける（自己検査は `--grep @smoke` で fixture を実行するため）。サーバーが受けた
    パスを、自己検査が読める形で出力に書く。`tests/unit/gate-self-check.test.ts` に、この fixture を入れ子の
    Playwright で実行する新しい自己検査 (f) を足す（既存の (a)〜(e) と記号を分ける）: (f-1) teardown が落ち、出力が
    `/api/chat` の違反を名指しすること、(f-2) サーバーが `/api/chat` の要求を 1 件も受けないこと、(f-3) 同じオリジンの
    別のパス（`/`）は通り、サーバーが受けること（plan レビュー r2 M2）。いまのガードでは (f-1)(f-2) が失敗することを
    確かめる。
  - GREEN: `tests/e2e/fixtures.ts` のガードに上の決定を入れる。補助ファイル（タスク 6.1 の `chat-mock.ts`）が
    `@playwright/test` を import できないので、`Page` 型を再 export する。
  - 完了条件: 追加した自己検査 (f) が GREEN。既存の `network-guard.smoke.spec.ts` と `placeholder.smoke.spec.ts`、
    gate の自己検査 (a)〜(e) が緑のまま。`mise run verify` が緑（波 1 の E2E の担当）。
  _Boundary:_ `tests/e2e/fixtures.ts`, `tests/unit/gate-self-check.test.ts`, `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts`
  _Depends:_ none
  _Requirements:_ 7.7, 8.3, 8.8
  _Traces:_ REQ-007, REQ-008, DES-3.8

### Implementation Notes

- RED: (f-1) `status should be non-zero: expected +0 not to be +0`、(f-2) `expected [ '/', '/api/chat' ] to not include '/api/chat'`。GREEN: `pnpm exec vitest run tests/unit/gate-self-check.test.ts`。ガードは同一オリジンの `/api/chat` を未モックなら落とす。Codex 指摘（許可側の正の制御なし）を受け、(f-4) を追加（`page.route` のモックは通り、実サーバーに届かない）。コミット `8737713`、`76f9468`（統合 `95adcb3`、`d6a215d`）。

---

## 3. Ollama の接続先とモデルの生成を 1 か所にまとめる

- [x] 3 (P) `ollama.ts` の契約テストを先に書き、hello の接続先とモデルの生成を `ollama.ts` へ移す
  - RED: `tests/unit/chat-contract.test.ts` を作り、次を検査する。
    - 7.2: `src/`・`scripts/`・`tests/` を走査し、`createOpenAICompatible(` と `11434` が `src/lib/ai/ollama.ts` の外に
      ないこと。探す文字列を持つこの検査のテスト自身と `tests/fixtures/` は走査から外す（plan レビュー r2 L9）。
    - 7.1・7.2: `ollama.ts` の `OLLAMA_MODEL_ID` の初期化子が `MODEL_ALLOWLIST.ollama[0]` だけでできていることを
      構文で確かめる（TypeScript の構文木。`hello-task.test.ts` と同じ読み方）。
    - 7.3: `ollama.ts` が環境変数（`process.env` など）を読まないこと。
    - 1.7: `ollama.ts` が `server-only` の印を持ち、子プロセスで既定の条件では読めず、`react-server` の条件で読める
      こと（`tests/unit/llm-call-basics-contract.test.ts` の `server-only mark (1.9)` と同じ形）。
    - あわせて `tests/unit/hello-task.test.ts` の許す値の定義を、`ollama.ts` から import した `OLLAMA_MODEL_ID` に
      合わせる（その由来の構文の検査は上の `chat-contract.test.ts` が持つ。plan C8）。
    - いまは `ollama.ts` がなく、`scripts/hello.ts` が `11434` と `createOpenAICompatible(` を持つので失敗することを
      確かめる。
  - GREEN: `src/lib/ai/ollama.ts` を plan の契約どおりに作る:
    「`import "server-only";`」「`export const OLLAMA_BASE_URL = "http://localhost:11434/v1";`」
    「`export const OLLAMA_MODEL_ID: AllowedModelId<"ollama">;`（allowlist の `ollama` の最初のエントリ）」
    「`export function createOllamaModel(): ModelObject;`」。消せる構文だけを使い、型は `import type`、相対 import は
    `.ts` 拡張子つき（Node の型の除去で hello から読まれるため）。`scripts/hello.ts` は自前の接続先と
    `createOpenAICompatible(...)` を消し、`const MODEL_ID = OLLAMA_MODEL_ID;` と、コメントつきのモデル生成の 1 行
    `const model = createOllamaModel();` を持つ。段 2 の解説（`docs/stages/2-llm-call-basics.md` の「プロバイダを
    変える方法」: 「モデル生成の 1 行」と import を差し替え、`MODEL_ID` を allowlist から取る）がそのまま正しいように
    `MODEL_ID` の名前と 1 行の形を残す（この解説はどのタスクの境界にもないので変えない）。`hello-task.test.ts` で
    変えるのは `MODEL_ID` の由来（`SAFE_CONSTANTS` の `MODEL_ID` に `OLLAMA_MODEL_ID` を足し、段 2 の解説どおり
    `MODEL_ALLOWLIST` から取る形も許したままにする）と、それに伴う fixture の断片だけにする。`explain()` と hello の出力は hello に残し、変えない（ADR-9）。
  - 完了条件: `chat-contract.test.ts` と `hello-task.test.ts` が GREEN。`mise run check:model-ids` が成功。
    `mise run verify` が緑。hello の実行の確認はタスク 7 で行う（Ollama が要る）。
  _Boundary:_ `src/lib/ai/ollama.ts`, `scripts/hello.ts`, `tests/unit/hello-task.test.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ none
  _Requirements:_ 1.7, 7.1, 7.2, 7.3, 8.1
  _Traces:_ REQ-001, REQ-007, REQ-008, DES-3.2, DES-3.8

### Implementation Notes

- RED: `src/lib/ai/ollama.ts must exist: expected false to be true`、7.2 の走査が `ollama.ts` に届かない。GREEN: `pnpm exec vitest run tests/unit/chat-contract.test.ts tests/unit/hello-task.test.ts`（105 件緑）。`hello-task` は規則変更と同時の変更で独立の RED は取れず、対照（規則を戻すと `constant not safe: MODEL_ID`）で検査。コミット `a6caf5c`（統合 `67345dc`）。

---

## 4. ストリーミング関数と要求の処理

_Boundary:_ `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `tests/unit/chat-stream.test.ts`, `tests/unit/chat-request.test.ts`, `tests/unit/chat-roundtrip.test.ts`, `tests/unit/chat-contract.test.ts`
_Depends:_ 3
_Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.4, 4.4, 4.5, 5.2, 5.4, 6.4, 6.5, 8.1, 8.2
_Traces:_ REQ-001, REQ-002, REQ-003, REQ-004, REQ-005, REQ-006, REQ-008, DES-3.3, DES-3.4, DES-3.8

サーバー側は `ai`（段 2 で導入済み）と `zod` だけを使い、`@ai-sdk/react` に依存しない。テストは
`MockLanguageModelV4` だけを使い、実 LLM・Ollama・ネットワークに接続しない（8.1。既存のネットワークガード）。

- [x] 4.1 (P) `streamChat` の合格判定テストを先に書き、ストリーミング関数を作る
  - RED: `tests/unit/chat-stream.test.ts` に、`streamChat` へ `MockLanguageModelV4` を渡す次のテストを書く。
    - 1.1: 引数で渡したモックがそのまま呼ばれる。あわせて `chat-contract.test.ts` に、`chat.ts` がプロバイダの
      パッケージ（`@ai-sdk/` で始まる名前）と `ollama.ts` を import しないことを足す。
    - 1.2・1.3・1.6: 利用者・アシスタント・利用者の 3 件の履歴を渡すと、モックが受け取った `prompt` が `system`
      （本文は `CHAT_SYSTEM`）→ `user` → `assistant` → `user` の順で、本文が同じ。`tools` が `undefined`。
    - 1.4: `doStream` は `simulateReadableStream` ではなく、テストが `enqueue` する `ReadableStream` を返す。1 つ目の
      `text-delta` を応答の本文から読めたことを確かめてから残りと完了を `enqueue` し、完了の部品より前に断片が
      読めることを順序で示す。
    - 1.5・2.6（ADR-3）: SSE が `start` → `text-start` → `text-delta` … → `text-end` → `finish-step` → `finish` →
      `[DONE]` で、`start-step` を含まない。応答が 200、`content-type: text/event-stream`。
    - 4.5: `abortSignal` に渡した signal がモックの `doStream` に届き、`abort()` のあとはテキストの部品を送らない。
    - 6.4: メッセージに接続先と prompt を含めた `APICallError`（`isRetryable: false`）を `doStream` が投げると、SSE の
      `error` の部品の `errorText` が `CHAT_STREAM_ERROR_TEXT` とちょうど同じで、SSE の本文に SDK のメッセージ・
      接続先・prompt が含まれない。
    - 6.5: `console` の各関数を記録し、出力が `chat stream failed: <種類>` だけで、`error.name` に何を入れてもログに現れず、メッセージの本文と
      `CHAT_SYSTEM` を含まない。再試行できるエラーのあとの失敗は `vi.useFakeTimers` で待ちを進め、ログが
      `AI_RetryError` の名前だけを 1 件出すことを確かめる（research.md の Risks R5）。
    - 1.7: `chat-contract.test.ts` に、`chat.ts` と `chat-request.ts` の `server-only` の印の検査（タスク 3 と同じ形）を
      足す。
    - `chat.ts` がないので import の失敗で RED になることを確かめる。
  - GREEN: `src/lib/ai/chat-request.ts` に `import "server-only";` と検証後の型 `ChatMessage` を置く（スキーマは
    タスク 4.2）。`ChatMessage` は「AI SDK の `UIMessage` に代入でき、`convertToModelMessages` に渡せる形にする
    （型アサーションなし）」。「`ChatMessage[]` と部品の配列は `readonly` にせず」。`src/lib/ai/chat.ts` に plan の
    契約の `CHAT_SYSTEM`、`CHAT_STREAM_ERROR_TEXT = "The response could not be generated."`、`StreamChatOptions`
    （`messages`、省略可の `abortSignal`）、`streamChat(model, options): Promise<Response>` を置く。渡すものは plan の
    表のとおり: `streamText` に `model`（引数）、`instructions`（`CHAT_SYSTEM`）、`messages`
    （`await convertToModelMessages(options.messages)`）、`abortSignal`（`options.abortSignal`）、`onError`
    （「`console.error` に `chat stream failed: <種類>`（型から決めた固定の語。`error.name`・`message`・`cause` は読まない。`Error` でなければ `typeof`）だけ」）。
    `toUIMessageStream` に `stream: result.stream` と `onError: () => CHAT_STREAM_ERROR_TEXT`。その出力を
    `TransformStream` に通して `type === "start-step"` の部品だけを捨て、`createUIMessageStreamResponse({ stream })`
    で返す。「`tools`、`temperature`、`maxOutputTokens`、`maxRetries` などほかの項目は渡さない」。
  - 完了条件: `chat-stream.test.ts` と `chat-contract.test.ts` が GREEN で、`chat-stream.test.ts` の各テストが 1 秒
    以内（NFR はモックだけのテストが対象。子プロセスを使う `chat-contract.test.ts` は対象外）。gate が緑。
  - 継ぎ目: 生成要求と断片（1.1〜1.6、2.6）／中断と失敗（4.5、6.4、6.5）。
  _Boundary:_ `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `tests/unit/chat-stream.test.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ 3
  _Requirements:_ 1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 2.6, 4.5, 6.4, 6.5, 8.1, 8.2
  _Traces:_ REQ-001, REQ-002, REQ-004, REQ-006, REQ-008, DES-3.3, DES-3.4, DES-3.8
- [x] 4.2 (P) 要求の検証と往復のテストを先に書き、`parseChatRequest` と `handleChatRequest` を作る
  - RED: `tests/unit/chat-request.test.ts` に、`handleChatRequest` へ `Request` とモックモデルを渡す次のテストを書く。
    - 2.1: 送信（`trigger: "submit-message"`）と再生成（`"regenerate-message"`）の正しい本文が 200 と UI message
      stream を返す。
    - 2.2〜2.8: plan の「テストの期待値の根拠にする判定の表」の全行（`{`、`[]`、`system` のキー、`content` を持つ
      system のメッセージ、`role: "system"`、`file` の部品、アシスタントの `step-start`、利用者のテキスト部品の
      `state`、`providerMetadata`、`metadata: null`、`messages: "x"`・`parts: {}`、`role` の欠落と `role: 1`、
      `trigger: "resume-stream"`、`messages: []`、最後がアシスタント、利用者の `parts: []`、空白だけのテキスト、
      アシスタントの空のテキストを含む正しい履歴、アシスタントの `parts: []`）について、状態コード、本文がちょうど
      `{"error":"<code>"}`、`content-type: application/json`、本文に要求のテキストが含まれないこと（2.8）、モックの
      `doStream` が呼ばれないことを確かめる。期待値は表から取り、実装の出力から写さない。どの入力でも例外を
      投げず 500 にならない（r2 M3）。
    - 4.4: 要求の `AbortController` を `abort()` すると、モックの `doStream` が受け取った `abortSignal` が発火する。
    - `tests/unit/chat-roundtrip.test.ts`: `ai` の `AbstractChat`（最小の `ChatState` をテストに置く）に
      `DefaultChatTransport({ api: "http://localhost/api/chat", fetch: (url, init) => handleChatRequest(new Request(url,
      init), mockModel) })` を渡し、送信 → 完了 → 2 回目の送信 → 最初の断片の前の Stop → 送信 → 途中の Stop →
      再生成 → ストリームの error → 再生成 をプロセスの中でたどる。どの要求も 200 で、モックが受け取った生成要求の
      履歴が `AbstractChat` の履歴と一致すること（2.1、3.4、5.2、5.4。ADR-12）。
    - `handleChatRequest` がないので RED になることを確かめる。
  - GREEN: `src/lib/ai/chat-request.ts` に `parseChatRequest(bodyText: string): ChatRequestResult` と
    `ChatRequestErrorCode`（`invalid-json`、`unknown-key`、`invalid-shape`、`invalid-role`、`unsupported-part`、
    `invalid-history`、`empty-text` の 7 つ）を置く。判定は plan の 7 段階を順に行い、「最初に失敗した段階の値を
    返す。各段階は本文全体（すべてのメッセージと部品）について行ってから次に進む」「段階の中では、表のセルに書いた
    検査を左から順に、メッセージと部品は配列の順に行い、最初の失敗を返す」。スキーマは `zod` から import し、
    「本文・メッセージ・部品のすべての object を strict にする」「`.readonly()` は使わない」。項目の制約は plan の
    Data Model のとおり: 本文は `id`（`string`）、`messages`（1 件以上、最後は `role: "user"`）、`trigger`
    （`"submit-message" | "regenerate-message"`、ほかは `invalid-shape`）、`messageId`（`string`、省略可）。
    メッセージは `id`（`string`）、`role`（`"user" | "assistant"`、ほかは `invalid-role`）、`parts`（`text` の部品だけ。
    利用者は 1 件以上、アシスタントは空も許す）、`metadata`（省略のみ。値があれば `invalid-shape`）。部品 `text` は
    `text`（`string`。利用者は空白以外の文字を含む、アシスタントは空も許す）、`state`（`"streaming" | "done"`、省略可。
    アシスタントだけ。利用者の部品に付けば `unknown-key`）。`providerMetadata` と `citations` は `unknown-key`。
    `ChatMessage` はスキーマの出力と一致させ、型アサーションを使わない。`src/lib/ai/chat.ts` に
    `handleChatRequest(request, model)` を足す: 本文をテキストで読み、`parseChatRequest` が失敗なら 400・
    `content-type: application/json`・本文 `{"error":"<code>"}` でモデルを呼ばない。成功なら
    `streamChat(model, { messages, abortSignal: request.signal })`。`handleChatRequest` は何もログに出さない（ADR-5）。
  - 完了条件: `chat-request.test.ts` と `chat-roundtrip.test.ts` が GREEN で、各テストが 1 秒以内（NFR）。gate が緑。
  - 継ぎ目: 判定の 7 段階と 400（2.2〜2.8）／受け付け・中断・往復（2.1、3.4、4.4、5.2、5.4）。
  _Boundary:_ `src/lib/ai/chat-request.ts`, `src/lib/ai/chat.ts`, `tests/unit/chat-request.test.ts`, `tests/unit/chat-roundtrip.test.ts`
  _Depends:_ 4.1
  _Requirements:_ 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 3.4, 4.4, 5.2, 5.4, 8.1, 8.2
  _Traces:_ REQ-002, REQ-003, REQ-004, REQ-005, REQ-008, DES-3.3, DES-3.4, DES-3.8

### Implementation Notes

- 4.1: ログの種類は `error.name`（プロバイダーが書き換えられる）でなく、型から決めた固定の語（`FAILURE_KINDS`）。Codex の wave 2 レビューで判明し、plan・tasks・research を合わせた。RED: `chat-contract` と `chat-stream` が `chat.ts must exist` で失敗。コミット `7e26398`（統合 `682f718`）と、レビュー修正（このコミット）。

---

## 5. mise タスク・CI とチャットルート

_Boundary:_ `mise.toml`, `.github/workflows/ci.yml`, `tests/unit/hooks-config.test.ts`, `tests/unit/chat-contract.test.ts`, `src/app/api/chat/route.ts`
_Depends:_ 4.1, 4.2
_Requirements:_ 2.1, 3.8, 4.4, 7.1, 7.3, 7.6, 7.7, 8.5, 8.6
_Traces:_ REQ-002, REQ-003, REQ-004, REQ-007, REQ-008, DES-3.5, DES-3.6, DES-3.7, DES-3.8

- [x] 5.1 (P) `dev`・`e2e:all` のタスクと CI の手順の検査を先に書き、タスクと手順を足す
  - RED: `tests/unit/chat-contract.test.ts` に、`mise.toml` の `dev` の `run` が `pnpm exec next dev` で、`e2e:all` の
    `run` が `pnpm exec playwright test`（タグで絞らない）であること（7.6、8.5）と、`dev` と `e2e:all` が `verify`・
    `security`・lefthook のフックから届かず、`dev` が CI からも届かないこと（7.7、8.6。`hello-task.test.ts` の
    「hello task」節と同じ形）を足す。`tests/unit/hooks-config.test.ts` に、CI の `verify` ジョブが
    `mise run e2e:all` を `mise run security` のあと、`git status --porcelain` の検査の前に実行することを足す（8.5）。
    CI の手順の検査は plan の File Structure Plan と Requirements Traceability（8.5 の行）のとおり
    `hooks-config.test.ts` に置き、`chat-contract.test.ts` には重ねない（plan C8 の `chat-contract.test.ts` の項目は
    同じ検査を挙げるが、1 か所にする）。タスクと手順がないので失敗することを確かめる。
  - GREEN: `mise.toml` に plan の表のとおり足す: `dev`（`run = "pnpm exec next dev"`、説明は「開発サーバー
    （`http://localhost:3000`）。Ollama を使う。`verify` に入れない」の趣旨を英語で）、`e2e:all`
    （`run = "pnpm exec playwright test"`、説明は「`@smoke` を含む全 E2E。CI の `verify` ジョブで実行。`verify` と
    pre-push には入れない」の趣旨を英語で）。`.github/workflows/ci.yml` の `verify` ジョブに `- run: mise run e2e:all`
    を足す（ADR-8）。`verify` の 6 つの検査、`lefthook.yml`、Node 27 のジョブは変えない
    （`verify-offline-contract.test.ts` が緑のまま）。
  - 完了条件: 追加した検査が GREEN。`mise run e2e:all` が手元で緑（その時点にある E2E をすべて実行する）。`mise run verify` が緑。
  _Boundary:_ `mise.toml`, `.github/workflows/ci.yml`, `tests/unit/hooks-config.test.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ 4.1
  _Requirements:_ 7.6, 7.7, 8.5, 8.6
  _Traces:_ REQ-007, REQ-008, DES-3.7, DES-3.8
- [x] 5.2 (P) ルートの形の検査を先に書き、`POST /api/chat` を作る
  - RED: `tests/unit/chat-contract.test.ts` に、`src/app/api/chat/route.ts` が `POST` だけを export し、本体が
    `return handleChatRequest(request, createOllamaModel());` の 1 文で、import が `chat.ts` の `handleChatRequest` と
    `ollama.ts` の `createOllamaModel` だけであること（7.1。構文木で確かめる）、モデル ID の文字列と環境変数の読み取り
    （`process.env` など）を持たないこと（7.1、7.3）を足す。あわせて plan C8 のとおり、`src/` で `"use client"` を
    持つファイルが `src/app/chat.tsx` のほかにないこと（3.8。部分集合の検査なので、`chat.tsx` の有無に依存しない。
    `chat.tsx` が `"use client"` を持つことはタスク 6.1 の `repo-policy.test.ts` が検査する。plan の Requirements
    Traceability は 3.8 を両方に挙げる）をここにも足す。この 3.8 の検査は最初から通るので、境界の中の `route.ts`
    に `"use client"` を一時的に足して失敗することを確かめ、戻す（PROVE）。ルートのファイルがないので、ほかの検査が
    失敗することを確かめる。
  - GREEN: plan の契約どおり「`export async function POST(request: Request): Promise<Response>`」「本体は
    `return handleChatRequest(request, createOllamaModel());` の 1 文」で作る。検証・生成・ログはルートに置かない
    （2.1、4.4 は `handleChatRequest` が `request.signal` を渡すことで満たす）。
  - 完了条件: 追加した検査が GREEN。`mise run typecheck`（`next typegen` がルートを認識する）と
    `mise run check:model-ids` が成功。E2E はタスク 2 のガードにより本物のルートに届かない。`mise run verify` が緑。
  _Boundary:_ `src/app/api/chat/route.ts`, `tests/unit/chat-contract.test.ts`
  _Depends:_ 4.2, 5.1
  _Requirements:_ 2.1, 3.8, 4.4, 7.1, 7.3
  _Traces:_ REQ-002, REQ-003, REQ-004, REQ-007, DES-3.5, DES-3.6, DES-3.8

### Implementation Notes

- 5.2: `route.ts` の形は構文木で検査する（`POST` だけの export、1 文の本体、import 2 つ、モデル ID と環境変数なし）。`"use client"` の走査も構文木から読むので、コメントや文字列定数は数えない。`@/` の別名で import する。コミット `4da1f5e`（統合 `9337e8e`）。

---

## 6. チャット画面

_Boundary:_ `src/app/page.tsx`, `src/app/chat.tsx`, `tests/e2e/helpers/chat-mock.ts`, `tests/e2e/chat-streaming.smoke.spec.ts`, `tests/e2e/chat.spec.ts`, `tests/e2e/placeholder.smoke.spec.ts`, `tests/unit/gate-self-check.test.ts`, `tests/unit/repo-policy.test.ts`
_Depends:_ 1.1, 2, 5.1
_Requirements:_ 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8, 3.9, 4.1, 4.2, 4.3, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.3, 6.6, 8.3, 8.4, 8.5, 8.6, 8.7
_Traces:_ REQ-003, REQ-004, REQ-005, REQ-006, REQ-008, DES-3.6, DES-3.8

画面はサーバー側（タスク 4・5）に依存しない。E2E は `/api/chat` を SSE モック（憲章 1.1.1 の 2 つの仕組み）で
置き換え、本物のルートとモデルを呼ばない（8.3。届いたらタスク 2 のガードが落とす）。E2E は `tests/e2e/fixtures.ts`
の `test` と `expect` を使い、要素は役割と名前で探し、固定時間の待ち（`waitForTimeout` など）を使わず、モックの
状態と画面の状態で同期する（NFR）。各テストは、自分のモックが要求を受けたこと（`routeChat` の記録件数、
`waitForRequest`）を assert する（ADR-11）。画面の要素は plan の「チャット画面の要素」の表が正本で、各サブタスクは
その行を写して使う。`chat.tsx` はサーバー専用モジュールを import せず、定型のエラー文を自分の定数として持つ
（ADR-6）。

- [x] 6.1 (P) 少しずつ流すモックと `@smoke` の 1 本を先に書き、画面の骨格・送信・Stop を作る
  - RED: `tests/e2e/helpers/chat-mock.ts` に `installStreamingChat(page): Promise<StreamingChatControl>`
    （`waitForRequest(n?)`、`push(part)`、`finish()`、`wasAborted()`）を plan の契約どおり書く。`Page` 型は
    `tests/e2e/fixtures.ts` から import する。規則: 「包んだ `fetch` は、配信を決めるときに要求の signal を見ない」
    「`push` は `ReadableStream` の `cancel` のコールバック（`useChat` の `reader.cancel()` が起こす）が来るまで
    無条件に `enqueue` し、来たあとは `false` を返す」「signal の発火は `wasAborted()` のために記録するだけ」
    「`/api/chat` 以外の `fetch` をそのまま元の `fetch` に渡す」。部品の並びは本物の `streamChat` の出力
    （`start` → `text-start` → `text-delta` … → `text-end` → `finish-step` → `finish` → `[DONE]`、`start-step` なし）に
    合わせる。`tests/e2e/chat-streaming.smoke.spec.ts`（タイトルに `@smoke`、1 本）を plan の手順で書く: 包んだ
    `fetch` が要求を受けたことを最初に確かめる → 断片 1 を push → 表示を待つ → 断片 2 を push → 表示を待つ
    （ここまで完了の部品は送っていない。8.4 (1)、3.2）→ Stop を押す → 正の状態（Stop が無効、Send が有効）を待つ →
    `wasAborted()` が true → 断片 3 を push（戻り値は記録だけ。r2 L8）→ テキストが断片 1 と 2 の連結とちょうど
    同じ（8.4 (2)、4.2）。`tests/e2e/placeholder.smoke.spec.ts` を削除し（8.7）、`tests/unit/gate-self-check.test.ts`
    の (d) のファイル名の期待を `chat-streaming.smoke.spec.ts` に替えて `Total: 2 tests in 2 files` を保つ（8.6）。
    `tests/unit/repo-policy.test.ts` の「placeholder page」節を段 3 のページの節に改め、`page.tsx` と `layout.tsx` が
    Server Component で AI と環境変数を読まないことに加え、`src/` で `"use client"` を持つファイルが
    `src/app/chat.tsx` だけであることを検査する（3.8。plan の Requirements Traceability は 3.8 を
    `chat-contract.test.ts` にも挙げる。`chat-contract.test.ts` はこの波でタスク 4.1 が書くので、そちらの検査は
    タスク 5.2 が足す）。画面がまだないので失敗することを確かめる。
  - GREEN: `src/app/page.tsx`（RSC）は `heading` level 1 の `"genai-lab-ts"` と `<Chat />` を描く。`src/app/chat.tsx`
    （`"use client"`、`export function Chat()`）は `useChat()` を呼び、表の次の行を作る: 一覧（`list`、
    `"Conversation"`。各項目は `listitem` で、先頭に `"You"` か `"Assistant"` のラベル）、入力欄（`textbox`、
    `"Message"`）、Send（`button`、`"Send"`。`sendMessage({ text })` を呼ぶ）、Stop（`button`、`"Stop"`、
    `type="button"`。「`status` が `submitted` か `streaming` のときだけ有効」。`stop()` を呼ぶ）、応答中の表示
    （`status`、`aria-live="polite"`。「要素は常に描き、`status` が `submitted` か `streaming` のときだけテキスト
    `"Generating…"` を入れる」）。メッセージのテキストの部品を順に表示する。スタイルは Tailwind のクラスでよい。
  - 完了条件: `@smoke` の 1 本が GREEN で、`mise run e2e` が `@smoke` をちょうど 2 本実行する。gate の自己検査と
    `repo-policy.test.ts` が GREEN。`@smoke` の 1 本の所要時間を報告に書く（R-4 でまとめる）。`mise run verify` が緑。
  - 継ぎ目: モックと `@smoke`・既存の検査の更新／画面。
  _Boundary:_ `tests/e2e/helpers/chat-mock.ts`, `tests/e2e/chat-streaming.smoke.spec.ts`, `tests/e2e/placeholder.smoke.spec.ts`, `tests/unit/gate-self-check.test.ts`, `tests/unit/repo-policy.test.ts`, `src/app/page.tsx`, `src/app/chat.tsx`
  _Depends:_ 1.1, 2
  _Requirements:_ 3.2, 3.8, 4.1, 4.2, 8.3, 8.4, 8.6, 8.7
  _Traces:_ REQ-003, REQ-004, REQ-008, DES-3.6, DES-3.8
- [x] 6.2 (P) 送信・複数ターン・応答中の扱いの E2E を先に書き、入力の規則を作る
  - RED: `tests/e2e/helpers/chat-mock.ts` に `routeChat(page, respond)`（`page.route` で `/api/chat` の POST に一括で
    応え、要求の本文を記録する。`respond` は `{ status, body }` か `{ abort: "connectionrefused" }` を返す）と
    `sseReply(deltas)`（`start` … `finish`、`[DONE]` の完全な SSE）を足す。`tests/e2e/chat.spec.ts`（`@smoke` なし）に、
    plan の C8 の表の仕組みで次を書く。
    - `routeChat`: 3.1（送ったテキストが利用者のメッセージとして一覧に加わり、入力欄が空になり、要求が送られる）、
      3.3（送受信の順に並び、`"You"` と `"Assistant"` で見分けられる）、3.4（2 回目の要求の本文に、1 回目の利用者と
      アシスタントのメッセージがすべて含まれる）、3.5（空と空白だけの入力では要求が 0 件で一覧が変わらない）、
      3.9（再読み込みで一覧が空）。
    - `installStreamingChat`: 3.6（応答中は Send が無効で、入力欄で Enter を押しても要求が増えない）、3.7
      （`getByRole("status").filter({ hasText: "Generating…" })` が応答中にあり、終わると消える）、4.1（Stop が
      応答中だけ有効）、4.3（Stop のあと `getByRole("alert").filter({ hasText: "The response could not be
      generated." })` が `toHaveCount(0)` で、Send が有効。再生成の側はタスク 6.3）。
    - タスク 6.1 の実装ですでに通る検査は、`chat.tsx` の該当箇所を 1 か所ずつ壊して失敗を確かめ、戻す（PROVE）。
      少なくとも 3.5 と 3.6 が RED で失敗することを確かめる。
  - GREEN: `chat.tsx` の form の submit の処理は「`status` が `ready` か `error` のときだけ `sendMessage` を呼ぶ
    （Enter での送信も同じ。3.6）」。前後の空白を除いて空なら送らない（3.5）。送ったら入力欄を空にする（3.1）。
    Send は「`status` が `ready` か `error` のときだけ有効」。入力欄は常に入力できる。
  - 完了条件: `chat.spec.ts` の上の検査が GREEN（`mise run e2e:all` か `pnpm exec playwright test tests/e2e/chat.spec.ts`）。
    `mise run verify` が緑。
  _Boundary:_ `tests/e2e/helpers/chat-mock.ts`, `tests/e2e/chat.spec.ts`, `src/app/chat.tsx`
  _Depends:_ 6.1
  _Requirements:_ 3.1, 3.3, 3.4, 3.5, 3.6, 3.7, 3.9, 4.1, 4.3, 8.3, 8.5
  _Traces:_ REQ-003, REQ-004, REQ-008, DES-3.6, DES-3.8
- [x] 6.3 (P) 再生成と失敗の表示の E2E を先に書き、Regenerate と定型のエラー文を作る
  - RED: `tests/e2e/chat.spec.ts` に次を足す。定型のエラー文は `getByRole("alert").filter({ hasText: "The response
    could not be generated." })` で探す（`{ name }` で探すと否定の検査が空振りする。plan レビュー r2 M1）。
    - `installStreamingChat`: 5.1（Regenerate は応答中と、利用者のメッセージがないときに無効で、それ以外で有効）、
      5.2（Regenerate で最後のアシスタントのメッセージが一覧から消え、次の要求の本文がそれを含まない。完了・
      Stop・失敗のそれぞれのあと）、5.3（新しいアシスタントのメッセージが取り除いた位置に、断片が届いた分から
      表示される）、6.2（ストリームの `error` の部品で、表示済みの途中までのテキストが残り、エラー文と Regenerate が
      出る）、6.6（エラー文が `alert` の役割で示される）、4.3 の残り（Stop のあと Regenerate が有効）。
    - `routeChat`: 5.4（最初の要求が 500 で失敗したあとの Regenerate は、利用者のメッセージを残して同じ履歴で
      送り直す）、6.1（成功以外の状態コードと、`{ abort: "connectionrefused" }` による接続の失敗の 2 通りで、エラー文と
      Regenerate が出て、Send も有効）、6.3（エラー文が、新しい送信のあとと Regenerate のあとに消える）。
    - Regenerate がまだないので失敗することを確かめる。
  - GREEN: `chat.tsx` に Regenerate（`button`、`"Regenerate"`、`type="button"`、`regenerate()` を呼ぶ。「`status` が
    `ready` か `error` で、履歴に利用者のメッセージが 1 件以上あるときだけ有効」）と、定型のエラー文（`alert`、
    テキスト `"The response could not be generated."`。「`status === "error"` のとき」だけ描き、新しい要求で `status`
    が変わると消える。`error.message` は描かない）を足す。
  - 完了条件: `mise run e2e:all` が全 E2E で緑（`retries: 0` のまま）。`mise run verify` が緑。
  _Boundary:_ `tests/e2e/helpers/chat-mock.ts`, `tests/e2e/chat.spec.ts`, `src/app/chat.tsx`
  _Depends:_ 5.1, 6.2
  _Requirements:_ 4.3, 5.1, 5.2, 5.3, 5.4, 6.1, 6.2, 6.3, 6.6, 8.3, 8.5
  _Traces:_ REQ-004, REQ-005, REQ-006, REQ-008, DES-3.6, DES-3.8

### Implementation Notes

- 6.1: 応答中の表示は `<output aria-live="polite">`（役割 `status`）。Stop は `stop()` を呼び、モックの `wasAborted()` で確かめる（見た目だけの停止は通らない）。`placeholder.smoke.spec.ts` は `chat-streaming.smoke.spec.ts` に置き換えた。コミット `dfd1128`（統合 `33f0e26`）。
- 6.3: Regenerate は `status` が `ready` か `error` で利用者のメッセージがあるときだけ有効。定型のエラー文は `chat.tsx` の定数で、`error.message` は描かない（失敗の本文 `SECRET-FAILURE-DETAIL` が画面に出ないことも検査）。コミット `802d3a3`（統合 `fb2cfc3`）。

---

## 7. Ollama での手動確認

- [x] 7 開発サーバーと Ollama で本物のストリーミングを確かめ、R-5 に記録する
  - ユーザーの環境（Ollama を起動し、allowlist の `ollama` のエントリのモデルを取得済み）と操作が要る。手順を先に
    渡し、出力に残る証拠の行（終了コード、`ollama ps` の出力、画面のスクリーンショットか DOM のテキストなど）を
    一緒に貼ってもらう（段 2 の振り返りの Learnings）。
  - 確かめること:
    - 7.4: `mise run dev` で開き（`http://localhost:3000`）、送信すると応答がテキストの断片が届いた分から表示される。
    - plan の Risks R2（2.1）: 2 ターン目の送信と Regenerate が 400 にならない（Ollama の応答のテキスト部品に
      `providerMetadata` や `citations` が付かない）。
    - plan の Risks R1（4.4）: 生成の途中で Stop を押すと、画面の文字が増えなくなり、Ollama の生成も止まる
      （`ollama ps` か Ollama のログ）。
    - plan の Risks R3: 画面に Tailwind のスタイルが当たっている。
    - 7.5: Ollama を止めた状態で送信すると、定型のエラー文と Regenerate が出る。
    - タスク 3 のあとも `mise run hello` が段 2 と同じ出力を返す（Ollama を起動した状態と止めた状態）。
  - 結果の扱い: R1 が成り立たない（`request.signal` が発火しない）ときは、記録して解説に書き、要件の変更が要るかを
    `/sdd-ship` の前にユーザーと決める。R2 が成り立たない（2 ターン目か再生成が 400）ときは STOP し、受け付けて変換の
    前に捨てるかなどの選択肢をユーザーに示す。決まったことは spec.md の Clarifications に記録する（spec.md はこの
    タスクの境界外なので、ユーザーの合意のうえで別に編集する）。
  - 完了条件: R-5 に手順・結果・確認日があり、7.4、7.5、R1、R2、R3、hello の各行に結果がある。
  _Boundary:_ `specs/003-streaming-ui/research.md`
  _Depends:_ 1.2, 5.2, 6.3
  _Requirements:_ 2.1, 4.4, 7.4, 7.5
  _Traces:_ REQ-002, REQ-004, REQ-007, DES-3.9, DES-3.10

### Implementation Notes

<!-- Empty at generation. Implementer appends 1-3 bullet learnings after
completing this major task. -->

---

## 8. 段 3 の解説

- [x] 8 (P) `docs/stages/3-streaming-ui.md` を「読む → 動かす → 改造する → テストで合格を確かめる」で書く
  - 既存の `tests/unit/docs-structure.test.ts` が 4 節の順序（9.1）と、本文の `tests/` のパスが 1 つ以上あり実在する
    こと（9.6）をすべての解説について検査する（新しいテストは足さない）。RED: 先に 4 節の見出しだけのファイルを
    置き、`pnpm exec vitest run tests/unit/docs-structure.test.ts` が「links only test paths that exist」（`names no
    tests/ path`）で失敗することを確かめる。本文を書いたあとに GREEN。PROVE: 本文のテストのパスの 1 つを実在しない
    名前に変えると失敗することを確かめて戻す。
  - 「読む」（9.2、9.3）: `streamText`、UI message stream、`useChat`（`status` を含む）、Stop と中断の伝わり方、
    再生成、定型のエラー文にする理由の 6 つを説明し、それぞれが `streamChat`（`src/lib/ai/chat.ts`）・チャットルート
    （`src/app/api/chat/route.ts` と `handleChatRequest`）・チャット画面（`src/app/chat.tsx`）のどこに当たるかを示す。
    段 2 の `generateText`（応答の完成を待って返す）と `streamText`（届いた分から返す）の違いを示す。`start-step` を
    取り除く理由（ADR-3）と、要求を境界で一度だけ strict に検証する理由も短く書く。
  - 「動かす」（9.4、7.4、7.5）: Ollama の起動と、allowlist の `ollama` のエントリのモデルの取得（`ollama pull` の
    対象をエントリとして示し、モデル ID の文字列を書かない。9.7）、`mise run dev`、`http://localhost:3000`、送信・
    Stop・再生成で見える内容、Ollama が止まっているときに見える内容、の順に書く。タスク 7 の R-5 の結果（R1 の
    サーバー側の停止を含む）に合わせる。
  - 「改造する」（9.5）: `CHAT_SYSTEM` の書き換えと、表示の書き換えの 2 課題。それぞれ、画面とテストの結果に何が
    起きるか（どのテストが通り続け、どれが落ちるか）を書く。
  - 「テストで合格を確かめる」（9.6）: 合格条件ごとにテストのパスを示す。トークン単位の表示と Stop での中断は
    `tests/e2e/chat-streaming.smoke.spec.ts`（`mise run e2e`）、ストリーミング関数と要求の検証は
    `tests/unit/chat-stream.test.ts`・`tests/unit/chat-request.test.ts`・`tests/unit/chat-roundtrip.test.ts`
    （`mise run test`）、そのほかの画面の振る舞いは `tests/e2e/chat.spec.ts`（`mise run e2e:all`）。
  - 段 3 で扱わない話題（9.8）: 会話の永続化とストリームの再接続（`from-genai-to-agentic-ai` の該当モジュールへの
    リンク）、入力の上限とレート制限（段 8）、ツール（段 5）。兄弟リポジトリの本文は写さない。`ai` を上げるときは
    `@ai-sdk/react` も同じ週次の更新で上げることを書く（ADR-1）。
  - 完了条件: `docs-structure.test.ts` が GREEN。`mise run check:model-ids` が成功。`mise run verify` が緑。
  - 継ぎ目: 「読む」「動かす」／「改造する」「テストで合格を確かめる」「扱わない話題」。
  _Boundary:_ `docs/stages/3-streaming-ui.md`
  _Depends:_ 7
  _Requirements:_ 7.4, 7.5, 9.1, 9.2, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8
  _Traces:_ REQ-007, REQ-009, DES-3.9

### Implementation Notes

- 8: RED は 4 節の見出しだけの段階で `names no tests/ path`、PROVE はテストのパスを `chat-streem.test.ts` に変えると `names tests/ paths that do not exist`。「改造する」の E2E の結果（Stop → Cancel で `@smoke` が落ちる、`Generating…` の変更では `@smoke` は緑で `chat.spec.ts` の 5 件が落ちる）は統合のあとにオーケストレーターが実行して確かめた。コミット `6c17fde`（統合 `983095f`）。

---

## 9. 統治文書の同期

_Boundary:_ `AGENTS.md`, `README.md`, `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
_Depends:_ 7
_Requirements:_ 10.7, 10.8
_Traces:_ REQ-010, DES-3.10

文書のテストは既存の `repo-policy.test.ts`（`AGENTS.md` の検査）と `docs-structure.test.ts`（README の setup 手順）が
受け持つ。新しいテストは足さず、書き換えのあとに緑のままであることを確かめる。名前・件数・状態を変えたら、古い
名前と件数（`placeholder page`、`placeholder.smoke.spec.ts`、「As of stage 2」など）を grep で探して残さない。

- [x] 9.1 (P) `AGENTS.md` と `README.md` を段 3 の状態に合わせる（英語）
  - `AGENTS.md`: "Current state"（段 3 の内容と、ブランチ・PR の状態）、コマンド表（`mise run dev`、
    `mise run e2e:all`）、CI の節（`verify` ジョブが `mise run e2e:all` を実行する）、Architecture の `src/` の記述
    （`chat.ts`、`chat-request.ts`、`ollama.ts`、`route.ts`、`page.tsx`、`chat.tsx`）、「Defined only in」の表への
    `src/lib/ai/ollama.ts` の行（Ollama の接続先とモデルの生成。`chat-contract.test.ts` の走査が守らせる）、E2E の
    モックの記述（`page.route` と、ページの `fetch` を包む仕組み。憲章 1.1.1）、`ai` と `@ai-sdk/react` を同じ更新で
    上げること（ADR-1）。
  - `README.md`: コマンドの表に `mise run dev` と `mise run e2e:all` を足す。setup 手順の節は変えない
    （`docs-structure.test.ts` が検査する）。
  - PROVE: `AGENTS.md` から `node_modules/next/dist/docs/` の記述を一時的に消すと `repo-policy.test.ts` が失敗する
    ことを確かめて戻す（`AGENTS.md` を検査が見ていることの確認）。
  - 完了条件: `repo-policy.test.ts` と `docs-structure.test.ts` が GREEN。gate が緑。
  _Boundary:_ `AGENTS.md`, `README.md`
  _Depends:_ 7
  _Requirements:_ 10.7
  _Traces:_ REQ-010, DES-3.10
- [x] 9.2 (P) steering の 2 ファイルを段 3 の状態に合わせる（日本語）
  - `.sdd/steering/tech.md`: 状態注記と、Stack の AI（`@ai-sdk/react`）と UI（Tailwind CSS v4、
    `@tailwindcss/turbopack`）の行。Testing の規約は `/sdd-remediate` で更新済みなので変えない。
  - `.sdd/steering/structure.md`: 状態注記、`src/` の記述、Single Points of Definition への `ollama.ts` の行、
    Import の規則（段 6 の `model.ts` は `ollama.ts` を呼ぶ）。
  - PROVE: N/A（steering を検査する自動テストはなく、`/sdd-ship` のレビューで実物と照合する）。報告にこの理由を書く。
  - 完了条件: 2 ファイルの記述が実物（`src/` のファイル、`package.json`）と一致する。gate が緑。
  _Boundary:_ `.sdd/steering/tech.md`, `.sdd/steering/structure.md`
  _Depends:_ 7
  _Requirements:_ 10.8
  _Traces:_ REQ-010, DES-3.10

### Implementation Notes

- 9.1: PROVE は `AGENTS.md` の `node_modules/next/dist/docs/` を消すと `repo-policy.test.ts` の「keeps the guidance of the removed block」が失敗。README は既存の本文に合わせて日本語の行で足した（tasks.md の「英語」は AGENTS.md に当たる）。コミット `23a2d0a`（統合 `b1bd981`）。
- 9.2: PROVE は N/A（steering を検査する自動テストはない）。tech.md の Zod の注記（「コードは import しない」）が段 3 の `chat-request.ts` で事実でなくなっていたので合わせて直した。コミット `288a7a3`（統合 `b415239`）。

---

## 10. 最終検証と記録

_Boundary:_ `specs/003-streaming-ui/research.md`, `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `src/lib/ai/ollama.ts`, `src/app/api/chat/route.ts`, `src/app/chat.tsx`, `scripts/hello.ts`, `mise.toml`, `.github/workflows/ci.yml`, `tests/e2e/fixtures.ts`
_Depends:_ 7, 8, 9.1, 9.2
_Requirements:_ 7.7, 8.5, 8.6, 8.8, 8.9, 8.10, 10.6
_Traces:_ REQ-007, REQ-008, REQ-010, DES-3.8, DES-3.10

- [x] 10.1 (P) 合格判定テストの非空虚を確かめ、RED と GREEN の記録をまとめる
  - 手順は `.sdd/patterns/prove-gates-by-breaking-their-value.md`（手順 7 の対照を含む）。コミット済みの状態から
    始め、1 か所ずつ壊して対象のテストが失敗することを確かめ、戻して `git diff` が空であることを確かめる。
  - 壊す対象（少なくとも）: `streamChat`（`start-step` の除去を外す → 2.6、`abortSignal` を渡さない → 4.4・4.5、
    `instructions` を渡さない → 1.3、`toUIMessageStream` の `onError` が `error.message` を返す → 6.4、ログに
    `error.message` を出す → 6.5、履歴の順を変える → 1.2）。`parseChatRequest`（7 段階のそれぞれで、strict を外す・
    `system` の役割を通す・`step-start` を通す・空白のテキストを通す・段階の順を入れ替える）。`route.ts`（モデル ID の
    文字列を書く・`process.env` を読む → 7.1、7.3）。`ollama.ts` と `scripts/hello.ts`（接続先を hello に戻す → 7.2）。
    `mise.toml`（`dev` を `verify` から呼ぶ → 7.7）。`ci.yml`（`mise run e2e:all` を消す → 8.5）。
    `tests/e2e/fixtures.ts`（同じオリジンの `/api/chat` を通す → タスク 2 の自己検査）。`chat.tsx`（Stop を空の処理に
    する → `@smoke`、エラー文を常に描く → 4.3・6.3 の否定の検査、応答中も Send を有効にする → 3.6、Regenerate が
    最後のアシスタントを残す → 5.2）。
  - 対照（通るべき正当な変更で緑のまま）: `CHAT_SYSTEM` の文面を変える、`chat.tsx` の Tailwind のクラスを変える、
    など 2 件以上。
  - R-3 に、壊した箇所・失敗したテスト・失敗のメッセージを表にする（8.10）。R-2 に、各タスクの Implementation Notes
    の RED（失敗のメッセージ）と GREEN（コマンド）をまとめる（8.9）。最初から通ったテストは、その理由と R-3 の行を
    対応させる。
  - 追記（2026-11-29、wave 6 のレビューの F3 を受けた `/sdd-impl 003-streaming-ui 10.1` の再実行）: 境界に
    `tests/fixtures/gate/e2e/unmocked-chat.fixture.ts` と `tests/unit/gate-self-check.test.ts` を足した（配下のパスの要求を
    (f-5) で縛るため。research.md R-3「見つけたこと」4 の「解消」）。この 2 ファイルは 10.1 の変更として残るので、
    下の「作業ツリー」の条件は research.md のほかにこの 2 ファイルの差分を含む。
  - 完了条件: 壊したすべての箇所で対象のテストが失敗し、対照がすべて緑。R-2 と R-3 がある。作業ツリーが
    コミット済みの状態に戻っている（`git status` に research.md の差分だけ）。
  - 継ぎ目: ユニット（`src/lib/ai/`、`route.ts`、`ollama.ts`、`mise.toml`、`ci.yml`）／E2E（`chat.tsx`、`fixtures.ts`）。
  _Boundary:_ `specs/003-streaming-ui/research.md`, `src/lib/ai/chat.ts`, `src/lib/ai/chat-request.ts`, `src/lib/ai/ollama.ts`, `src/app/api/chat/route.ts`, `src/app/chat.tsx`, `scripts/hello.ts`, `mise.toml`, `.github/workflows/ci.yml`, `tests/e2e/fixtures.ts`
  _Depends:_ 7
  _Requirements:_ 8.9, 8.10
  _Traces:_ REQ-008, DES-3.8, DES-3.10
- [x] 10.2 オフラインの verify、全 E2E、作業ツリーを確かめて R-4 に記録する
  - `mise run verify` を、API キーを表す環境変数がない状態で、ネットワークに接続した状態と切った状態の両方で実行し、
    同じ合否になることを確かめる（8.8。段 2 の R-4 と同じ手順。切った状態の証拠の行（`ping` の失敗など）と終了コードを
    ユーザーに貼ってもらう）。
  - `mise run e2e` が `@smoke` をちょうど 2 本実行すること（8.6）、`mise run e2e:all` が全 E2E で緑なこと（8.5）、
    `mise run check:model-ids` が成功すること（10.6）、Ollama に接続しないこと（7.7。タスク 2 のガードと
    `chat-contract.test.ts`）を記録する。
  - 実行時間（NFR）: `@smoke` の 1 本が既定レーンの開発機で 10 秒以内（plan の Risks R4）、段 3 のユニットテストが
    1 件 1 秒以内。各タスクの報告の値と、この実行の値を並べる。
  - `mise run verify` のあとに `git status --porcelain` が空（CI の最後の検査と同じ）。この確認は R-4 を書く**前**に、
    コミット済みの状態で行う。
  - 波 6 のタスク 8・9.1・9.2 の RED と PROVE（タスク 10.1 と同じ波のため R-2 に入らないもの）を R-2 に足す。
  - 完了条件: R-4 に上のすべての結果と確認日がある。`mise run verify` が緑。
  _Boundary:_ `specs/003-streaming-ui/research.md`
  _Depends:_ 8, 9.1, 9.2, 10.1
  _Requirements:_ 7.7, 8.5, 8.6, 8.8, 10.6
  _Traces:_ REQ-007, REQ-008, REQ-010, DES-3.8, DES-3.10

### Implementation Notes

- 10.1: 103 回壊して 95 回で対象のテストが失敗、対照 13 回はすべて緑。緑のままだったのは 5 か所（strict の二重防御、hello のモデル ID は `check:model-ids` が捕まえる、ガードの前方一致、`data:`/`blob:` の除外、効かない壊し方）で、R-3「見つけたこと」に記録。コミット `fc70826`（統合 `fdf773c`）。
- 10.2: 接続した状態と切った状態の `mise run verify` がどちらも終了コード 0（628 件、`@smoke` 2 本）、`mise run e2e:all` 22 件緑、`check:model-ids` 0 件。最初の切断の依頼の実行は `ping` が応答していたので証拠にせず、`ping` が成功すると止まるスクリプトで取り直した。各タスクの報告に実行時間の数値がなかったことを R-4 に記録。R-2 に波 6 のタスク 8・9.1・9.2 を足した。
