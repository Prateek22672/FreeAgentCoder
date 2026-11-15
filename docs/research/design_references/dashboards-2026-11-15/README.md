# Reference dashboards (15 Nov 2026)

The owner's bar for every app FreeAgentCoder builds. Each one is read into a recipe in the design engine,
`packages/core/src/design/references.ts`. A family wears one reference per project, and its recipe goes into the
project's design notes (AGENTS.md), which the agent builds from.

Rules for all of them:

- solid colours only, never a gradient on a card, a tile or a chart;
- one accent and at most one quiet detail colour;
- neutrals tinted toward the accent;
- one card style and one radius per app;
- fonts chosen for the kind of product.

## Files

| File | Reference | Family | Recipe id |
|---|---|---|---|
| 00-chatgpt-1dashgram-*.png (here) | ChatGPT's 1 Dash Gram jewellery desk: dashboard, inventory, billing, pricing | desk | `chatgpt-desk` (colours sampled) |
| 01-analytics-coral.png | Social analytics: coral on warm grey, dark icon rail | soft-saas | `coral-analytics` |
| 02-dashyat-lavender.png | Projects dashboard: lavender, purple, welcome banner | warm-playful | `lavender-projects` |
| 03-finance-anna.png | Portfolio finance: white, royal-blue bars, black promo card | corporate | `fintech-mono` |
| 04-fitness-dark.png | Fitness: dark glass over a photo, orange | night | `fitness-photo` |
| 05-education-lavender.png | Learning: white on lavender, black pill buttons | airy | `education-lavender` |
| 06-loud-night.png | Money app: black with purple and lime, pill nav | night | `loud-night` |
| 07-crm-frosted.png | CRM: frosted light, flat colour tiles | airy | `crm-frosted` |
| 08-lably-clinic.png | Clinic: white with calm green, one green insight card | corporate | `clinic-calm` |
| 09-sense-wellness.png | Wellness: soft frosted panels (made solid: no gradients) | airy | `wellness-soft` |
| zz-freeagentcoder-jewel-shop-15nov-BEFORE.png | What FreeAgentCoder built from the same brief before the desk family: the gap to close | — | — |

**To do:** the ten pictures the owner sent on 15 Nov came in mid-task and were not saved to disk. Put them here under
the names above. `python docs/research/design_references/sample-references.py` will then read their exact colours, and the "~" colours in
references.ts will be replaced by measured ones.
