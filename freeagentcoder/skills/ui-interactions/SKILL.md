---
name: ui-interactions
description: Forms, links, touch, long content, images, dates, numbers and button words; read when building forms, lists or navigation.
---

# Interactions that feel right

The details people feel without naming. Where a rule is in ui-baseline or ui-accessibility already, it is not repeated here.

## Forms

- Each input has a meaningful name, the right type (email, tel, url, number) and inputMode, and autocomplete ("email", "current-password", "street-address"; "off" only on fields a password manager should ignore).
- spellCheck={false} on emails, codes and usernames.
- The label is clickable (htmlFor or wrapping); a checkbox or radio and its label are one hit target.
- The submit button stays enabled until the request starts, then shows it is working ("Saving…"). Enter submits a single-field form.
- Errors appear inline next to their field; on submit, focus moves to the first one.
- A placeholder shows an example and ends with "…" ("name@example.com…"); it is never the label.
- Warn before leaving a page with unsaved changes.

## Links, navigation and state

- Navigation is a link (<a> or Link), so Ctrl/Cmd-click and middle-click work; an action is a <button>. Never a div or span with onClick.
- What a person would want to share or come back to lives in the URL: the tab, the filter, the search, the page number.
- Delete and other destructive actions confirm first or offer an undo; never immediate.

## Touch and layout

- Hit targets at least 24px, 44px on phones. touch-action: manipulation on controls.
- overscroll-behavior: contain inside modals, drawers and sheets.
- autoFocus only on a desktop's single main input, never on phones.
- Full-bleed layouts respect env(safe-area-inset-*). No sideways scrollbar: find the overflowing child.
- Layout with flex and grid, never by measuring in JavaScript.

## Content

- Every text container survives short, average and very long content: truncate, line-clamp or break-words, and min-w-0 on flex children.
- Empty strings and empty lists render a proper empty state, never a broken row.
- Images have width and height (no layout jump); below the fold loading="lazy"; the hero image fetchPriority="high".
- Lists of more than about 50 rows: paginate or virtualise.

## Numbers, dates and words

- Dates and times with Intl.DateTimeFormat, money and numbers with Intl.NumberFormat (en-IN gives ₹1,25,000 where the app is Indian). Never hand-built formats.
- Figures in tables and comparisons use tabular-nums.
- "…" not "..."; loading states end with it ("Loading…").
- Non-breaking space between a number and its unit (10&nbsp;MB) and in shortcuts (Ctrl&nbsp;K).
- Buttons say exactly what they do ("Save address", not "Continue"); counts as numerals ("8 orders"); speak to the person ("your orders"), not about yourself.
- Follow the app's existing case for headings and buttons; when there is none, sentence case.

## States and themes

- Every button and link has a hover and a visible focus state; active and focus stand out more than rest.
- A dark app sets color-scheme: dark on <html> and a theme-color meta that matches the page; a native <select> gets explicit background and text colours.
- Never transition: all (Tailwind transition-all): name the properties. Never disable zoom (user-scalable=no, maximum-scale=1).

## Reviewing a screen against this

Report as `file:line - problem → fix`, grouped by file, one line each; write "✓ pass" for a clean file.

_Adapted from Vercel's Web Interface Guidelines (github.com/vercel-labs/web-interface-guidelines, MIT), merged with FreeAgentCoder's other UI skills._
