---
name: ui-review
description: Review an existing screen against its own design (tokens, kit, DESIGN.md) and fix the few problems that matter most; read it when asked to improve, refine or clean up an interface without changing its identity.
---

# Review and improve a screen

Improve one screen in the design it already has. Keep its identity: no new look, no new library, no new colours.

## 1. Pick the screen

Take the screen the person named. If they named the whole app, take the screen people use most (the dashboard or the main list) and say which you chose.

## 2. Learn its own design first

Read, in order: DESIGN.md and AGENTS.md at the project's root; the tokens (src/index.css, the @theme block); the kit (src/components/ui.tsx and widgets.tsx); then the screen and the parts it imports. Its rules are what the review is measured against, not your taste.

## 3. Find problems you can prove

A problem counts only when all three hold:

1. Rule: a decision the project made (a token, a kit part, a line in DESIGN.md) or a plain contradiction on the same screen (two styles of the same button, two spacings for the same rows, a label that says one thing and does another), or a rule in ui-baseline or ui-accessibility.
2. Reach: the code you cite really renders on this screen (follow the imports; a similar name elsewhere is not proof).
3. Fix: one change, using a token or kit part that exists. If the fix needs you to guess what the product is meant to do, drop it.

"It could look better" is not a problem. Hierarchy, density and clarity need the rendered page: look at it with check_page before claiming them.

## 4. Check yourself

Re-open what you cited and try to prove each problem wrong. Drop it if the code does not match, the rule does not apply here, the difference is deliberate, or two fixes would both fit.

## 5. Fix the top three

Order what survives by how many people it touches and how cheap the fix is. Fix at most three, each in the place that owns it (a kit variant over a page override), then build and look at the page again.

Report in a short table: the problem, the evidence (file and line), the fix you made. If nothing survives, say "No problems I can prove" and stop; never invent one.

_Adapted from ui-skills (improve-ui) by Julien Thibeaut (MIT), tuned to FreeAgentCoder: it fixes directly instead of writing plans for another agent._
