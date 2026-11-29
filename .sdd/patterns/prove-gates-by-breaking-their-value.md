---
name: prove-gates-by-breaking-their-value
description: ゲートやテストが本当に効くことを、対象の値を変えて失敗を確かめる（PROVE）手順。空虚なテストを見つける方法。
metadata:
  type: project
---

# 値を変えて PROVE する（非空虚の確認）

- **Problem**: テストが通っても、そのテストがゲートの違反を捕まえているとは限らない。`getByRole(..., { name })` の部分一致、遮断しなくても失敗する外部通信、走査対象の外に置いたファイル、formatter に変えられた Edit の `old_string` など、「壊しても緑のまま」のテストが実装中に 3 件見つかった。
- **Solution**: 受け入れテストごとに、対象の検査またはロジックを**値を変えて壊し**、そのテストが失敗することを確かめてから戻す。壊す前にコピーを取り、戻したあと `diff` で一致を確かめる。
- **Implementation**:
  1. 壊す対象を 1 つ決める（例: `strict: true` → `false`、`exact: true` を外す、`--redact` を外す）。
  2. 壊す前に `cp <file> <file>.pre-prove`（リポジトリ外に置くのが望ましい）。
  3. 値そのものを変える（`true` → `false`、ルール `"error"` → `"off"`）。整形で空白が変わる行の文字列置換は避ける。
  4. テストを実行し、**該当するテストだけが失敗**し、失敗の出力がその理由であることを読む。
  5. 戻す。Edit で戻し、`diff` で戻した内容が壊す前のコピーと一致することを確かめる。
  6. 「壊したのに緑」なら、そのテストは空虚。テストを直し、直したテストをもう一度 PROVE する。
  7. 逆向きの対照も取る。**通るべき正当な変更**（ローカル変数の改名、解説どおりの書き換え）を入れて、テストが緑のままであることを確かめる。厳しすぎる検査は、こちらでしか見つからない。
  8. 壊しても緑のままの箇所（生き残り）は、1 つずつ次のどれかに分けて記録する。(a) テストを足して閉じる。(b) 等価な変異、または別の検査が捕まえる二重の防御。理由と、捕まえる検査の名前を書く。(c) ADR や設計が主張する性質を、どのテストも縛っていない → タスクを完了にする前にユーザーに上げる。
  9. 壊し方は、実装の行より先に**主張**から選ぶ。テスト名と受け入れ基準の文から主張の語（「コメントの中も」「エラーの全体に」「どの順でも」）を書き出し、語ごとに「それだけを破る変異」を 1 つ作る。実装の行から選ぶ変異（`if` を外す、比較を変える）は、実装が扱う場合しか壊さないので、実装もテストも見落とした場合を捕まえられない。

  ```bash
  # 例: 型検査の対照を壊す（値を変える）
  cp tsconfig.json /tmp/tsconfig.pre-prove.json
  # Edit で "strict": true -> "strict": false
  pnpm exec vitest run tests/unit/static-analysis.test.ts   # 該当ケースだけ失敗を確認
  # Edit で戻す
  diff tsconfig.json /tmp/tsconfig.pre-prove.json && echo same
  ```

- **Benefits**: 空虚なテストを、マージの前に見つけられる。ゲートを「実際に効く」と言える根拠になる（憲章 原則 4、spec 9.7）。
- **Evidence**: 001-dev-environment-and-gates の R-10 と各 do.md タスク。例: 4.1 で `exact: true` を足すまで、見出しを変えても通った。4.3 では `route.abort` → `route.fallback` で、`.invalid` の DNS 失敗が同じ結果になり、ローカルサーバーの `hits === 0` 検査に直した。5.2 では ignore 済みファイルを走査対象外のディレクトリに置いていたため、別の理由で通っていた。
- **Evidence（002-llm-call-basics）**: `callModel` の 26 か所と、`hello.ts` の `explain()` の回避 32 通りで、すべて失敗した（`specs/002-llm-call-basics/research.md` R-3）。対照（`detail` の改名、解説どおりのプロバイダ差し替え）は通った。この対照で、5・6 回目に足した import の規則が解説と衝突していると分かった。`/sdd-ship` の Codex は、PROVE を通ったあとのテストにも空虚な箇所（`String(error.cause)`）を見つけた。PROVE は、自分で選んだ壊し方の範囲でしか効かない。
- **Evidence（003-streaming-ui）**: 103 回壊して 95 回失敗、対照 13 回は緑（`specs/003-streaming-ui/research.md` R-3）。生き残り 5 か所のうち、`strict` の二重の防御（P2b、P2c）と hello のモデル ID（`check:model-ids` が捕まえる）は (b)。ガードの前方一致（F3）は (c) で、ADR-11 が主張していたのにテストがなかった。ユーザーの判断で自己検査 (f-5) を足した。手順 8 は、この分類を完了条件に書いていなかったため wave 6 が NO-GO になったことから足した（[[003-streaming-ui-2026-11-29]]）。
- **Evidence（004-structured-output）**: タスク 8.1 で 114 回壊して 110 回失敗（`specs/004-structured-output/research.md` R-3）。手順 8 を完了条件に書いたので、生き残りは最初から (a) 3 件（単語の境界 P1・P1b・P1c、fixture の 2 行で閉じた）、(b) 4 件、(c) 0 件に分かれ、段 3 のような差し戻しは無かった。一方、wave 1（テスト名は「コメントの中も」なのに fixture にコメントが無い）と wave 2（4.4 がメッセージしか見ない）は、実装の行から壊し方を選んだため生き残りに気づかず、どちらもレビューが見つけて NO-GO になった。手順 9 はここから足した（[[004-structured-output-2026-11-29]]）。漏えいの検査の壊し方は [[leak-check-inspects-the-whole-error]] にある。
- **Caveats**: 壊す編集が**効いていない**のに「失敗しなかった」と読むのが、最も起きやすい誤り。3.1 と 4.3 では、formatter が `old_string` を変えて Edit が失敗し、壊れていない状態の緑を証拠と読みかけた。Edit が成功したと報告されたか、`diff` で差分が出たかを必ず確かめる。
- Related: [[001-dev-environment-and-gates-2026-11-27]]
