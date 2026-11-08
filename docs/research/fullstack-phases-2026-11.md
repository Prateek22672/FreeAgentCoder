# Building full-stack apps in phases: the evidence and the design

Researched 7 Nov 2026 for the owner's idea: a contract, a backend builder with an API doctor, a frontend builder made for the kind of site, then connect and prove, instead of one agent doing everything in one go.

## What the evidence says

**Keep the four parts; run them one after another, never as writers in parallel.**

Against parallel writers:
- Cognition, "Don't Build Multi-Agents" (12 Jun 2025): parallel sub-agents make conflicting unwritten decisions. Its follow-up (22 Apr 2026): what works is one writer at a time, with reviewers that share no context with it.
- Anthropic's multi-agent research system (13 Jun 2025): about 15 times the tokens of a chat; most coding tasks have few truly parallel parts.
- Google Research (28 Jan 2026): on step-by-step tasks every multi-agent variant scored 39–70% lower; independent agents amplified errors 17.2 times.
- MAST (arXiv 2503.13657): ChatDev correct 25–33% of the time; multi-agent systems failed 41–86.7%.
- OpenAI's agents guide (Apr 2025): "maximize a single agent's capabilities first". Codex: careful with parallel write-heavy work. Claude Code: stay in one conversation when phases share much context.
- Lovable (Nov 2026): removed nearly all its sub-agent orchestration ("more freedom made the product less dependable"); sub-agents now only read and search; "each trajectory has a single exclusive writer".

For splitting, in narrow forms:
- Vals' multi-agent Vibe Code Bench (Oct 2026), full-stack apps: teams cost 1.8–5.1 times as much, one of four comparisons gained (+7.3 points). The team lead wrote a CONTRACT.md (schema, routes, file ownership) in 40–42 of 50 runs. Teams won where single agents claimed tests passed for features never built. The main team failure: the UI sending fields the database did not have.
- Anthropic's harness design (Mar 2026): planner + builder + tester made working apps where one agent did not, at far higher cost; the planner stayed ("without it the generator under-scoped"), testing moved to one pass at the end, and an untuned tester "talked itself into approving".
- Anthropic's long-running harness (Nov 2025): a feature list where each feature starts as passes:false, built one at a time and tested in a browser.
- Replit Agent 3 (Dec 2025): testing runs as a sub-agent so the main context (80–100K tokens) is not polluted; median cost $0.20 a session.
- Vibe Code Bench (arXiv 2603.04601): how much a model tested its own app tracked its accuracy (r = 0.72); top failures were missing features (46.7%) and authorization (20.4%); extending an existing app tops out near 34%, schema changes worst (our "monthly budget" case).

Contract-first: no controlled study shows a written spec alone reduces errors (Böckeler, Oct 2025: agents often do not follow all of it; spec tools are heavy for mid-size features). The gains come when tools check the contract: making generated code fit its types cut compile errors by more than half (PLDI 2025, arXiv 2504.09246).

App builders: Lovable (fixed stack, a predictable chain of tools, type checks after each change), v0 (one pipeline plus rule-based autofixers), Bolt (built-in database, plan mode), Replit (plan to task list, testing sub-agent), Firebase Studio (a blueprint first), Emergent (fixed stack, each phase tested before the next). None publicly uses separate backend and frontend agents writing code.

## The design for FreeAgentCoder

One writer at a time; each phase in a fresh context; the typed contract frozen between phases; a gate a tool decides (never the model) before the next phase.

| Phase | Gets | May change | Gate (decided by a tool) | Tokens |
|---|---|---|---|---|
| 0. Contract | The request, the kind of site, the existing contract when extending | server/src/shared/api.ts (records, bodies, query params, answers) and a contract file: routes, pages, an acceptance list, each passes:false | Types compile; every record has its routes; every route has a check | ~40K |
| 1. Backend | The contract and the recipes | server/** except the contract; CRUD only through add_resource | Types compile; the server starts | 150–250K |
| 2. API doctor | The contract, check_api's failures, the end of the server log (none of the builder's history) | server/** | check_api generated from the contract passes (two users, ownership, query validation) | 200–300K |
| 3. Frontend | The contract types, the page list, the playbook and look for the kind of site (never the server code) | client/** | Types compile and the client builds (field mismatches fail here) | 300–400K |
| 4. Connect and prove | Both sides running | Fixes go back to the doctor (a route) or the frontend (a screen), each fresh with only the failure | check_api plus one browser walk generated from the acceptance list | ~150K |

Worst case about 1.0–1.2M tokens. Parallel phases (the frontend beside the doctor, once the contract is frozen) are a later experiment on separate keys.

Token savers: unchanging parts first (system prompt, tools, contract) so Gemini and Groq cache them; clear old tool results; hand over a short summary, never a history.

What to measure: per phase tokens, steps and time; check_api first-try pass rate and doctor rounds; contract changes after the freeze; client type errors; browser-walk pass rate; old features still working after an extension; follow-ups needed; tokens per working app. Eight fixed full-stack scenarios, three runs each, against today's single agent; then remove one part at a time.

Not verified: Emergent's internals, when Lovable removed its sub-agent code, Bolt's "98% fewer error loops"; Vals ran each setup once.
