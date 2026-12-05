HEAD: 1a9050cf43273ac7771a8320afadcac918025bcd

## Critique
### [LOW] Traceability claims the Ollama-entry isolation requirement is already tested
**Location**: `specs/006-provider-abstraction/traceability.md:18`  
**Issue**: The record attributes Requirement 4.3 to Task 2.1 even though production entry points still call `createOllamaModel()` directly.  
**Evidence**: The record says `T-2.1: model.test.ts (Ollama branch passes the validated ID, 4.3)`, but Requirement 4.3 requires that `ollama.ts` “shall [be] called only from the model-selection function” and “not directly from entry points” (`specs/006-provider-abstraction/spec.md:242`). The current chat route still has `return handleChatRequest(request, createOllamaModel());` at `src/app/api/chat/route.ts:8`; the three scripts also retain direct calls.  
**Confidence**: high  
**Proof**: Run `grep -R -n --include='*.ts' 'createOllamaModel' src scripts` and confirm direct calls remain outside `src/lib/ai/model.ts`.  
**Fix**: In the traceability row, describe the Task 2.1 spy test as the factory-argument/C2 coverage only; do not label it as 4.3 coverage. Add the 4.3 claim only after the route and scripts are migrated in their later-wave tasks and their direct imports/calls are removed.

### [LOW] Traceability claims full 7.8 coverage before the required scans exist
**Location**: `specs/006-provider-abstraction/traceability.md:21`  
**Issue**: The record says Task 2.1’s tests cover 7.8, but this wave implements only 5.1’s `server-only` check, while the required 5.2 and 5.3 repository scans are explicitly deferred to unfinished Task 2.3.  
**Evidence**: Requirement 7.8 requires tests for “5.1 …, 5.2・5.3（走査）” within `mise run verify` (`specs/006-provider-abstraction/spec.md:327`). The traceability row says ``model.test.ts`, `model-contract.test.ts` (7.1 to 7.5, 7.8)`, whereas Task 2.3 is still unchecked and owns `5.2, 5.3, 6.3, 7.8` (`specs/006-provider-abstraction/tasks.md:240`, `specs/006-provider-abstraction/tasks.md:263`).  
**Confidence**: high  
**Proof**: Run `grep -n -A 24 '2.3 (P)' specs/006-provider-abstraction/tasks.md` and inspect `tests/unit/model-contract.test.ts`; it currently contains the 5.1 server-only check, but not Task 2.3’s fixture-backed environment-read and provider-construction scans.  
**Fix**: Change the row to state that Task 2.1 covers 7.8 only insofar as it covers 5.1, and defer full 7.8 coverage to Task 2.3. Update it to claim 7.8 without qualification only once the scans and fixtures land.

## Verdict
REQUEST_CHANGES
## Adjudication

| Finding | Decision | Evidence |
|---------|----------|----------|
| [LOW] Traceability claims 4.3 is already tested | stands, fixed (mechanical, tracking record) | `grep -rn 'createOllamaModel(' src scripts` still lists `src/app/api/chat/route.ts` and the three scripts. The REQ-004 cell now says the T-2.1 spy test covers plan C2 only, and that 4.3 is covered once T-4.1, T-4.3 and T-4.4 remove the direct calls. |
| [LOW] Traceability claims full 7.8 before the scans exist | stands, fixed (mechanical, tracking record) | T-2.3 (unchecked) owns the 5.2/5.3 scans. The REQ-007 cell now says T-2.1 covers 7.8 only through the 5.1 check. |

Caller verdict: APPROVE_WITH_NOTES — no CRITICAL/HIGH; both LOWs were record wording and are fixed. No code or test changed.
