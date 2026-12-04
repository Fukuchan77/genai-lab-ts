---
name: leak-check-inspects-the-whole-error
description: エラーに秘密（自由文、設定、生の応答）を出さないことを確かめるテストで、メッセージだけでなく cause と util.inspect の全体を目印の文字列で検査する手順。
metadata:
  type: project
---

# 漏えいの検査は、エラーの全体を見る

- **Problem**: 「エラーに自由文を出さない」のテストを、`error.message` に目印が入らないことだけで書きがちである。実装が値を
  `cause` や別のプロパティ、入れ子のエラー、`Map` に写すと、メッセージは綺麗なまま漏れる。段 4 の wave 2 で、設定を
  `cause` に写す変異が 4.4 のテストを緑のまま通った（`.sdd/reviews/004-structured-output-wave2-review.md`）。
- **Solution**: 不正な入力ごとに一意の目印を入れ、(1) 設計が `cause` を持たないと決めているなら `cause` が `undefined`
  であること、(2) `util.inspect` で隠れた値・シンボル・getter まで展開した全体に目印が無いこと、の 2 つを確かめる。
- **Implementation**:
  1. 目印は、他の値に偶然入らない文字列にする（`TEXT_MARKER` など）。漏れてはいけない入力（自由文、system 文の各行、
     余分なキー、値）ごとに用意する。
  2. 失敗する入力ごとに、目印を**別の項目に**入れる。不正な項目そのものが目印を持てないとき（空白だけの `text`）は、
     ほかの項目の行で目印を運ぶ。
  3. `inspect(error, { depth: null, showHidden: true, getters: true })` に目印が無いことを確かめる。`JSON.stringify` と
     自前のプロパティ名の列挙は、`Map`・入れ子の `Error`・シンボルのキー・列挙されないプロパティを見逃す。
  4. PROVE は、写す先を変えて壊す: `cause`、ふつうのプロパティ、`Map`、入れ子の `Error`、`Error` の配列、シンボルのキー、
     列挙されないプロパティ、getter。どれでもテストが失敗することを確かめる（[[prove-gates-by-breaking-their-value]]）。

  ```ts
  import { inspect } from "node:util";

  const error = await expectConfigRejected({ ...CONFIG, referenceDate: "2026-02-30" }, "referenceDate");
  expect(error.cause, "cause of the referenceDate error").toBeUndefined();
  // inspect with hidden, symbol and getter values reaches what JSON.stringify skips.
  const everything = inspect(error, { depth: null, showHidden: true, getters: true });
  expect(everything, "the inspected referenceDate error").not.toContain(TEXT_MARKER);
  ```

- **Benefits**: 漏れる経路を 1 つずつ数え上げなくても、ふつうの実装の回帰（SDK のエラーを `cause` に付ける、設定を
  デバッグ用に載せる）をまとめて捕まえられる。同じ形を、設定のエラー（4.4）とスキーマ違反のエラー（3.6）の両方に使えた。
- **Evidence**: 段 4 のタスク 2.2 の修正（`specs/004-structured-output/pdca/do.md`「Task 2.2 fix」、コミット `a0f78e6`）。
  10 の変異がすべて失敗した。最初の版（自前のプロパティ名 + `JSON.stringify`）は `Map`・入れ子の `Error`・シンボルの
  3 つを見逃し、再レビュー（`.sdd/reviews/004-structured-output-2.2-fix-review.md`）で `inspect` に変えた。
  `tests/unit/extract-task.test.ts` の 4.4 と 3.6 のテストがこの形である。
- **Evidence（005-tools-and-approval）**: 停止の結果（例外でなく値）にも使った（10.8）。wave 5 の Codex が、`retries-exhausted` の結果を漏えいの検査が見ていない MEDIUM を指摘し、結果全体の `toEqual` と目印に直した。`failure` に `cause` を足す変異で 3 件が失敗する（`specs/005-tools-and-approval/pdca/do.md` wave 5）。エラーでなく結果のオブジェクトを返す設計では、`inspect` より「許した項目だけを持つ」ことを `toEqual` で縛るほうが直接的。
- **Caveats**:
  - 目印で探す形なので、目印を持てない値（空白だけの `text`）の漏れは原理的に見えない。この限界は (b) として記録する
    （段 4 の R-3 の V5f）。
  - `getters: true` は getter を実行する。テストの対象のエラーにだけ使う。
  - 脅威の範囲は「通常の実装の回帰」で、検査を意図的にすり抜ける書き換えまでは対象にしない（段 4 の tasks.md「脅威の範囲」）。
- Related: [[prove-gates-by-breaking-their-value]] [[004-structured-output-2026-11-29]] [[002-llm-call-basics-2026-11-28]]
