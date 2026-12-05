HEAD: 1a9050cf43273ac7771a8320afadcac918025bcd

## Critique
指摘なし。`vi.mock("@/lib/ai/ollama", { spy: true })` は実装を維持しつつ呼び出しを記録するため、既存の provider 名・JSON Schema の検査も実際の Ollama モデルを対象にします。`@/lib/ai/ollama` と `model.ts` の `./ollama.ts` はともに同じ `src/lib/ai/ollama.ts` に解決されます。追加の検査は `createOllamaModel()` への変異を検出し、元の LOW finding を閉じています。`ollama.ts` 側で引数を既定 ID に置き換える変異は、現在 `AllowedModelId<"ollama">` が唯一の `OLLAMA_MODEL_ID` だけを許容するため、現時点では等価とする adjudication は妥当です。

## Verdict
APPROVE