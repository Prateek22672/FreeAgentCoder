---
name: design-md
description: Write or update a project's DESIGN.md (its colours, type, shape and rules) from the code, so later work and other tools keep its design; read it when asked to document a design or when a project has none.
---

# DESIGN.md

Write the design that governs this project, not every value in it. Touch only DESIGN.md; never change the product's code for it.

Apps FreeAgentCoder composes already get one at their root; update it when the design changes (a new colour, a new rule), not after every page.

## Where the facts come from, in order

1. An existing DESIGN.md and AGENTS.md.
2. The tokens: the @theme block in src/index.css (Tailwind 4), or tailwind.config (Tailwind 3), or CSS variables.
3. The kit and its variants (src/components/ui.tsx and the like).
4. Screens that use them.

A value goes in only when a token or a shared part defines it. A colour written once in one page is not a rule; do not promote it.

## The shape

Front matter first, then Markdown:

```markdown
---
version: alpha
name: Notes
description: A calm, solid-colour notes app for one person.
colors:
  paper: "#f7f5f0"
  surface: "#ffffff"
  ink: "#1d1b16"
  muted: "#6b665c"
  accent: "#2f6f4f"
typography:
  display:
    fontFamily: Fraunces
    fontWeight: 600
  sans:
    fontFamily: Inter
rounded:
  card: 16px
---

## Overview
What the product is for and the feel it aims at, in two or three sentences.

## Colors
What each colour is for (paper the page, surface the cards, accent the one main action).

## Typography
Which font for what.

## Layout
Navigation, page width, spacing.

## Components
The kit's parts to compose from, and when to use which.

## Do's and Don'ts
Only rules the project states (solid colours only, one accent per view…).
```

- Token groups are mappings, never lists; token names are plain (letters, digits, dashes): background-primary, not background.primary.
- typography entries are named scales with fontFamily, fontSize, lineHeight, fontWeight or letterSpacing beneath them; never typography.sans: Inter.
- Leave out a section that has nothing proven to say. Every sentence outside Overview should change how someone builds.
- Exact values in the front matter; the Markdown says what they are for, without repeating them.

_Adapted from ui-skills (create-design-md) by Julien Thibeaut (MIT), tuned to FreeAgentCoder._
