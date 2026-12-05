HEAD: c774375ade7b4f3daaa4a36e9381da46351abd94

## Critique
### [LOW] R-1 を 4.7 の手動証拠として記録しているが、Ollama 失敗時の案内を実行していない
**Location**: specs/006-provider-abstraction/traceability.md:18  
**Issue**: T-8.1 の記録は成功時の provider/model 表示だけを確認しており、Ollama のモデル呼び出し失敗時に既存の案内を表示するという 4.7 を裏付けません。  
**Evidence**: traceability は `T-8.1: ... (default ... print the provider and model on Ollama, 4.5/4.7)` としますが、spec 4.7 は「`WHILE プロバイダが ollama のとき ... Ollama の起動、モデルの取得 ... を表示する`」です（`specs/006-provider-abstraction/spec.md:253-254`）。R-1 の Steps 1–3 と 6 はすべて正常な Ollama 呼び出しであり、接続・404 等の失敗と案内を発生させる手順はありません（`specs/006-provider-abstraction/research.md:295-306`）。  
**Confidence**: high  
**Proof**: `specs/006-provider-abstraction/research.md` の R-1 Steps 1–9 と `spec.md` の 4.7 を比較し、Ollama 呼び出し失敗を誘発して案内を検証するステップが存在しないことを確認する。  
**Fix**: task 8.1 の `_Requirements:_` と T-8.1 の説明から 4.7 を外し、R-1 は 4.4・4.5 の手動証拠として記録する。4.7 を手動で確認したい場合は、Ollama 接続失敗またはモデル未取得を安全に再現し、既存の起動・`ollama pull` 案内を確認する手順を別途追加する。  

## Verdict
APPROVE_WITH_NOTES
## Adjudication

| Finding | Decision | Evidence |
| --- | --- | --- |
| [LOW] R-1 recorded as manual evidence for 4.7 without exercising the Ollama failure help | stands (LOW), fixed | R-1 steps 1–3 and 6 are successful Ollama calls only; no step induces a connection or 404 failure. traceability.md REQ-004 now cites R-1 for 4.4/4.5 only and leaves 4.7 with T-4.2–T-4.4 (`model-choice.test.ts`, `agent-session.test.ts`). Task 8.1's `_Requirements:_` line is left unchanged (a tasks.md edit is out of the ship's mechanical scope) |

Caller verdict: APPROVE_WITH_NOTES (no CRITICAL or HIGH finding).
