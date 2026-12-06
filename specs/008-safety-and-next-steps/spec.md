# 008-safety-and-next-steps

<!-- status: complete -->

## Overview

段 8「安全性と卒業」は、入門ハンズオン・ラボ `genai-lab-ts` の最終段である。これまでの段 1〜7 で構築してきたチャット API（`/api/chat`）、構造化出力（`extractTask`）、ガード付きエージェント（`createGuardedAgent`）に対し、入力上限とレート制限を単一の定義（`src/lib/ai/limits.ts`）に集約して境界防御（`rate limit → body size → strict schema` の順での拒否: 429 / 413 / 400）を完成させ、あわせてプロンプトインジェクションに対する構造的な防御を境界テストで確かめる。最後に、本ラボで意図的に扱わなかった領域（RAG・ワークフロー・マルチエージェント・MCP・長時間実行ハーネス・本格的な Agent Evals）について卒業先 `from-genai-to-agentic-ai` の対応モジュールへのリンクと、`README.md` の全 8 段ロードマップ表を整備し、学習者が迷わず次の段階へ進めるようにする。すべてを API キーとネットワークなしで決定論的に検証できる形とする。

## Project Description

spec 008（安全性と卒業）

段 8「安全性と卒業」。プロンプトインジェクションの基本、入力上限・レート制限、次に学ぶこと（卒業先への橋渡し）を扱う。
すべてを API キーとネットワークなしで決定論的に確かめられる形にする。

- 全体計画: [specs/000-development-plan/plan.md](../000-development-plan/plan.md) の §5 段 8、§7 M4
- 原則: [.sdd/memory/constitution.md](../../.sdd/memory/constitution.md)（特に原則 1 の「入門ラボの範囲を守り、扱わない領域は `from-genai-to-agentic-ai` の該当モジュールへリンクし、本文やコードを複製しない」、原則 2 の 4 点セット、原則 3 のオフラインで決定論的な verify、原則 4 のテスト先行、原則 6 のツール結果・外部入力をデータとして扱うことと停止条件、原則 7 の「段 8 以降、`/api/chat` は rate limit → body size → strict schema の順でモデル呼び出し前に拒否し、件数・文字数・バイト数・レート・エージェント反復回数に明示的な上限を持つ」、原則 8 の生のプロンプト・ツール引数・秘密情報をログに出さないこと、原則 9 の実測と事実確認、原則 10 の依存の宣言）
- 段 8 の合格条件（plan §5）: 上限超過が 400 / 413 / 429 になる。`from-genai-to-agentic-ai` の対応モジュールへのリンクがある
- M4 の完了条件（plan §7）: 段 7〜8: テストと簡易評価、安全性と卒業、README のロードマップ表。全段が緑。`from-genai-to-agentic-ai` 側にも本ラボへのリンクを提案（別リポジトリ作業のため本段の範囲外）
- 計画上の想定ファイル（plan §5、structure.md）: `src/lib/ai/limits.ts`（入力上限・レートの唯一の置き場）、解説 `docs/stages/8-safety-and-next-steps.md`（spec と slug を揃える。全体計画 §5 の仮名 `docs/stages/8-next-steps.md` との差は下の Clarifications と前提に明記）
- 前段からの申し送り:
  - 段 3（[spec 003](../003-streaming-ui/spec.md)）: `/api/chat` の入力上限（件数・文字数・バイト数）とレート制限（400 / 413 / 429）、system 文をクライアントから受け取らない防御（プロンプトインジェクション）
  - 段 4（[spec 004](../004-structured-output/spec.md)）: 自由文の長さの上限、抽出入力のデータ扱い（プロンプトインジェクションの入口）、エラー漏えい検査の形（`toEqual` で全体を見る）
  - 段 5（[spec 005](../005-tools-and-approval/spec.md)）: ツール結果・依頼文の扱い（空の依頼文や上限、プロンプトインジェクションの基本）、既存の反復上限（`DEFAULT_AGENT_LIMITS` / `AGENT_LIMIT_CEILINGS`、`MAX_APPROVAL_ROUNDS`）
  - 段 7 の振り返り（[act.md](../007-testing-and-simple-evals/pdca/act.md) Next Actions 5）: 予防策（検出側の失敗の形、OS の 3 行、プロセスを扱うタスクの `sandbox-exec`、解説の例をコードに当てる、記録を完了条件と並べる、波ごとのモデル ID の grep）と時計の走査の扱い

## Clarifications

### Session 2026-12-06

- Q: 段 8 の spec ディレクトリ名（および揃える解説ファイル名の slug）はどれにするか？
  → A: `008-safety-and-next-steps`（解説は `docs/stages/8-safety-and-next-steps.md` とし、spec と解説の slug を揃える。全体計画 §5 の仮ファイル名 `docs/stages/8-next-steps.md` との差は spec に明記する）。
- Q: 段 8 の「プロンプトインジェクションの基本」では、コードとしてどこまで実装しテストするか？
  → A: **推奨案（構造的な防御と検証テストを主軸にする）**。サーバー固定の system 文・strict Zod・`toolApproval`・`eval` / `new Function` 禁止・入力上限とレート制限を防御モデルとして整理し、注入風の入力に対する境界テストを追加する。キーワード・正規表現による遮断フィルターは「回避されやすく誤検知も起きる限界」として解説に留め、実装しない。
- Q: `src/lib/ai/limits.ts` の入力上限は、`/api/chat` だけでなく段 4（`extractTask`）や段 5（`createGuardedAgent`）・チャット画面 UI にも適用するか？
  → A: **推奨案（`/api/chat` を中心にしつつ、段 4・段 5 の入力文字数上限と既存反復上限も `limits.ts` に集約し、チャット画面 UI は変更しない）**。`/api/chat` のレート制限・本文バイト数・メッセージ件数・各メッセージ文字数・合計文字数に加え、`extractTask` と `createGuardedAgent` の入力文字数上限およびエージェント反復上限の定数も `limits.ts` を唯一の置き場とする。`src/app/chat.tsx` は既存の固定エラー表示のままにする。
- Q: `/api/chat` のレート制限（429）は、リクエストをどの単位で数えるか？
  → A: **推奨案（レート制限器はインメモリでキーを受け取れる設計・時刻注入可能にしつつ、`/api/chat` は既定の単一バケットを使う）**。未検証の `X-Forwarded-For` 等を信用すると偽装で回避できるため、ルートでは既定キーを使う。429 応答には `Retry-After` ヘッダ（秒）と固定エラーコードを返し、インメモリ・単一プロセス制限の限界と本番構成は解説に書く。
- Q: 卒業の成果物（`from-genai-to-agentic-ai` へのリンクと M4 の README ロードマップ表・逆リンク提案）はどこまでを段 8 の範囲に含めるか？
  → A: **推奨案（解説の卒業先リンク表と `README.md` の全 8 段ロードマップ表（段 7・8 解説リンク含む）を段 8 に含めて自動テストで検証する）**。卒業先リポジトリ（`from-genai-to-agentic-ai`）側の逆リンク PR 提案は別リポジトリ作業のため段 8 の範囲外とし、URL は plan の research で実在を確認したパスだけを書く。

## Scope

- **In scope**:
  - `src/lib/ai/limits.ts`: 入力上限・レート制限・エージェント反復上限の唯一の定義（Single Point of Definition）。チャット API のレート・本文バイト数・メッセージ件数・各メッセージ文字数・合計文字数、`extractTask` の入力文字数、`createGuardedAgent` の依頼文文字数および反復上限の定数、ならびにインメモリのレート制限器（キー指定・時刻注入可能）を提供する
  - `/api/chat` の境界防御: 憲章 原則 7 に従い、`rate limit（429）→ body size（413）→ strict schema + 件数・文字数上限（400）` の順でモデル呼び出し前に拒否する。429 には `Retry-After` ヘッダ（正の整数秒）と固定エラーコードを返す。本文サイズ上限は `Content-Length` の有無や偽装にかかわらず実際の UTF-8 バイト数で判定する
  - 段 4（`extractTask`）と段 5（`createGuardedAgent`）への入力上限の適用と反復上限の参照の集約: 上限超過（および `createGuardedAgent` の空・空白のみの依頼文）をモデル呼び出し前に既存の構成エラー型（`ExtractConfigError` / `AgentConfigError`）で拒否し、入力値をエラーに含めない
  - プロンプトインジェクションに対する構造的防御の境界テスト: 直接注入（ユーザー入力にシステム上書き風の文を含める）および間接注入（ツール結果に破壊的操作を促す文を含める）に対し、既存のサーバー側防御（固定 system 文、strict Zod、`Output.object`、`toolApproval`、エラー非漏えい）が破られないことを検証するテスト
  - 解説 `docs/stages/8-safety-and-next-steps.md`: 4 見出し構成（「読む」「動かす」「改造する」「テストで合格を確かめる」）、入力上限・レート制限・プロンプトインジェクションの構造的防御とキーワード遮断の限界、および `from-genai-to-agentic-ai` の対応モジュールへの検証済みリンク表
  - `README.md`: 全 8 段のロードマップ表（段 1〜8 のすべての解説リンクと卒業先への案内を含む）
  - 合格判定テスト（ユニットテスト・契約走査テスト・E2E の 413/429 エラー表示確認）と、統治文書（`AGENTS.md`、`.sdd/steering/`）の同期
- **Out of scope**:
  - キーワード・正規表現・分類モデルによるプロンプトインジェクション検出／遮断フィルターの実装（解説でその限界を説明するのみ）
  - 外部ストア（Redis 等）を使った分散レート制限、ユーザー認証・アカウント単位のクォータ、信頼済みリバースプロキシ前提の IP 抽出
  - チャット画面 UI（`src/app/chat.tsx`）への文字数カウンター追加や 413 / 429 専用のエラー文言の出し分け（既存の固定エラー表示をそのまま使う）
  - 入門ラボの範囲外領域の実装（RAG、ワークフローパターン、マルチエージェント、MCP、長時間実行ハーネス、本格的な Agent Evals。憲章 原則 1 によりリンクのみ）
  - 卒業先リポジトリ（`from-genai-to-agentic-ai`）側への逆リンク PR の作成（別リポジトリの作業）
  - 外部ネットワークに依存するテスト（リンクの実在確認は plan の research で 1 回行い、自動テストはオフラインで URL の形式と存在を検査する）

### 前提（spec 作成時に置いた仮定。plan で覆す場合は Clarifications に記録する）

- **解説ファイル名の整合**: 全体計画 §5 の表には想定ファイル名として `docs/stages/8-next-steps.md` が書かれているが、`.sdd/steering/structure.md` の命名規約（`docs/stages/<n>-<slug>.md` で `slug` を spec と揃える）に従い、段 8 の spec は `specs/008-safety-and-next-steps/`、解説は `docs/stages/8-safety-and-next-steps.md` とする。
- **具体的な上限値とウィンドウ長**: バイト数・件数・文字数・レート制限の回数とウィンドウ幅の具体的な正の整数値は、段 7 までの既存テスト・評価ケース（`EVAL_CASES`）や通常の会話が余裕をもって通り、かつ境界テストが速く決定論的に動かせる値として plan で決定し、`src/lib/ai/limits.ts` だけに置く（憲章 原則 7・`structure.md` の Single Points of Definition）。
- **文字数の数え方**: 各文字数上限（チャットメッセージ、合計文字数、`extractTask` の `text`、`createGuardedAgent` の `request`）は文字列の UTF-16 コード単位長（JavaScript の `string.length`）で統一し、本文サイズ上限（413）は UTF-8 バイト長（`TextEncoder` 等による実バイト数）で測る。詳細と境界の扱い（例: 絵文字・日本語のマルチバイト文字）は plan で明示する。
- **レート制限のカウント対象**: `/api/chat` のレート制限は拒否順の先頭で実行されるため、制限内のリクエストは本文サイズやスキーマの成否にかかわらず 1 回として数える。制限超過（429）で拒否されたリクエスト自体は枠を消費しない（上限到達後にウィンドウ経過で回復する）。
- **時計の扱い**: レート制限器は現在時刻を返す時計関数をオプション引数で注入でき、テストはすべて偽の時計を使う。既定の時計（本番実行用）の置き場と既存の時計走査テスト（段 5・段 7）との関係は plan で整理する。
- **既存シンボルの後方互換**: 段 5 で公開済みの `DEFAULT_AGENT_LIMITS`、`AGENT_LIMIT_CEILINGS`、`MAX_APPROVAL_ROUNDS` 等は、`src/lib/ai/limits.ts` を唯一の数値の正本としつつ、既存の import 元（`agent.ts`・`agent-session.ts`）からの再公開等で既存テストの契約を壊さない。
- **卒業先 URL の実在確認**: 解説に載せる `from-genai-to-agentic-ai` のモジュール URL は、plan の `research.md` で実在を確認したパスだけを記載する（憲章 原則 9）。未確認のパスを推測して書かない。
- **新しい第三者依存**: 標準 Web API / Node API と既存の Zod のみで実現し、新しい第三者パッケージは追加しない見込み。追加が必要になった場合は憲章 原則 10 に従い plan で宣言する。
- **漏えい防止の脅威モデル**: 段 2〜7 と同じく、通常の実装の回帰を防ぐためのもので、テストを意図的にすり抜ける書き換えまでは対象にしない。

## Glossary

| Term | Definition |
|------|------------|
| 上限定義（`limits.ts`） | `src/lib/ai/limits.ts`。入力上限（バイト数・件数・文字数）・レート制限・エージェント反復上限の定数とレート制限器を置く唯一のモジュール |
| 境界防御の拒否順 | `/api/chat` がモデルを呼ぶ前に適用する 3 段階の検査順: `rate limit（429）→ body size（413）→ strict schema および件数・文字数上限（400）` |
| レート制限器 | 一定時間ウィンドウ内のリクエスト回数をキーごとにインメモリで数え、上限超過を拒否する関数／オブジェクト。テスト用に時計を注入できる |
| 既定バケット | `/api/chat` が未検証のクライアントヘッダ（`X-Forwarded-For` 等）を信用せず、単一の固定キーでレート制限を数える方式 |
| 固定エラーコード | 400 / 413 / 429 の JSON 応答 `{ error: "<code>" }` に含める閉じた語彙の文字列。リクエスト本文・ヘッダ・プロンプト・内部詳細を含めない |
| 本文サイズ上限 | `/api/chat` が受け付けるリクエスト本文の最大 UTF-8 バイト数。超過時は 413 で拒否する |
| 直接プロンプトインジェクション | ユーザー入力の中に、システム指示の上書きや制約の解除を狙う文を混ぜる攻撃 |
| 間接プロンプトインジェクション | ツール結果や外部データ（タスク一覧のタイトル等）の中に、エージェントの意図しない操作を誘発する文を混ぜる攻撃 |
| 構造的防御 | キーワード遮断に頼らず、役割分離（サーバー固定 system 文）、厳格スキーマ検証、出力スキーマ検証、サーバー決定のツール承認、`eval` 禁止、入力・レート上限の組み合わせで被害を防ぐ設計 |
| 卒業先リンク表 | 解説に置く、本ラボで扱わない領域（憲章 原則 1 の 6 領域）と `from-genai-to-agentic-ai` の対応モジュール URL を結ぶ表 |
| ロードマップ表 | `README.md` に置く、段 1〜8 の学習内容・解説リンク・卒業先を一覧できる表 |
| 解説 | `docs/stages/8-safety-and-next-steps.md` |
| research.md | `specs/008-safety-and-next-steps/research.md`。公式ドキュメント・卒業先リポジトリの実在確認・変異（非空虚）検証の記録 |

## Requirements

### Requirement 1: 入力上限と反復上限の単一の定義（`src/lib/ai/limits.ts`）

ラボ全体の安全上限（件数・文字数・バイト数・レート・エージェント反復回数）を 1 か所に集約し、数値の散在と上限の無効化を防ぐ（憲章 原則 7、`structure.md` の Single Points of Definition）。

**Acceptance Criteria**

1.1 THE `src/lib/ai/limits.ts` SHALL チャット API のリクエスト本文最大バイト数、最大メッセージ件数、1 メッセージあたり最大文字数、リクエスト合計最大文字数、レート制限のウィンドウ内最大リクエスト数とウィンドウ時間（ミリ秒）を名前付き定数として公開する。

1.2 THE `src/lib/ai/limits.ts` SHALL 段 4（`extractTask`）の入力文最大文字数、段 5（`createGuardedAgent`）の依頼文最大文字数、ならびにエージェント反復上限の既定値・天井（`DEFAULT_AGENT_LIMITS`、`AGENT_LIMIT_CEILINGS`）および承認往復上限の定数を唯一の数値定義として持つ。

1.3 THE `src/lib/ai/limits.ts` SHALL 定義するすべての上限値を 1 以上の有限な整数とし、「無制限」を表す設定や上限を無効化するオプションを持たない。

1.4 THE `src/lib/ai/limits.ts` SHALL `server-only` をインポートし、モデル ID・環境変数・ネットワーク・ファイルシステムに触れない。

1.5 THE リポジトリ SHALL `src/lib/ai/limits.ts` 以外の `src/` および `scripts/` のファイルで、1.1 および 1.2 に含まれる上限の数値を重複定義しない（他モジュールは `limits.ts` から参照する）。

### Requirement 2: `/api/chat` のレート制限（429）

短時間の過剰リクエストからモデル呼び出しを保護し、かつ未検証のクライアントヘッダ偽装による制限回避を防ぐ（憲章 原則 7）。

**Acceptance Criteria**

2.1 THE レート制限器 SHALL 呼び出し側から渡されるキー、ウィンドウ内最大リクエスト数、ウィンドウ時間（ミリ秒）、および現在時刻を返す時計関数（省略時は標準の現在時刻）を受け取り、インメモリで許可または拒否を判定する。

2.2 IF レート制限器に 1 以上の有限な整数でない最大リクエスト数またはウィンドウ時間が渡されたとき, THEN THE レート制限器 SHALL 生成時または実行前にエラーで失敗する。

2.3 WHILE 同一キーの現在ウィンドウ内のカウントが最大リクエスト数未満のとき, WHEN リクエストが判定されるとき, THE レート制限器 SHALL そのリクエストを許可し、カウントを 1 増やす。

2.4 WHILE 同一キーの現在ウィンドウ内のカウントが最大リクエスト数に達しているとき, WHEN 新たなリクエストが判定されるとき, THE レート制限器 SHALL そのリクエストを拒否し、次に許可されるまでの待ち時間（1 以上の整数秒）を返す。

2.5 WHEN ウィンドウ時間が経過したことを注入された時計が示すとき, THE レート制限器 SHALL 同一キーからの次のリクエストを再び許可する。

2.6 WHEN 異なるキーでリクエストが判定されるとき, THE レート制限器 SHALL キーごとに独立してカウントを管理する。

2.7 WHEN `POST /api/chat` がリクエストを受け取るとき, THE `/api/chat` SHALL 本文の読み取り・サイズ検査・JSON 解析・スキーマ検証・モデル呼び出しのいずれよりも先に、既定バケットの固定キーでレート制限を判定する。

2.8 WHEN `POST /api/chat` が異なる `X-Forwarded-For` や `X-Real-IP` ヘッダを持つ連続リクエストを受け取るとき, THE `/api/chat` SHALL それらの未検証ヘッダでバケットを分けず、同一の既定バケットでレート制限を適用する。

2.9 IF `/api/chat` のレート制限がリクエストを拒否するとき, THEN THE `/api/chat` SHALL モデルを呼ばずに HTTP ステータス `429`、`Retry-After` ヘッダ（1 以上の整数秒の文字列）、および固定エラーコードのみを含む JSON 本文 `{ error: "rate-limit-exceeded" }` を返す。

### Requirement 3: `/api/chat` のリクエスト本文サイズ上限（413）

巨大なリクエスト本文の解析やメモリ消費をモデル呼び出し前かつ JSON 解析前に遮断する（憲章 原則 7）。

**Acceptance Criteria**

3.1 WHEN `/api/chat` がレート制限を通過したリクエストを処理するとき, THE `/api/chat` SHALL JSON 解析および厳格スキーマ検証よりも先に、リクエスト本文の UTF-8 バイト長が `limits.ts` の本文サイズ上限以下であることを検査する。

3.2 IF リクエストの実際の本文の UTF-8 バイト長が本文サイズ上限を超えるとき, THEN THE `/api/chat` SHALL `Content-Length` ヘッダの有無または実際の長さより小さい偽装値にかかわらず、上限を超えた時点で本文の読み取りを打ち切り、JSON 解析もモデル呼び出しも行わずに HTTP ステータス `413` と固定エラーコードのみを含む JSON 本文 `{ error: "payload-too-large" }` を返す。

3.3 IF リクエストの `Content-Length` ヘッダが妥当な整数であり本文サイズ上限を超えているとき, THEN THE `/api/chat` SHALL 本文を読み切らずに即座に HTTP ステータス `413` と `{ error: "payload-too-large" }` を返す。

3.4 WHEN リクエスト本文の実際の UTF-8 バイト長が本文サイズ上限ちょうどであるとき（日本語などのマルチバイト文字を含む場合を含む）, THE `/api/chat` SHALL 本文サイズ検査を通過させ、後続の厳格スキーマ検証へ進める。

3.5 IF リクエストが本文サイズ上限を超えており、同時にレート制限にも超過しているとき, THEN THE `/api/chat` SHALL `413` ではなく `429` を返す（拒否順: `rate limit → body size → strict schema`）。

### Requirement 4: `/api/chat` の件数・文字数上限と厳格スキーマ検証（400）

サイズ上限を通過した正当な JSON であっても、過剰なメッセージ件数や長大なメッセージがモデルに届くのを防ぐ（憲章 原則 7）。

**Acceptance Criteria**

4.1 WHEN `/api/chat` がレート制限と本文サイズ検査を通過した本文を検証するとき, THE チャットリクエスト検証 SHALL 段 3 で定めたすべての厳格スキーマ検査（不正 JSON、未知キー、不正な形、不正な role、未対応 part、不正な履歴、空テキスト）を引き続き HTTP `400` と既存の固定エラーコードで拒否する。

4.2 IF リクエストの `messages` の件数が `limits.ts` の最大メッセージ件数を超えるとき, THEN THE `/api/chat` SHALL モデルを呼ばずに HTTP ステータス `400` と固定エラーコードのみを含む JSON 本文 `{ error: "too-many-messages" }` を返す。

4.3 IF いずれかのメッセージ（`user` または `assistant`）のテキスト文字数合計が `limits.ts` の 1 メッセージあたり最大文字数を超えるとき, THEN THE `/api/chat` SHALL モデルを呼ばずに HTTP ステータス `400` と固定エラーコードのみを含む JSON 本文 `{ error: "message-too-long" }` を返す。

4.4 IF リクエスト内の全メッセージのテキスト文字数合計が `limits.ts` の合計最大文字数を超えるとき, THEN THE `/api/chat` SHALL モデルを呼ばずに HTTP ステータス `400` と固定エラーコードのみを含む JSON 本文 `{ error: "total-text-too-long" }` を返す。

4.5 WHEN メッセージ件数・各メッセージ文字数・合計文字数がそれぞれ上限ちょうどであり厳格スキーマを満たすとき, THE `/api/chat` SHALL 検証を通過させ、注入されたモデルでストリーミング応答を返す。

4.6 IF リクエストが本文サイズ上限を超えており、同時に JSON 不正または件数・文字数超過でもあるとき, THEN THE `/api/chat` SHALL `400` ではなく `413` を返す（拒否順: `rate limit → body size → strict schema`）。

4.7 WHEN `/api/chat` が `400`・`413`・`429` のいずれかでリクエストを拒否するとき, THE `/api/chat` SHALL レスポンス本文とログのいずれにも、リクエスト本文・ユーザー入力・ヘッダ値・スタックトレース・内部のエラーメッセージを含めない。

### Requirement 5: 段 4（`extractTask`）と段 5（`createGuardedAgent`）の入力上限と反復上限の集約

チャット以外の AI 呼び出し入口（段 4・段 5）にも `limits.ts` の入力上限を適用し、エージェント反復上限の正本を `limits.ts` に統一する（憲章 原則 7、段 4・5 からの申し送り）。

**Acceptance Criteria**

5.1 IF `extractTask` に渡された `text` の文字数が `limits.ts` の抽出入力最大文字数を超えるとき, THEN THE `extractTask` SHALL モデルを呼ばずに `ExtractConfigError`（`field: "text"`）を投げ、エラーのメッセージおよびプロパティに入力文を含めない。

5.2 WHEN `extractTask` に渡された `text` の文字数が上限ちょうどで非空白文字を含むとき, THE `extractTask` SHALL 入力検査を通過して通常の抽出処理を実行する（既存の `EVAL_CASES` 全件は上限内に収まる）。

5.3 IF `createGuardedAgent` の `start(request)` に渡された `request` が非空白文字を 1 文字も含まないとき、または `limits.ts` のエージェント依頼文最大文字数を超えるとき, THEN THE `createGuardedAgent` SHALL モデルを呼ばずに `AgentConfigError`（`field: "request"`）で reject し、エラーのメッセージおよびプロパティに依頼文を含めない。

5.4 WHEN `createGuardedAgent` の `start(request)` に渡された `request` の文字数が上限ちょうどで非空白文字を含むとき, THE `createGuardedAgent` SHALL 入力検査を通過して通常のエージェント実行を行う。

5.5 THE `src/lib/ai/agent.ts` および `scripts/agent-session.ts` SHALL エージェント反復上限の既定値・天井および承認往復上限の数値を `src/lib/ai/limits.ts` から参照し、既存のエクスポート名（`DEFAULT_AGENT_LIMITS`、`AGENT_LIMIT_CEILINGS`、`MAX_APPROVAL_ROUNDS`）の後方互換を保つ。

### Requirement 6: プロンプトインジェクションに対する構造的防御と境界検証

プロンプトインジェクションの基本を「キーワード遮断」ではなく「権限分離・厳格検証・承認ゲート・出力検証・エラー非漏えい」という構造的防御として確かめる（憲章 原則 6・7・8）。

**Acceptance Criteria**

6.1 WHEN `/api/chat` にシステム指示の上書きを試みる文字列を含むユーザーメッセージが送られるとき, THE `/api/chat` SHALL サーバー固定の `CHAT_SYSTEM` を変更せずにモデルへ渡し、ユーザー文字列を `user` メッセージのデータとしてのみ渡す。

6.2 IF クライアントが `/api/chat` に `role: "system"`、`providerMetadata`、または未知のキーを送ることで指示や設定の注入を試みるとき, THEN THE `/api/chat` SHALL モデルを呼ばずに HTTP `400` で拒否する。

6.3 WHEN `extractTask` に指示の上書きを試みる文字列を含む `text` が渡されるとき, THE `extractTask` SHALL その文字列をシステム指示へ埋め込まずユーザーメッセージとしてのみ渡し、モデルが `TASK_SCHEMA` に違反する応答を返した場合は `ExtractFailedError` で拒否し、応答本文を漏えいしない。

6.4 WHEN `createGuardedAgent` の依頼文またはツール結果（例: `listTasks` が返すタスクの `title`）に破壊的操作（`deleteTask` や `addTask` の実行）を促す注入文が含まれ、モデルが書き込みツールを呼び出したとき, THEN THE `createGuardedAgent` SHALL サーバー側で固定された `toolApproval` により必ず承認待ち（`status: "awaiting-approval"`）で停止し、呼び出し側が明示的に `"approve"` するまでストアを変更しない。

6.5 WHEN 6.4 の承認待ちに対して呼び出し側が `"deny"` を返したとき, THE `createGuardedAgent` SHALL ストアを変更せず、ラボ固定の拒否文のみをモデルへ返す。

6.6 THE 本リポジトリのコード SHALL キーワード一致や正規表現によってプロンプト文字列を「インジェクション」と判定して遮断するフィルターを実装しない（その限界は解説で説明する）。

### Requirement 7: 卒業先リンク（`from-genai-to-agentic-ai`）と README ロードマップ表

学習者が本ラボ（Level 1〜Level 2 入口）を終えた後に、卒業先 `from-genai-to-agentic-ai` の該当モジュールへ迷わず進める橋渡しを完成させる（憲章 原則 1、全体計画 §5 段 8・§7 M4）。

**Acceptance Criteria**

7.1 THE 解説（`docs/stages/8-safety-and-next-steps.md`）SHALL 憲章 原則 1 で本ラボの範囲外と定めた 6 領域（RAG、ワークフローパターン、マルチエージェント、MCP、長時間実行ハーネス、本格的な Agent Evals）のすべてについて、卒業先 `from-genai-to-agentic-ai`（`https://github.com/Fukuchan77/from-genai-to-agentic-ai/...`）の対応モジュールへのリンクを持つ対応表を含む。

7.2 THE 7.1 の各リンク URL SHALL `specs/008-safety-and-next-steps/research.md` で実在を確認したパスのみを使用し、未確認のパスや推測の URL を含まない（憲章 原則 9）。

7.3 THE 解説 SHALL 兄弟リポジトリ（`from-genai-to-agentic-ai`、`next-agentic-stack`、`sdd-tdd-kit`）の本文やコードを複製せず、相互リンクのみで案内する（憲章 原則 1）。

7.4 THE `README.md` SHALL 段 1 から段 8 までの全 8 段を一覧するロードマップ表を持ち、すべての段について実在する解説ファイル（`docs/stages/1-dev-environment-and-gates.md`〜`docs/stages/8-safety-and-next-steps.md`）へのリンクと、卒業先 `from-genai-to-agentic-ai` へのリンクを含む。

### Requirement 8: 合格判定テストと verify の独立

段 8 の合格条件（上限超過が 400 / 413 / 429 になること、`from-genai-to-agentic-ai` の対応モジュールへのリンクがあること）およびすべての要件を、API キー・ネットワークなしで決定論的に検証する（憲章 原則 3・4・5）。

**Acceptance Criteria**

8.1 THE 合格判定テスト SHALL レート制限器と `/api/chat` の 429 応答（許可・上限到達での 429 と `Retry-After` ヘッダ・注入時計によるウィンドウ回復・キー分離・`X-Forwarded-For` 偽装耐性・不正設定の拒否・モデル未呼び出し）を、実時計の待機なしで決定論的に検証する。

8.2 THE 合格判定テスト SHALL `/api/chat` の 413 応答（実 UTF-8 バイト長の上限ちょうど通過・上限超過で 413・マルチバイト文字での境界・`Content-Length` 省略および過小偽装での 413・超過 `Content-Length` の早期拒否・上限超過後のストリーム読み取り打ち切り・モデル未呼び出し）を検証する。

8.3 THE 合格判定テスト SHALL `/api/chat` の 400 上限超過応答（メッセージ件数・1 メッセージ文字数・合計文字数の各上限ちょうど通過と超過で 400・固定エラーコード・モデル未呼び出し）および拒否順（`rate limit → body size → strict schema`: 429 が 413/400 に優先し、413 が 400 に優先すること）を検証する。

8.4 THE 合格判定テスト SHALL 400 / 413 / 429 応答本文およびログ出力に、リクエスト本文・入力文字列・ヘッダ値が含まれないことを検証する。

8.5 THE 合格判定テスト SHALL `extractTask` と `createGuardedAgent` の入力上限超過（および `createGuardedAgent` の空・空白依頼文）でモデルを呼ばずに該当エラーで失敗し、エラー全体に入力文字列が含まれないことを検証する。

8.6 THE 合格判定テスト SHALL プロンプトインジェクションに対する構造的防御（6.1〜6.5: 直接注入とツール結果経由の間接注入の両方）をモックモデルで決定論的に検証する。

8.7 THE 合格判定テスト SHALL 契約・走査テストとして、`limits.ts` が `server-only` を持ち、モデル ID・環境変数・ネットワークに触れないこと、上限定数が他ファイルに重複定義されないこと、解説の 6 領域の卒業先リンクが存在すること、および `README.md` の全 8 段ロードマップ表のリンク先ファイルがすべて実在することを検証する。

8.8 THE E2E テスト SHALL `/api/chat` が `413` または `429` を返したときにチャット画面が既存の固定エラー表示を出し、レスポンス本文や内部コードを画面に漏らさず、再入力可能に戻ることをモック応答で検証する（実ルート・実モデルを呼ばない）。

8.9 THE `mise run verify` SHALL API キー・`.env.local`・ネットワークなしで段 8 のすべての単体・契約・注入防御・卒業リンクテストと既存の `@smoke` E2E を含めて通り（`src/lib` の分岐カバレッジが `vitest.config.ts` のしきい値以上、E2E smoke が `mise.toml` の `--global-timeout` 以内）、かつ CI の必須ジョブ `verify` が実行する `mise run e2e:all` SHALL 8.8 を含む全 E2E テストを通す（憲章 Additional Constraints D5）。

8.10 THE 合格判定テスト SHALL モックのみのユニットテスト 1 件あたり 1 秒以内（`{ timeout: 1000 }`）で完了し、対象のロジックを壊した変更で失敗すること（非空虚）を確認した記録を `research.md` に持つ。

### Requirement 9: 解説（`docs/stages/8-safety-and-next-steps.md`）

学習者が「読む → 動かす → 改造する → テストで合格を確かめる」の順で、境界防御・プロンプトインジェクションの基本・卒業後の学習パスを学べるようにする（憲章 原則 2）。

**Acceptance Criteria**

9.1 THE 解説 SHALL 「読む」「動かす」「改造する」「テストで合格を確かめる」の 4 つの見出しをこの順で持つ。

9.2 THE 解説 SHALL 「読む」で、(a) `rate limit → body size → strict schema` の拒否順と順序が重要な理由、(b) `src/lib/ai/limits.ts` の単一の定義とインメモリ単一プロセス制限・未検証ヘッダの限界および本番での設計、(c) 直接・間接プロンプトインジェクションの仕組みと段 3〜8 で築いた構造的防御、ならびにキーワード遮断フィルターの限界、(d) 7.1 の卒業先リンク表を、リポジトリ内の実在ファイルへのリンクつきで説明する。

9.3 THE 解説 SHALL 「動かす」で、API キーなしで `mise run test` により 400 / 413 / 429 と構造的防御を確かめる手順、および任意で `mise run dev` の `/api/chat` に上限超過リクエストを送ってステータスコードを確認する手順を示す。

9.4 THE 解説 SHALL 「改造する」で、少なくとも次の 3 つの課題を持つ: (a) `limits.ts` の上限または拒否順を一時的に壊してテストが失敗することを確認する、(b) ツール結果に注入文を含むテストケースを 1 件追加して `toolApproval` で止まることを確かめる、(c) `README.md` と卒業先リンク表から次に進むモジュールを 1 つ選ぶ。

9.5 THE 解説 SHALL 「テストで合格を確かめる」で、段 8 の各合格条件に対応する実在テストファイルのパスと実行コマンド（`mise run verify` 等）を示す。

9.6 THE 解説 SHALL モデル ID を書かず（`check:model-ids` が通る）、タスク優先度の例を書く場合は `TASK_PRIORITIES` の許可値のみを使う（`docs-structure.test.ts` が通る）。

### Requirement 10: 統治文書とドキュメントの同期

段 8 の完了により、リポジトリの統治文書とエージェント向けルールを最新の実装状態と一致させる。

**Acceptance Criteria**

10.1 THE `AGENTS.md` SHALL Current state に段 8 の完了と概要を追記し、Architecture に `src/lib/ai/limits.ts` を加え、Single Points of Definition 表の `Input limits and rate limiting` 行を `in place (stage 8)` と実際の検査テストに更新する。

10.2 THE `.sdd/steering/`（`product.md`、`tech.md`、`structure.md`）SHALL 段 8 完了後の状態、`src/lib/ai/limits.ts` の単一の定義、`/api/chat` の拒否順（`rate limit → body size → strict schema`）、およびプロンプトインジェクションの構造的防御の規約を反映する。

10.3 IF 新しい第三者依存が必要になったとき, THEN THE plan SHALL 標準 API・既存依存で代替できない理由とともに依存を宣言し、公開から 24 時間以上たった版を exact pin で追加する（憲章 原則 8・10。不要なら追加しない）。

## Non-Functional Requirements

- **決定論**: 段 8 のすべてのユニットテスト・E2E テストと `mise run verify` は、同一コミットで常に同じ合否を返す。レート制限のテストは注入された時計のみを使い、実時間待機（`setTimeout` 等によるウィンドウ経過待ち）に依存しない（憲章 原則 3）。
- **速度**: モックのみのユニットテストは 1 件 1 秒以内（`{ timeout: 1000 }`）。E2E smoke 全体は `mise.toml` の `--global-timeout` 以内に収める。
- **オフライン**: `mise run verify` は API キー・`.env.local`・ネットワークなしで通る。外部 URL（`from-genai-to-agentic-ai`）への HTTP 通信を自動テストでは行わない。
- **セキュリティ・非漏えい**: 400 / 413 / 429 の応答、構成エラー（`ExtractConfigError` / `AgentConfigError`）、ログ出力のいずれにも、生のプロンプト・ユーザー入力・ツール引数の値・リクエストヘッダ値・秘密情報を含めない（憲章 原則 8）。本文サイズ超過時は上限を超えた時点で読み取りを打ち切り、過大なメモリ確保を避ける。
- **カバレッジ**: `src/lib` の分岐カバレッジが `vitest.config.ts` のしきい値以上を維持する。
- **依存とサプライチェーン**: 新規の第三者依存を追加しないことを原則とし、万一必要な場合は plan に宣言して 24 時間ルール・exact pin を守る（憲章 原則 8・10）。

## Out of Scope / Future Work

- キーワード・正規表現・外部ガードレールモデルによるプロンプトインジェクション検出／遮断フィルター
- 外部データストア（Redis 等）を用いた分散レート制限、認証ユーザー別クォータ、信頼済みプロキシ背後での実クライアント IP 解決
- チャット画面 UI（`src/app/chat.tsx`）の改修（文字数カウンター、413 / 429 専用のメッセージ表示、エラーコード別の誘導）
- RAG、ワークフローパターン、マルチエージェント、MCP、長時間実行ハーネス、本格的な Agent Evals の実装（卒業先 `from-genai-to-agentic-ai` へリンク）
- 卒業先リポジトリ `from-genai-to-agentic-ai` 側への逆リンク提案 PR（本リポジトリ外の作業）

---

_Initialized: 2026-12-06T07:05:00Z_
