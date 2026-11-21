---
name: ui-baseline
description: The UI baseline for any screen you build or polish (spacing, type, layout, states, colour); read it before a UI cleanup or a "make it look better" task.
---

# UI baseline

Rules that stop a generated interface from looking generated. They hold on every screen; the check after each build flags the ones the code shows (h-screen, unnamed icon buttons, unlabelled inputs, blocked paste, layout animation, arbitrary z-index).

## Use what the project has

- The project's own parts first: in an app FreeAgentCoder composed, src/components/ui.tsx (Card, PageHeader, Button, Input, Select, Textarea, Field, Badge, Pill, EmptyState, ConfirmDialog, Icon) and its tokens in src/index.css (bg-paper, bg-surface, text-ink, text-muted, bg-accent, border-line…). Never a raw colour, font or arbitrary value.
- Anything with keyboard or focus behaviour (menus, dialogs, tabs, popovers, comboboxes) comes from an accessible primitive the project already uses (Radix, Base UI, React Aria) or the browser's own (dialog, details, select). Never rebuild focus handling by hand, and never mix two primitive systems in one control.
- Class logic with the project's helper (cx or cn); no string concatenation spread over a page.

## Layout and type

- min-h-dvh (or h-dvh), never h-screen: a phone's address bar covers the bottom of h-screen.
- Fixed bars respect the safe area (pb-[env(safe-area-inset-bottom)]).
- Headings text-balance, paragraphs text-pretty; figures, money and tables tabular-nums.
- Dense lists truncate or line-clamp instead of wrapping into a mess; give the flex child min-w-0.
- size-* for squares (size-10, not w-10 h-10).
- z-index only from one scale: z-10, z-20, z-30, z-40, z-50.
- Do not change letter spacing (tracking-*) unless the design already does.

## States

- Every list has an empty state that says what to do next with one button.
- Loading shows the shape of what is coming (a skeleton of the rows), not a lone spinner in an empty page.
- An error appears next to the field or action it is about, in words that say how to fix it.
- Delete, clear, cancel and anything else that cannot be undone asks first (ConfirmDialog, or the project's AlertDialog).
- Never block paste in an input or textarea.

## Colour and depth

- Solid colours. No gradients unless the person asked for one; never purple or multicolour gradients.
- One accent colour per view: the main action and the current item. Status colours (success, warning, danger) only for status.
- The project's shadow (shadow-card) or Tailwind's default scale; no glow as the way to show what is clickable.

## Motion

- No animation the person did not ask for. When there is one: transform and opacity only, ease-out on entrance, 200ms at most for feedback to a click or a key, paused when off-screen, and none under prefers-reduced-motion.

## Code that renders

- Nothing in useEffect that can be worked out while rendering (a filtered list, a total, a label).
- No will-change outside an animation that is running; no large blur or backdrop-filter that moves.

## Reviewing a file against this

Quote the exact line, say in one short sentence why it matters, and give the fix as code. Fix the ones a person would notice first.

_Adapted from ui-skills by Julien Thibeaut (MIT), tuned to FreeAgentCoder's kit._
