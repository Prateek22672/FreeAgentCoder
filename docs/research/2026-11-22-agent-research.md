# How the best coding agents get their quality, against FreeAgentCoder (22 Nov 2026)

Read-only research for 0.7.0: Codex CLI, Claude Code, Aider and Cline compared with FAC's code, prompted by the owner's pet salon run (21 Nov: 2.5M+ tokens, never finished, 24 of 45 edits failed, 90 page checks).

## The finding in one paragraph

FAC's truly fixed context is about 11K tokens per request (system prompt, editor instructions, 19 tool schemas, the playbook brief, the design reference, the skills list), close to Claude Code's (about 15-18K by community `/context` samples, unverified). The difference is how often it is paid: Claude Code reads its prefix from the prompt cache and its models finish in far fewer steps, while FAC's 500K pause counts every resent token in full. The 21 Nov run averaged about 22K tokens a step over 100+ steps. **Halving the steps saves about 50%; cutting the fixed part from 11K to 6K saves 20-25%.** Fewer steps first.

FAC already matches or exceeds the leaders on: tolerant edit matching (whitespace, quotes, indentation), order-free multi-block edits, clearing old tool output, a syntax and bracket guard, editor errors after each edit.

## Techniques

| Technique | Used by | Evidence | FAC |
|---|---|---|---|
| Exact-string edit, must match once, read first | Claude Code, Anthropic's SWE-bench agent | "string replace had the highest reliability" (anthropic.com/engineering/swe-bench-sonnet) | Yes, plus loose matching |
| Tolerant matching, order-free blocks | Codex, Aider, Cline | Aider: no flexible patching = 9x more edit errors; Cline order-free apply +10% | Yes |
| Patch format without line numbers or JSON escaping | Codex apply_patch, Aider | GPT-4.1 guide; Aider udiff 20% to 61% on its laziness benchmark | JSON old_string/new_string or start_line |
| Content-hash line anchors | one third-party benchmark | stencil.so: +15 points on average, 24-61% fewer output tokens (unverified) | Plain line numbers (shift-tracked since 0.7.0) |
| Reject edits that break syntax | SWE-agent | 18.0% vs 15.0% | Yes (brackets, syntax) |
| Ask for whole-function or whole-block edits | Aider | 30-50% fewer editing errors | Since 0.7.0 after two failed edits |
| Planner plus a separate edit-writing model | Aider architect | o1-mini 61.1% to 71.4% | No |
| Small plan tool | Codex update_plan, Claude Code TodoWrite | GPT-4.1 guide: planning +4% | todo_write |
| Short base prompt, know-how loaded on demand | Codex (6,647-character prompt), Claude Code (skills by description) | | Brief, design reference and skills list (14-16K characters) resent every step |
| Prompt caching of a stable prefix | Claude Code, Gemini (automatic over 2,048 tokens), Groq gpt-oss (50% off cached) | | Prefix kept stable; budget counts raw tokens |
| Clearing old tool output | Claude Code, SWE-agent | last 5 observations 18.0% vs 15.0% | Strong already |
| Noisy work in a subagent returning a short summary | Claude Code | | `explore` exists; page checks run in the main context |
| Minimal tool set | Anthropic, Codex | "bloated tool sets" a named failure mode | 19 tools, about 16.2K characters |

## The eight changes, ranked

1. **Change edit mode after a failed edit, not a second opinion** — done in 0.7.0 (bba69df).
2. **Stop check_page being a REPL** — done in 0.7.0: unchanged notes said once, 5 scripts per page per part (919f69d, bba69df).
3. **Fold the per-task brief after planning**: keep a ~2.5K core brief; playbook detail, design reference and UI rules on demand or folded to a digest after the plan. Measure the "chat" part of the context at steps 1 and 20; the UI score must not drop.
4. **Per-phase tool sets and shorter descriptions**: a front-end build does not need check_api, diagnose (static), library_docs, fetch_url or inspect_environment (about 4K characters); trim the four longest descriptions (create_project 1,812, browser 1,667, check_page 1,629, edit_file 1,483) under 800. Change the set between turns only.
5. **Contract note for plain pages** — done differently in 0.6.9: pageIdNote after each write names every id a script looks up that the page lacks.
6. **Hash-anchored line references**: reads print `12:f1|`, edits accept anchors and find the same hash nearby. One third-party benchmark only: A/B it per model first.
7. **A separate request that only writes the edit** (Aider's planner/editor split) after a second failure in one file: the file plus the intended change to a fast model, its block applied through the same guards.
8. **Read cached-token counts** (Gemini, Groq) into usage and show them; whether the pause should weigh cached tokens is the owner's call.

## FAC's fixed per-request context (measured with FAC's own 3.5 characters a token)

| Part | Characters | About tokens |
|---|---|---|
| Base system prompt (prompt.ts) | 3,206 | 920 |
| Editor instructions (instructions.ts) | 3,342 | 950 |
| Project snapshot | 0-1K | 0-300 |
| 19 tool schemas | ~16,200 | ~4,600 |
| Web playbook brief | 7,686 | 2,200 |
| Design reference (app) | 3,503 | 1,000 |
| Skills list (9 built-in) | 1,312 | 375 |
| Build method and understanding | ~1,500 | 430 |
| **Fixed total** | **~37-40K** | **~10.5-11.5K** |
| Riding along on most steps: whole reads (24K max), last two steps' output, contract note | up to ~45K | up to ~13K |

Codex sends a 6,647-character base prompt, a one-sentence apply_patch with a 578-character grammar, about 1K for update_plan, and AGENTS.md. Claude Code: about 3-6K tokens of prompt and about 11.6K of built-in tools (community samples), mostly served from cache, with MCP tools deferred.

Sources: github.com/openai/codex (gpt_5_codex_prompt.md, apply_patch.lark, seek_sequence.rs, plan_spec.rs); code.claude.com/docs (tools reference, costs); anthropic.com/engineering (SWE-bench, context engineering); aider.chat (unified diffs, architect); cline.bot blog; arxiv.org/abs/2405.15793 (SWE-agent); ai.google.dev caching; console.groq.com prompt caching; stencil.so (unverified).
