# What to take from Cline, Kilo Code and Roo Code (November 2026)

*A one-day code study for 0.6.9 (master plan §13, M1). Written 14 Nov 2026. Read-only: no source file in this repo was changed.*

**The question.** Which mechanisms from Cline (Apache-2.0), Kilo Code (MIT) and Roo Code (Apache-2.0, archived) should we adapt, aimed at the weaknesses we measured in §11.6 (#4, #5, #6, #7) and the items in §6 and §13.1?

**How it was done.** Each project was shallow-cloned into its own folder in the session scratchpad. The clones were only read. Nothing from them was run, built or installed. Our side was read on branch `v0.6.9` (HEAD `d29980d` plus the uncommitted work in the tree); line numbers below are from that working tree.

| Project | Commit read | Date of that commit | Licence | Copyright line in its LICENSE |
|---|---|---|---|---|
| Cline (current) | [`72b3d71`](https://github.com/cline/cline/tree/72b3d7140553a733242126e51a7c2e87efe75c64) | 13 Nov 2026 | Apache-2.0 | Copyright 2026 Cline Bot Inc. |
| Cline v3.89.2 (last release with the old engine) | [`e1bdeef`](https://github.com/cline/cline/tree/e1bdeeff68e95734901c7a4b3a31753bae54a634) | 11 Jun 2026 | Apache-2.0 | Copyright 2026 Cline Bot Inc. |
| Roo Code | [`b867ec9`](https://github.com/RooCodeInc/Roo-Code/tree/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16) | 15 May 2026 (archived) | Apache-2.0 | Copyright 2025 Roo Code, Inc. |
| Kilo Code | [`85eb887`](https://github.com/Kilo-Org/kilocode/tree/85eb887a7560f452211bcd382eafe8cb2f8df497) | 13 Nov 2026 | MIT | Copyright (c) 2026 Kilo Code; Copyright (c) 2025 opencode |

None of the three has a NOTICE file at these commits (checked with `git ls-files`).

---

## 1. The ranked list

Ranked by expected value for free, weaker models: how often the problem happens, how many tokens and steps it costs, and how small the change is.

| Rank | Row | Our weakness | What to take | Mostly from | Size | Copy or adapt |
|---|---|---|---|---|---|---|
| **1** | Edits that fail to match | #5: 2–11 "old_string not found" a run; 12 refused saves in run 5; ~2 steps (40–50K tokens) per miss | Several edit blocks in one call, each found on its own (order does not matter), partial success reported per block; two more safe matching rules (collapsed whitespace, first/last-line anchor); `start_line` as a search hint | Cline v3, Roo, Kilo | small–medium (~200 lines) | Adapt the idea |
| **2** | Context growth | #4: 12.9–14.8K a step on fresh builds, 26.4–29.0K on later turns; §6 #1 cache misses | Change old messages only at batch events and remember the change, so the start of the prompt stays byte-for-byte the same; prune the kept turn on a follow-up; add the files read (with outlines) to the fold note | Cline v3, Kilo, Roo | medium (~150 lines) | Adapt the idea |
| **3** | Rate limits | #6: 32–53 model switches a run on own keys; 6 min of "every model is cooling down" | Wait on the same model for a short limit, switch on the second; tell a daily cap from a per-minute window; read Google's `RetryInfo`; later, pace requests per provider | Cline, Roo, Kilo | small (~80 lines) | Adapt the idea |
| **4** | Text tool calls | #7: "@@ apply theCALL_TOOL name=…", lone "_ARG", garbled replies | Recover Cline-style XML calls for known tools; when broken markup is dropped, tell the model once instead of staying silent; repair tool-name case | Cline v3, Roo, Kilo | small (~70 lines) | Adapt the idea |
| **5** | Checkpoints | §5 #3 restore choices; #2 "Changes" from the checkpoint diff | "Restore files and chat" as a second choice; "Compare" before restoring; later, restore only the files the agent changed | Cline v3, Roo, Kilo | small–medium | Adapt the idea |
| **6** | Rules and modes | People switching bring their rules | Also read `.clinerules`, `.cline/rules/`, `.roo/rules/`, `.kilocode/rules/`, `.kilo/rules/`, `.cursor/rules/`, `.windsurfrules`, with one token cap; Cline's `paths:` conditions | Cline, Roo, Kilo | small (~100 lines) | Conventions only (not code) |

Why this order:
- **Edits first.** It happens in every run, the cost per miss is known (about 2 steps), and the change is local to one file.
- **Context second.** It doubles every step after the first turn, and it decides whether provider caches work at all. On Groq, cached tokens do not count toward the rate limit (§6 #1), so it also eases row 3.
- **Rate limits third.** Very costly when it happens (the worst runs, 2.7M tokens), but only on people's own keys; the shared pool had 0 switches.
- **Text calls fourth.** Rarer, but a trust problem, and cheap to fix.
- **Checkpoints and rules** mostly help trust and switching, not tokens.

**Every adoption is our own code written from the idea.** None needs a copied file. That keeps their weight and bugs out (§13.2) and keeps the licence work to notices and headers.

---

## 2. What changed in the three projects since the plan was written

These change where the mechanisms live, and one changes the licence plan.

1. **Cline moved its extension onto a new SDK.** At `72b3d71` the old SEARCH/REPLACE engine (`diff.ts`), the XML tool-call parser and the old context manager are gone. Edits now go through an exact-match `editor` tool or a Codex-style `apply_patch`, and tools are native calls only. The old engine is in the last v3 release, **v3.89.2** (11 Jun 2026), which is why that tag was cloned too. The "+10% edit success" in §6 #7 refers to that old engine.
2. **Roo Code is archived (15 May 2026)** and had already moved to native tool calls only. It now rejects XML tool markup with an explicit error.
3. **Kilo Code is now built on OpenCode (MIT).** The code that was forked from Roo and Cline is gone. Its LICENSE carries two copyright lines: Kilo Code and opencode. Its edit tool says at the top that its matching approaches are "sourced from" Cline's diff-edit evals and from Google's gemini-cli ([edit.ts L1-4](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/tool/edit.ts#L1-L4)). So code copied from that file would bring three licences with it. Another reason to adapt, not copy.

The §13 table in the master plan ("Kilo Code: forked from Roo Code and Cline") is now out of date for the current Kilo code.

---

## 3. The rows in detail

Each row has: (a) their mechanism, (b) ours today, (c) the smallest adoption, (d) the licence duty, (e) the expected effect and how to measure it.

### Rank 1. Edits that fail to match

**(a) Their mechanism**

- **Cline v3.89.2.** `replace_in_file` takes many SEARCH/REPLACE blocks in one call. Each block is found in three tiers: exact text from the last match onward; then line by line with each line trimmed ([diff.ts L51-101](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/assistant-message/diff.ts#L51-L101)); then, for 3+ lines, a "block anchor": first and last lines equal after trimming, same line count ([L132-178](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/assistant-message/diff.ts#L132-L178)). As a last resort it searches the whole file again from the start, so a block written out of order still applies ([L349-387](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/assistant-message/diff.ts#L349-L387)). On failure it reverts the file, sends the whole file back, and suggests fewer blocks, then `write_to_file` after 3 failures ([responses.ts L300-304](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/prompts/responses.ts#L300-L304)).
- **Cline now.** The `editor` tool is exact and unique only ([editor.ts L162-192](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/tools/executors/editor.ts#L162-L192)), but it returns the changed lines with their numbers ([L77-139](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/tools/executors/editor.ts#L77-L139)). Models whose id contains "gpt" or "codex" get `apply_patch` instead ([model-tool-routing.ts L60-75](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/tools/model-tool-routing.ts#L60-L75)). Its context search has four tiers: exact, trailing spaces trimmed, fully trimmed, then Levenshtein similarity ≥ 0.66, after turning curly quotes and long dashes into plain ones ([apply-patch-parser.ts L58-82, L347-430](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/tools/executors/apply-patch-parser.ts#L347-L430)).
- **Roo.** `apply_diff` takes many blocks; each may carry a `:start_line:` hint. Blocks are sorted by that line, and a running offset tracks lines added or removed ([multi-search-replace.ts L305-318](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/diff/strategies/multi-search-replace.ts#L305-L318)). With a hint it tries the exact spot first, then searches 40 lines either side, middle-out ([L377-407](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/diff/strategies/multi-search-replace.ts#L377-L407), [L37-71](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/diff/strategies/multi-search-replace.ts#L37-L71)). Similarity is 1 − Levenshtein/length after normalising quotes and collapsing every run of whitespace ([text-normalization.ts L48-73](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/utils/text-normalization.ts#L48-L73)). The default threshold is 1.0, so in practice only whitespace and quote differences pass. The replacement is re-indented relative to the matched lines ([L462-506](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/diff/strategies/multi-search-replace.ts#L462-L506)). Blocks that match are kept even when others fail; the result says which failed ([ApplyDiffTool.ts L234-255](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/tools/ApplyDiffTool.ts#L234-L255)).
- **Kilo.** One old/new string per call, but nine matching rules in order: exact, line-trimmed, block anchor (middle lines Levenshtein ≥ 0.65), whitespace-normalised, indentation-flexible, escape-normalised, trimmed boundary, context-aware, multi-occurrence ([edit.ts L271-670](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/tool/edit.ts#L271-L670)). Each candidate must be unique. A guard refuses a match that is much bigger than the old string ([L709-763](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/tool/edit.ts#L709-L763)). `apply_patch` is used only for GPT-5-class models, explicitly not gpt-4 or gpt-oss ([kilocode/tool/registry.ts L74-83](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/kilocode/tool/registry.ts#L74-L83)).

**(b) Ours today**

- `edit_file` takes one `old_string`/`new_string` per call, or a line range (`packages/core/src/tools/edit.ts:20-40`).
- Matching: exact; then pasted line numbers are stripped (`edit.ts:74-82`, `248-254`); then `looseMatch` tries trailing spaces, quote and dash style, and the same indentation shift on every line, and only applies when exactly one place fits (`edit.ts:272-316`).
- A miss explains the nearest whitespace-equal block, or where the first line matches, with numbered lines (`edit.ts:318-348`).
- Line-range edits are refused when an earlier edit moved the lines (`edit.ts:155-214`).
- Success returns the changed region with fresh line numbers (`edit.ts:124`, `351-356`). This already covers half of §11.6 #5's add-on.
- Read-before-write and "changed on disk since you read it" (`tools/common.ts:15-42`).
- **Missing:** several blocks in one call; a first/last-line anchor; collapsed-whitespace matching; `start_line` used as a search hint.

**(c) Smallest adoption** (all in `packages/core/src/tools/edit.ts`)

1. **An `edits` array.** `edits: [{ old_string, new_string, start_line? }]`. Each block is found on its own in the *original* text, so order does not matter. Overlapping blocks are refused. Apply the blocks that match; report each failed block with its nearest text (today's `notFound`). This is Cline's out-of-order fallback plus Roo's per-block result. New `prepareMultiEdit()` beside `prepareEdit()`; the schema in `editFileTool`.
2. **Two more rules in `looseMatch()`**, still "exactly one place or nothing":
   - lines equal after collapsing all whitespace (Roo's `normalizeString`, Kilo's whitespace rule);
   - for 3+ lines: first and last lines equal after trimming, same line count, and the middle lines at least about 0.65 similar (Cline v3's anchor plus Kilo's similarity check).
   - Add Kilo's guard: refuse when the matched span is far bigger than `old_string`.
3. **`start_line` as a hint.** Today `start_line` with `old_string` means "check these lines" and fails if they differ (`edit.ts:179-186`). Instead, when they differ, look for `old_string` within 40 lines of `start_line` and apply if exactly one place fits (Roo).

Not now: `apply_patch` per model. Most free models we route to are gpt-oss, Llama, Qwen or Gemini Flash. Kilo keeps gpt-oss on the normal edit tool; Cline's "gpt" match would also catch gpt-oss. Revisit when a GPT-5-class model is free.

**(d) Licence duty**

- Written from the idea, nothing is legally owed. Under our §13.2 rule we still credit: a header in `edit.ts` ("Matching ideas adapted from cline/cline v3.89.2 `diff.ts` and RooCodeInc/Roo-Code `multi-search-replace.ts` (Apache-2.0); changed: own implementation, exactly-one-place rule, …") and both projects in `THIRD_PARTY_NOTICES.md`.
- Do **not** copy Kilo's replacers. They would bring the MIT notice (Kilo Code + opencode), Cline's Apache notice (their stated source) and gemini-cli's licence (not studied here).

**(e) Expected effect and how to measure**

- Estimate: if the new rules rescue half of the misses, that is 1–5 fewer steps and about 45–250K fewer tokens a run (2–11 misses at ~45K each). Multi-block calls also cut steps when a model changes several places in one file.
- Measure on the release check: `edit_file` errors by kind ("not found", "appears N times", "lines moved"), rescues by rule, steps and tokens per scenario.
- Guard: count rescued edits followed by a failed build or an undo in the next two steps. Any wrong-place edit is a stop sign.
- Unit tests: use the 12 refused saves from run 5 and the misses in runs 3 and 8 as fixtures.

---

### Rank 2. Context growth

**(a) Their mechanism**

- **Cline v3.89.2.** Old messages change only when the last request reached the limit (the window minus 27–40K; [context-window-utils.ts L10-35](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/context/context-management/context-window-utils.ts#L10-L35)). Then it first replaces older copies of files read again with a short notice. If that saves less than 30%, it drops half (or three quarters) of the messages after the first user–assistant pair ([ContextManager.ts L227-297, L299-342, L626-657](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/context/context-management/ContextManager.ts#L227-L342)). Each change is saved with a timestamp and replayed the same way on every later request ([L44-53](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/context/context-management/ContextManager.ts#L44-L53)). **So between two such events the start of the prompt is byte-for-byte the same.**
- **Cline now.** Compaction at 90% of usable input, down to 70%, keeping the newest ~20K tokens ([compaction-shared.ts L15-37](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/context/compaction-shared.ts#L15-L37)). The summary has fixed parts (Goal, State, Highlights, Next, Files). The Files part is built by code from the tool calls, and the previous summary is passed in ([L694-727](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/extensions/context/compaction-shared.ts#L694-L727)).
- **Roo.** It condenses at a set share of the window, or when over 90% minus the output reserve ([context-management/index.ts L24, L243-370](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/context-management/index.ts#L243-L370)). After condensing, the summary is the only message the model sees, plus: active workflows, the outlines (signatures) of files it read, up to 50K characters, and environment details ([condense/index.ts L395-480](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/condense/index.ts#L395-L480)). Old messages are tagged, not deleted, so a checkpoint rewind still works. The fallback hides half of the messages after the first ([L65-100](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/context-management/index.ts#L65-L100)).
- **Kilo.** Pruning walks back from the end, protects the newest 40K tokens of tool output and the last two turns, and acts only when it can free at least 20K. Pruned outputs become "[Old tool result content cleared]", and that mark is stored and never undone ([compaction.ts L40-45, L302-370](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/compaction.ts#L302-L370)). Cache markers go on the first two system messages and the last two messages ([provider/transform.ts L411-413](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/provider/transform.ts#L411-L413)).

What each keeps fixed at the start of the prompt:

| | Kept fixed |
|---|---|
| Cline v3 | System prompt and the first user–assistant pair, always. Everything else changes only at the limit. |
| Roo | System prompt and the first message; after a condense, the summary. |
| Kilo | Two system messages, and everything up to the last prune mark. |
| **Ours** | System prompt only, in practice (see below). |

**(b) Ours today**

- The system prompt is built once a session and never edited (`packages/core/src/agent/prompt.ts:1-6`). Good.
- Every request goes through `requestView` (`agent/view.ts:61-136`, called at `agent/agent.ts:498`). Its cuts depend on each step's **age**: results are 8K while in the last 2 steps, then 4K or 2K (`view.ts:129-133`); write bodies become "[N characters omitted]" after 2 steps (`view.ts:91-107`); notes shrink after 3 steps (`view.ts:111-115`); a read becomes "Outdated" as soon as the file is read again (`view.ts:125-127`). **So older messages change on almost every step**, and a provider's prefix cache covers little beyond the system prompt. This is the cache break named in §6 #1.
- `microCompact` is already batched (`agent.ts:938-951`, `MASK_AGAIN_AFTER` 9K at `agent.ts:196`). That part matches Cline and Kilo.
- On a new turn, earlier turns fold into one note above 20K (`agent.ts:359-379`, `context.ts:165-176`). A follow-up keeps the last turn whole (`keepTurns` 1). That is most of the 2× on later turns.
- The fold note and summary are built by code (`context.ts:119-156`), like Cline's Files list. Good.

**(c) Smallest adoption**

1. **Cut on arrival, change only at batch events.** Give `requestView` a small state: the cuts already made (by tool-call id or message index). A new oversized result is cut when it first arrives; that changes nothing earlier in the prompt. Age-based cuts, "Outdated" reads and note shortening are applied **only when the batch rule fires** (the same `grown` test as `microCompact`), and are remembered after that. Files: `agent/view.ts` (add a `ViewState`), `agent/agent.ts:498` and `938-951`. This is Cline's saved context updates and Kilo's stored "cleared" mark.
2. **Prune the kept turn on a follow-up.** In `foldEarlierTurns` (`context.ts:165`) add `pruneTurn(messages, protectTokens)`: keep every call and every error line, keep the newest ~8–12K tokens of tool output (smaller than Kilo's 40K, for free quotas), blank older outputs to one line. Call it from `agent.ts:363` when `keepTurns` is 1.
3. **Files read, with outlines, in the fold note.** In `turnsDigest` (`context.ts:119-156`) add "Files read: path (outline…)" using the outline `read_file` already builds, capped at about 1.5K tokens. This is Roo's folded file context, cut down for free quotas.

**(d) Licence duty**

Ideas only; no code is needed from any of them. If `pruneTurn` follows Kilo's loop closely, add an MIT credit (Kilo Code and opencode); if the outline note follows Roo's `foldedFileContext.ts` closely, an Apache header.

**(e) Expected effect and how to measure**

- Target: later-turn steps within about 20% of fresh-build steps, that is about 13–15K saved a step after turn 1 (from the audit's 26.4–29.0K vs 12.9–14.8K).
- Cache: the share of `cached_tokens` in input tokens should rise on providers that report it. On Groq that also means fewer rate-limit hits.
- Measure: tokens per step split by turn number; cached share per step; re-reads per run (a prune that is too hard shows up as extra reads); scenario pass rate unchanged.

---

### Rank 3. Rate limits on a provider

**(a) Their mechanism**

- **Cline v3.89.2.** Two layers, both on the same model. The provider call retries a 429 up to 3 times. It honours `retry-after`, `x-ratelimit-reset` or `ratelimit-reset` (seconds or a Unix time), else waits 1 s then 2 s, capped at 10 s ([core/api/retry.ts L10-88](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/api/retry.ts#L10-L88)). The task then retries a failed request 3 times at 2, 4 and 8 s. It skips auth, credit, spend-limit and quota-exceeded errors. After that it asks the person, with a Retry button ([task/index.ts L2101-2199](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/task/index.ts#L2101-L2199)). It never switches model.
- **Cline now.** The AI SDK retries request-start errors with `retry-after`-aware backoff. The agent loop adds up to 3 retries of a turn for transient errors (1 s doubling, 15 s cap), and never stacks them on the SDK's own retries ([agent-runtime.ts L76-91](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/agents/src/agent-runtime.ts#L76-L91), [error-classification.ts L425-460](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/llms/src/providers/error-classification.ts#L425-L460)).
- **Roo.** Optional pacing: `rateLimitSeconds`, a minimum gap between any two requests, shown as a countdown ([Task.ts L3848-3870](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/task/Task.ts#L3848-L3870)). On failure it waits the larger of 5 s × 2^attempt (capped at 600 s) and the pacing gap. For a 429 from Google it uses `RetryInfo.retryDelay` + 1 s ([L4268-4330](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/task/Task.ts#L4268-L4330)). With auto-approve on, it retries with no limit on attempts ([L4217-4235](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/task/Task.ts#L4217-L4235)). One model per profile; no switching.
- **Kilo.** Up to 5 retries, 2 s doubling with 25% jitter. It honours `retry-after-ms` and `retry-after` (seconds or a date) without a cap, and caps waits at 30 s when there is no header ([session/retry.ts L26-83](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/retry.ts#L26-L83)). It treats provider texts like "rate limit", "resource exhausted" or "try again later" as retryable even without a 429 ([L33-41](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/retry.ts#L33-L41)). It **refuses to retry a free daily usage limit**: "retrying the same capped model is futile" ([L106-109](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/retry.ts#L106-L109)).

All three agree: wait on the same model for a short window; honour the provider's own wait; treat a daily cap differently; show the wait.

**(b) Ours today** (`packages/core/src/providers/router.ts`, `errors.ts`)

- A 429 while another model is ready: switch at once and cool the model for the larger of `retry-after` and 15 s × 2^streak (`router.ts:441-448`, `501-510`).
- Waiting in place happens only when no other model can answer (`router.ts:503-506`).
- A task sticks to the model that answered last while it can answer (`router.ts:23-26`, `323`). Good.
- `retry-after`, `x-ratelimit-reset*` and "try again in" text are read (`errors.ts:77-102`).
- Every 429 or `RESOURCE_EXHAUSTED` is one kind, `rate_limit` (`errors.ts:115-116`). **A per-minute window and a daily quota look the same.**
- Cooling models that need more than 90 s are skipped (`router.ts:364-372`).

**(c) Smallest adoption**

1. **Stay on a short limit.** In `attempt()` (`router.ts:501-510`): when `retryAfter` is 20 s or less (or unknown, on the model's first 429 in this step), wait in place on the same model **even if another could answer**, once. Switch on the second 429. This is the plan's "set aside a model after 2 rate limits". The wait shows in the pause card.
2. **A scope on rate-limit errors: `minute` or `day`.** Set it in `errorFromResponse` (`errors.ts:134-162`) from the body: Gemini's `QuotaFailure` quota ids containing "PerDay", Groq's "per day (TPD)" or "(RPD)", OpenRouter's "free-models-per-day". A `day` scope parks that model for that key until the reset time, or for some hours, and is never waited for in place (Kilo; Cline's quota-exceeded skip). Change `rateLimitCooldown()` (`router.ts:442`).
3. **Read Google's `RetryInfo.retryDelay`** from the error body into `retryAfterMs` (Roo). `errors.ts:150-160`.
4. **Later, pacing per provider.** An `rpm` per preset in `providers/presets.ts`, and the router waits the rest of the gap (60/rpm seconds per key) before a call, so the 429 does not happen (Roo's `rateLimitSeconds`).

**(d) Licence duty**

Ideas only. If the `RetryInfo` parsing follows Roo's lines closely, add an Apache header naming Roo.

**(e) Expected effect and how to measure**

- Run 5 had 32 switches across 12 models; 0.6.8 full-stack had 53 switches and 6 minutes of cooling. Target: under 10 switches a run on own keys, and no retries of a daily cap.
- Fewer switches also keep caches warm (rank 2) and keep one model reading one history.
- Measure: switches per run (count of `model` events with a new ref), total waiting time, 429s by scope, tokens per run on the own-key scenarios. Watch that the time to the first answer does not grow: each in-place wait is capped at 20 s.

---

### Rank 4. Tool calls from models without native tool calling

**(a) Their mechanism**

- **Cline v3.89.2.** Native calls were used only for a "next-gen" list of providers and model families ([model-utils.ts L9-28, L197-212, L243-252](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/utils/model-utils.ts#L197-L252)). Groq, Cerebras, Ollama and LM Studio were not on it, so they used an XML format written in the system prompt: `<tool_name><param>value</param></tool_name>`. The parser knows only registered tool and parameter names, so other tags stay text ([parse-assistant-message.ts L28](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/assistant-message/parse-assistant-message.ts#L28)). For file content it looks for the **last** closing tag, so code that contains the tag still parses ([L105-123](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/assistant-message/parse-assistant-message.ts#L105-L123)). An unclosed block is marked partial and not run. Only one tool runs per message; later ones get a short refusal ([responses.ts L306-307](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/prompts/responses.ts#L306-L307)). A missing parameter or no tool call gets an error plus a short format reminder ([L33-48, L368-382](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/prompts/responses.ts#L33-L48)). A mistake counter hands over to the person at its limit.
- **Cline now and Roo:** native calls only. Roo answers leftover XML markup with a plain error: "XML tool calls are no longer supported. Remove any XML tool markup … and use native tool calling instead" ([presentAssistantMessage.ts L301](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/assistant-message/presentAssistantMessage.ts#L301)). An unknown tool gets "Unknown tool … use one of the available tools" (L877).
- **Kilo:** it repairs a tool name that differs only by case or spaces; otherwise the original error goes back to the model ([session/llm.ts L421-432](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/llm.ts#L421-L432)).

**(b) Ours today**

- Native tool calls first. If a reply has none, `extractTextToolCalls` recovers `<tool_call>{json}</tool_call>`, `<function=name>{json}</function>` and a bare JSON object, for known tool names only (`packages/core/src/agent/textcalls.ts:14-50`, used at `agent/agent.ts:561-567`).
- Then `cleanModelText` drops lines that look like broken call markup outside code fences, and strips "@@CALL…" and "[TOOL_CALLS]" markers (`util/text.ts:52-82`).
- **A dropped line is silent.** The model is not told why nothing happened. A nudge fires only if the text announces an action (`agent.ts:581-599`).
- Cline-style XML calls (`<read_file><path>…</path></read_file>`) are not recovered.

**(c) Smallest adoption**

1. **Recover Cline-style XML calls** in `extractTextToolCalls` (`textcalls.ts`): the outer tag must be a known tool and the inner tags that tool's parameter names (pass the schemas, not only the names). Use the last closing tag for bulky parameters (`content`, `new_string`, `old_string`). Unclosed: do not run. Many open models were tuned on Cline transcripts and write this format. About 50 lines.
2. **Say it, do not drop it.** When `cleanModelText` removed broken markup and no call was found, add one system note: "Your reply had tool-call text instead of a tool call. Call the tool through the tool interface." It counts against `MAX_NUDGES`. Files: `util/text.ts` (return a flag) and `agent.ts:561-599`.
3. **Name repair** in `cleanToolName` (`providers/openai.ts`): trim and lower-case before the lookup, if not already done (Kilo).

Do not make XML our main format: it lengthens the prompt on every step, and all three projects moved away from it.

**(d) Licence duty**

A tag format is not code. If the parser is written closely after Cline's `parseAssistantMessageV2`, add an Apache header naming Cline.

**(e) Expected effect and how to measure**

- Fewer garbled replies and fewer steps lost when a model "calls" in plain text (§11.6 #7).
- Measure per run: recovered text calls by format, dropped broken-markup lines, the new markup note, and any final reply that still holds raw markup (grep the transcripts).
- Unit tests: use raw replies from runs 9 and 11 as fixtures.

---

### Rank 5. Checkpoints

**(a) Their mechanism**

- **Cline v3.89.2.** A shadow git outside the project. A commit after each reply's tools finish ([task/index.ts L3207-3208](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/core/task/index.ts#L3207-L3208)). Restore offers three choices: the chat only, the files only, or both ([checkpoints/index.ts L238-300, L652-740](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/integrations/checkpoints/index.ts#L652-L740)). Restoring the chat also undoes the context-management changes made after that point. A chat-only restore warns the model about files edited after it. "Compare" opens a multi-file diff, from the checkpoint or since the last completed task ([L391](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/integrations/checkpoints/index.ts#L391)). The file restore is `git reset --hard` with no snapshot of the present first ([CheckpointTracker.ts L336-365](https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/apps/vscode/src/integrations/checkpoints/CheckpointTracker.ts#L336-L365)).
- **Cline now.** Checkpoints are stash objects in the person's own git. A restore is a transaction: it captures the work tree, untracked files included, under a private ref, and rolls back on failure. `restoreMessages` (on by default) rewinds the chat too ([session/checkpoint-restore.ts L44-160, L271-300](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/core/src/session/checkpoint-restore.ts#L44-L160)).
- **Roo.** A shadow git. A checkpoint before the first file-changing tool of each reply, and when the person sends a message ([presentAssistantMessage.ts L652-700, L957](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/assistant-message/presentAssistantMessage.ts#L957)). Two restore modes: files only ("preview") and files plus chat ("restore"), which keeps the condense markers consistent ([checkpoints/index.ts L234-297](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/checkpoints/index.ts#L234-L297)). Four compare modes: first to selected, selected to next, selected to now, first to now ([L300-313](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/checkpoints/index.ts#L300-L313)).
- **Kilo.** A snapshot at each model step records the files that step changed ([session/processor.ts L136, L597, L629](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/processor.ts#L597)). "Revert to a message" checks out **only those files**, one by one, from their snapshots ([snapshot/index.ts L529-560](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/snapshot/index.ts#L529-L560)). It hides the later messages and keeps a snapshot, so "unrevert" brings everything back ([session/revert.ts](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/revert.ts)).

| | When it checkpoints | Restore choices | Compare | Protects the present |
|---|---|---|---|---|
| Cline v3 | after each reply | chat, files, both | yes (multi-file diff) | no |
| Cline now | per turn, in the user's git | files, with or without chat | yes | yes (transaction) |
| Roo | before the first write of each reply; each user message | files; files and chat | 4 modes | no |
| Kilo | each model step | revert to a message (only the agent's files); unrevert | yes | yes (unrevert) |
| **Ours** | task start and end | files only (whole project) | no | yes (snapshot before restore) |

**(b) Ours today**

- `ShadowCheckpoints` keeps its own git folder in `~/.freeagentcoder/checkpoints` (`packages/core/src/node/checkpoints.ts:29-139`).
- A snapshot when a task starts and when it ends (`freeagentcoder/src/agent/session.ts:710-718`).
- Restore puts changed files back and removes added ones, after recording the present (`checkpoints.ts:123-138`). This is safer than Cline v3 and Roo.
- The chat is **not** rewound; a note is appended instead (`session.ts:736-740`).
- UI: a quick pick and a modal (`freeagentcoder/src/controller.ts:402-425`). `/undo` separately reverts the last turn's own edits (`packages/core/src/agent/state.ts:70-120`).

**(c) Smallest adoption**

1. **"Restore files and chat"** as a second button. Store the agent's message count with each "Before:" snapshot (in the commit message, or a small JSON beside the git folder). On that choice, cut `agent.messages` back to that count and clear the view and file-tracker state. Files: `checkpoints.ts` (store the count), `session.ts:710-743`, `controller.ts:402-425`.
2. **"Compare" before restoring.** `git diff --stat <sha>` against the present, shown in the modal or as a multi-file diff. The same diff can build the "Changes" list in the summary (§11.6 #2). Add `diff(sha)` to `checkpoints.ts`.
3. **Later: restore only the agent's files** (Kilo). Restore only files the agent's tools wrote after that point, leaving the person's own edits alone. We already know those files per turn (`CheckpointStore`, `turnsDigest`).

**(d) Licence duty**

Ideas only.

**(e) Expected effect and how to measure**

- Little direct token effect. It is trust and recovery: after "files and chat", the model no longer builds on a conversation that does not match the files.
- Measure: add one release-check scenario: build, restore files and chat, continue. Check that the next turn's tokens drop by the rewound part, and that Compare lists the right files.

---

### Rank 6. Rules and modes files

**(a) Their conventions** (exact paths, at the commits read)

| | Project rules | Rules for one mode | Global rules | Other files read | Modes |
|---|---|---|---|---|---|
| **Cline (now)** | `AGENTS.md`; `.clinerules` (one file, legacy) or `.clinerules/` folder (`.md`, `.markdown`, `.txt`); `.cline/rules/` | none (Plan and Act only) | `~/.cline/rules/`; `~/Documents/Cline/Rules/` (and `%OneDrive%\Documents\Cline\Rules`); `~/.agents/AGENTS.md` | `.cursorrules`, `.cursor/rules/*.mdc`, `.windsurfrules`, each can be switched off | Plan/Act; workflows in `.clinerules/workflows/`; a rule can carry YAML front matter `paths:` (globs) and then applies only when matching files are in play |
| **Roo** | `.roo/rules/` (all subfolders, sorted by file name, symlinks followed); else `.roorules`, else `.clinerules` | `.roo/rules-{slug}/`; else `.roorules-{slug}`; else `.clinerules-{slug}` | `~/.roo/rules/`, `~/.roo/rules-{slug}/` (global first, then project) | `AGENTS.md` or `AGENT.md`, plus `AGENTS.local.md` | `.roomodes` (YAML or JSON) in the project; `custom_modes.yaml` in global settings. Fields: `slug`, `name`, `roleDefinition`, `whenToUse`, `description`, `customInstructions`, `groups` (`read`, `edit` with `fileRegex`, `command`, `mcp`…) |
| **Kilo (now)** | `.kilo/rules/*.md`, `.kilocode/rules/*.md`; legacy `.kilocoderules` | `.kilo/rules-{mode}/`, `.kilocode/rules-{mode}/`, `.kilocoderules-{mode}` for `code`, `architect`, `ask`, `debug`, `orchestrator` | `~/.kilo/rules/`, `~/.kilocode/rules/`; `AGENTS.md` in its global config folder; `~/.claude/CLAUDE.md` until migrated | `AGENTS.md`, `CLAUDE.md`, `CONTEXT.md` (first one found walking up from the folder); extra globs in config `instructions` | `.kilocodemodes` (project and home) and `custom_modes.yaml`, migrated to agents as `.kilo/agent(s)/*.md` or `.kilocode/agent(s)/*.md` with front matter |

Sources: Cline [storage/paths.ts L525-600](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/sdk/packages/shared/src/storage/paths.ts#L525-L600), [disk.ts L17-36](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/apps/vscode/src/core/storage/disk.ts#L17-L36), [external-rules.ts](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/apps/vscode/src/core/context/instructions/user-instructions/external-rules.ts), [rule-conditionals.ts](https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/apps/vscode/src/core/context/instructions/user-instructions/rule-conditionals.ts). Roo [custom-instructions.ts L209-240, L288-330, L382-470](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/prompts/sections/custom-instructions.ts#L209-L240), [roo-config/index.ts L26-29, L274-282](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/services/roo-config/index.ts#L274-L282), [CustomModesManager.ts L19](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/src/core/config/CustomModesManager.ts#L19), [mode.ts L97-103](https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/packages/types/src/mode.ts#L97-L103). Kilo [rules-migrator.ts](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/kilocode/rules-migrator.ts), [modes-migrator.ts L166-187](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/kilocode/modes-migrator.ts#L166-L187), [session/instruction.ts L60-80, L145-160](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/session/instruction.ts#L60-L80), [config/agent.ts L31](https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/packages/opencode/src/config/agent.ts#L31).

**(b) Ours today**

- `loadProjectInstructions` reads the **first** non-empty file of `AGENTS.md`, `AGENTIC.md`, `CLAUDE.md`, `.github/copilot-instructions.md`, `.cursorrules` in the project root; else a lone sub-project's `AGENTS.md`. Capped at 12,000 characters (`packages/core/src/node/project.ts:5-37`).
- It goes once into the system prompt (`agent/prompt.ts:64-66`). Settings show which file was used (`freeagentcoder/src/webview/app/settings.ts:1640`).
- No rule folders, no global rules, no rules per mode, no conditions.

**(c) Smallest adoption** (in `packages/core/src/node/project.ts`)

1. After the first instruction file, also read these, in this order, and join them under one heading: `.clinerules` (file or folder), `.cline/rules/`, `.roo/rules/`, `.kilocode/rules/`, `.kilo/rules/`, `.cursor/rules/*.mdc`, `.windsurfrules`.
2. In plan mode also read `.roo/rules-architect/` and `.kilocode/rules-architect/`; in act mode `rules-code/`.
3. Sort by file name, skip duplicates (same content), and keep **one total cap** (about 12K characters, ~3K tokens), because it is resent on every step.
4. Honour Cline's `paths:` front matter: include a rule only when the task touches a matching file. Decide at the start of a task, never mid-task, so the system prompt stays the same for the cache.
5. Show every file used in settings. Do not import `.roomodes` or custom modes now.

**(d) Licence duty**

File names and folder conventions are not code. Nothing is owed.

**(e) Expected effect and how to measure**

- Mostly growth: people who switch keep their rules. A small quality gain where rules exist.
- Cost: tokens on every step, so the cap matters.
- Measure: a fixture project with `.clinerules/` and `.roo/rules/`. Check the rules appear once, stay under the cap, and the system prompt is identical across steps.

---

## 4. Not recommended

| Idea | Why not |
|---|---|
| `apply_patch` per model family | Our free models are mostly gpt-oss, Llama, Qwen and Gemini. Kilo keeps gpt-oss on the normal edit tool. Revisit when a GPT-5-class model is free. |
| XML as our main tool-call format | Longer prompt on every step; all three moved to native calls. Recover it, do not teach it. |
| Levenshtein matching over a whole file at a low threshold | Risk of editing the wrong place. Our rule stays: exactly one place or a clear miss. |
| Sending the whole file back after every edit (Cline v3 `final_file_content`) | Too many tokens on free quotas. We already return the changed region with fresh numbers. |
| Unlimited retries (Roo with auto-approve, up to 10 min a wait) | Holds a free task forever. Cap waits and hand over with a plain message. |
| `git reset --hard` restores without a snapshot of the present (Cline v3, Roo) | Ours already records the present first; keep that. |
| Their system prompts and panel code | Too long for free quotas (§13.1); different UI architecture. |
| Their names, logos and wording in our UI | Trademarks. Factual comparisons only. Apache-2.0 §6 allows naming the origin in notices. |

---

## 5. Licence plan

**What the licences ask** (texts in Appendix B):

- **Apache-2.0 (Cline, Roo)**, section 4: (a) give recipients a copy of the licence; (b) modified files carry a prominent notice that we changed them; (c) keep their copyright and attribution notices; (d) pass on their NOTICE file if they have one. **Neither has a NOTICE file at the commits read.**
- **MIT (Kilo)**: keep the copyright notice and the permission notice in all copies or substantial portions. Kilo's LICENSE names **both** "Kilo Code" and "opencode". Some Kilo subfolders (`packages/ui`, `packages/http-recorder`) carry an opencode-only MIT licence; we take nothing from them.

**What we do**

1. **One notices file that ships in the package:** `freeagentcoder/THIRD_PARTY_NOTICES.md`. The extension root ships in the VSIX (`.vscodeignore` does not exclude root Markdown files). Note: `packages/core` is bundled into `dist/extension.js`, so the notices must sit at the extension root, not in `packages/core`.
2. For each project used: name, URL, the commit read, the licence name, the copyright line, and the full licence text (Appendix B is ready to paste).
3. **A header in each adapted file**, for example:
   ```ts
   // Matching rules adapted from cline/cline v3.89.2 (apps/vscode/src/core/assistant-message/diff.ts)
   // and RooCodeInc/Roo-Code (src/core/diff/strategies/multi-search-replace.ts), both Apache-2.0.
   // Changed: own implementation; exactly-one-place rule; blocks found independently in the original text.
   // See THIRD_PARTY_NOTICES.md.
   ```
4. **Ideas only vs copied code.** Every adoption above is written from the idea, so strictly nothing is owed. We still credit (§13.2), and we must add the full notice the moment any code is copied or closely followed.
5. **Do not copy Kilo's edit replacers.** Their stated sources (Cline's evals and gemini-cli) would add two more licences.

---

## 6. How to measure on the release check

The lab records tokens, steps, requests, models, files changed and time per turn (`freeagentcoder/src/lab/recorder.ts`), plus the transcript. Add these counters to the recorded turn, so each adoption is measured from numbers and not by reading transcripts:

| Counter | For row |
|---|---|
| `editMisses` by kind ("not found", "appears N times", "lines moved"); `editRescues` by rule | 1 |
| Input tokens per step, split by turn number; `cachedTokens` per step | 2 |
| Model switches; 429s by scope (minute or day); total waiting time | 3 |
| Text calls recovered (by format); broken-markup lines dropped; markup notes sent | 4 |
| Restores (files, or files and chat) and the next turn's tokens | 5 |
| Rule files read and their size | 6 |

Rules (§3 rule 8, §6): one change at a time, on the same scenarios, before and after. Each row has a guard metric (wrong-place edits for row 1, extra re-reads for row 2, time to first answer for row 3), so a change that saves tokens but hurts the work is caught.

**M4 side-by-side (§13.3).** Cline's current release runs on its new SDK, with native tools and exact-only edits. Note which version of Cline was compared, because its edit behaviour differs a lot from v3.

---

## Appendix A. Where the clones are, and what was read

Clones (untrusted data, only read):
- `C:\Users\Lenovo\AppData\Local\Temp\claude\ee321213e015148a\4970dff5-c52d-4512-9848-fb60b0f3a250\scratchpad\oss-study\cline` (Cline `72b3d7140553a733242126e51a7c2e87efe75c64`)
- `C:\Users\Lenovo\AppData\Local\Temp\claude\ee321213e015148a\4970dff5-c52d-4512-9848-fb60b0f3a250\scratchpad\oss-study\cline-v3` (Cline v3.89.2, `e1bdeeff68e95734901c7a4b3a31753bae54a634`)
- `C:\Users\Lenovo\AppData\Local\Temp\claude\ee321213e015148a\4970dff5-c52d-4512-9848-fb60b0f3a250\scratchpad\oss-study\roo` (Roo Code `b867ec9145750d0ae1ff7f02d35406e9bf2a0b16`)
- `C:\Users\Lenovo\AppData\Local\Temp\claude\ee321213e015148a\4970dff5-c52d-4512-9848-fb60b0f3a250\scratchpad\oss-study\kilocode` (Kilo Code `85eb887a7560f452211bcd382eafe8cb2f8df497`)

Permalink bases (append the path and `#L<from>-L<to>`):
- Cline now: `https://github.com/cline/cline/blob/72b3d7140553a733242126e51a7c2e87efe75c64/`
- Cline v3.89.2: `https://github.com/cline/cline/blob/e1bdeeff68e95734901c7a4b3a31753bae54a634/`
- Roo Code: `https://github.com/RooCodeInc/Roo-Code/blob/b867ec9145750d0ae1ff7f02d35406e9bf2a0b16/`
- Kilo Code: `https://github.com/Kilo-Org/kilocode/blob/85eb887a7560f452211bcd382eafe8cb2f8df497/`

Our files read: `packages/core/src/tools/edit.ts`, `tools/common.ts`, `tools/read.ts`, `agent/textcalls.ts`, `agent/view.ts`, `agent/context.ts`, `agent/agent.ts`, `agent/prompt.ts`, `agent/state.ts`, `util/text.ts`, `providers/router.ts`, `providers/errors.ts`, `node/checkpoints.ts`, `node/project.ts`; `freeagentcoder/src/agent/session.ts`, `controller.ts`, `lab/release/*`, `lab/recorder.ts`, `.vscodeignore`.

---

## Appendix B. Licence texts, copied verbatim from the clones

Copied from the files named below at the commits above. Only line endings were made uniform (Roo's file uses CRLF). Cline's `LICENSE` and `apps/vscode/LICENSE` are identical, and identical at v3.89.2. Kilo's `LICENSE` and `packages/kilo-vscode/LICENSE` are identical. Apart from the copyright line, the Cline and Roo texts are the same Apache License 2.0. No NOTICE file exists in any of the three repositories at these commits, so there is no NOTICE text to carry.

### B.1 Cline: `LICENSE` (Apache-2.0) at `72b3d7140553a733242126e51a7c2e87efe75c64`

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2026 Cline Bot Inc.

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

### B.2 Roo Code: `LICENSE` (Apache-2.0) at `b867ec9145750d0ae1ff7f02d35406e9bf2a0b16`

```text
                                 Apache License
                           Version 2.0, January 2004
                        http://www.apache.org/licenses/

   TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION

   1. Definitions.

      "License" shall mean the terms and conditions for use, reproduction,
      and distribution as defined by Sections 1 through 9 of this document.

      "Licensor" shall mean the copyright owner or entity authorized by
      the copyright owner that is granting the License.

      "Legal Entity" shall mean the union of the acting entity and all
      other entities that control, are controlled by, or are under common
      control with that entity. For the purposes of this definition,
      "control" means (i) the power, direct or indirect, to cause the
      direction or management of such entity, whether by contract or
      otherwise, or (ii) ownership of fifty percent (50%) or more of the
      outstanding shares, or (iii) beneficial ownership of such entity.

      "You" (or "Your") shall mean an individual or Legal Entity
      exercising permissions granted by this License.

      "Source" form shall mean the preferred form for making modifications,
      including but not limited to software source code, documentation
      source, and configuration files.

      "Object" form shall mean any form resulting from mechanical
      transformation or translation of a Source form, including but
      not limited to compiled object code, generated documentation,
      and conversions to other media types.

      "Work" shall mean the work of authorship, whether in Source or
      Object form, made available under the License, as indicated by a
      copyright notice that is included in or attached to the work
      (an example is provided in the Appendix below).

      "Derivative Works" shall mean any work, whether in Source or Object
      form, that is based on (or derived from) the Work and for which the
      editorial revisions, annotations, elaborations, or other modifications
      represent, as a whole, an original work of authorship. For the purposes
      of this License, Derivative Works shall not include works that remain
      separable from, or merely link (or bind by name) to the interfaces of,
      the Work and Derivative Works thereof.

      "Contribution" shall mean any work of authorship, including
      the original version of the Work and any modifications or additions
      to that Work or Derivative Works thereof, that is intentionally
      submitted to Licensor for inclusion in the Work by the copyright owner
      or by an individual or Legal Entity authorized to submit on behalf of
      the copyright owner. For the purposes of this definition, "submitted"
      means any form of electronic, verbal, or written communication sent
      to the Licensor or its representatives, including but not limited to
      communication on electronic mailing lists, source code control systems,
      and issue tracking systems that are managed by, or on behalf of, the
      Licensor for the purpose of discussing and improving the Work, but
      excluding communication that is conspicuously marked or otherwise
      designated in writing by the copyright owner as "Not a Contribution."

      "Contributor" shall mean Licensor and any individual or Legal Entity
      on behalf of whom a Contribution has been received by Licensor and
      subsequently incorporated within the Work.

   2. Grant of Copyright License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      copyright license to reproduce, prepare Derivative Works of,
      publicly display, publicly perform, sublicense, and distribute the
      Work and such Derivative Works in Source or Object form.

   3. Grant of Patent License. Subject to the terms and conditions of
      this License, each Contributor hereby grants to You a perpetual,
      worldwide, non-exclusive, no-charge, royalty-free, irrevocable
      (except as stated in this section) patent license to make, have made,
      use, offer to sell, sell, import, and otherwise transfer the Work,
      where such license applies only to those patent claims licensable
      by such Contributor that are necessarily infringed by their
      Contribution(s) alone or by combination of their Contribution(s)
      with the Work to which such Contribution(s) was submitted. If You
      institute patent litigation against any entity (including a
      cross-claim or counterclaim in a lawsuit) alleging that the Work
      or a Contribution incorporated within the Work constitutes direct
      or contributory patent infringement, then any patent licenses
      granted to You under this License for that Work shall terminate
      as of the date such litigation is filed.

   4. Redistribution. You may reproduce and distribute copies of the
      Work or Derivative Works thereof in any medium, with or without
      modifications, and in Source or Object form, provided that You
      meet the following conditions:

      (a) You must give any other recipients of the Work or
          Derivative Works a copy of this License; and

      (b) You must cause any modified files to carry prominent notices
          stating that You changed the files; and

      (c) You must retain, in the Source form of any Derivative Works
          that You distribute, all copyright, patent, trademark, and
          attribution notices from the Source form of the Work,
          excluding those notices that do not pertain to any part of
          the Derivative Works; and

      (d) If the Work includes a "NOTICE" text file as part of its
          distribution, then any Derivative Works that You distribute must
          include a readable copy of the attribution notices contained
          within such NOTICE file, excluding those notices that do not
          pertain to any part of the Derivative Works, in at least one
          of the following places: within a NOTICE text file distributed
          as part of the Derivative Works; within the Source form or
          documentation, if provided along with the Derivative Works; or,
          within a display generated by the Derivative Works, if and
          wherever such third-party notices normally appear. The contents
          of the NOTICE file are for informational purposes only and
          do not modify the License. You may add Your own attribution
          notices within Derivative Works that You distribute, alongside
          or as an addendum to the NOTICE text from the Work, provided
          that such additional attribution notices cannot be construed
          as modifying the License.

      You may add Your own copyright statement to Your modifications and
      may provide additional or different license terms and conditions
      for use, reproduction, or distribution of Your modifications, or
      for any such Derivative Works as a whole, provided Your use,
      reproduction, and distribution of the Work otherwise complies with
      the conditions stated in this License.

   5. Submission of Contributions. Unless You explicitly state otherwise,
      any Contribution intentionally submitted for inclusion in the Work
      by You to the Licensor shall be under the terms and conditions of
      this License, without any additional terms or conditions.
      Notwithstanding the above, nothing herein shall supersede or modify
      the terms of any separate license agreement you may have executed
      with Licensor regarding such Contributions.

   6. Trademarks. This License does not grant permission to use the trade
      names, trademarks, service marks, or product names of the Licensor,
      except as required for reasonable and customary use in describing the
      origin of the Work and reproducing the content of the NOTICE file.

   7. Disclaimer of Warranty. Unless required by applicable law or
      agreed to in writing, Licensor provides the Work (and each
      Contributor provides its Contributions) on an "AS IS" BASIS,
      WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or
      implied, including, without limitation, any warranties or conditions
      of TITLE, NON-INFRINGEMENT, MERCHANTABILITY, or FITNESS FOR A
      PARTICULAR PURPOSE. You are solely responsible for determining the
      appropriateness of using or redistributing the Work and assume any
      risks associated with Your exercise of permissions under this License.

   8. Limitation of Liability. In no event and under no legal theory,
      whether in tort (including negligence), contract, or otherwise,
      unless required by applicable law (such as deliberate and grossly
      negligent acts) or agreed to in writing, shall any Contributor be
      liable to You for damages, including any direct, indirect, special,
      incidental, or consequential damages of any character arising as a
      result of this License or out of the use or inability to use the
      Work (including but not limited to damages for loss of goodwill,
      work stoppage, computer failure or malfunction, or any and all
      other commercial damages or losses), even if such Contributor
      has been advised of the possibility of such damages.

   9. Accepting Warranty or Additional Liability. While redistributing
      the Work or Derivative Works thereof, You may choose to offer,
      and charge a fee for, acceptance of support, warranty, indemnity,
      or other liability obligations and/or rights consistent with this
      License. However, in accepting such obligations, You may act only
      on Your own behalf and on Your sole responsibility, not on behalf
      of any other Contributor, and only if You agree to indemnify,
      defend, and hold each Contributor harmless for any liability
      incurred by, or claims asserted against, such Contributor by reason
      of your accepting any such warranty or additional liability.

   END OF TERMS AND CONDITIONS

   APPENDIX: How to apply the Apache License to your work.

      To apply the Apache License to your work, attach the following
      boilerplate notice, with the fields enclosed by brackets "[]"
      replaced with your own identifying information. (Don't include
      the brackets!)  The text should be enclosed in the appropriate
      comment syntax for the file format. We also recommend that a
      file or class name and description of purpose be included on the
      same "printed page" as the copyright notice for easier
      identification within third-party archives.

   Copyright 2025 Roo Code, Inc.

   Licensed under the Apache License, Version 2.0 (the "License");
   you may not use this file except in compliance with the License.
   You may obtain a copy of the License at

       http://www.apache.org/licenses/LICENSE-2.0

   Unless required by applicable law or agreed to in writing, software
   distributed under the License is distributed on an "AS IS" BASIS,
   WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
   See the License for the specific language governing permissions and
   limitations under the License.
```

### B.3 Kilo Code: `LICENSE` (MIT) at `85eb887a7560f452211bcd382eafe8cb2f8df497`

```text
MIT License

Copyright (c) 2026 Kilo Code
Copyright (c) 2025 opencode

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### B.4 NOTICE files

None. `git ls-files` at each commit above lists no `NOTICE` file in Cline (current and v3.89.2), Roo Code or Kilo Code.
