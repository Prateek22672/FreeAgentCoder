---
name: ui-accessibility
description: Accessibility for buttons, links, forms, dialogs, menus and tabs (names, keyboard, focus, errors, contrast); read it when adding controls or forms, or fixing accessibility.
---

# Accessibility

Fix accessibility with small, targeted changes. Prefer the native element before adding ARIA; do not refactor unrelated code or migrate UI libraries.

## 1. Names (critical)

- Every control has an accessible name. An icon-only button gets aria-label (the kit's Button names itself from icon or title).
- Every input, select and textarea has a label: Input label="…", a <label> around it, or htmlFor/id. A placeholder is not a label.
- Links say where they go: never "click here" or "read more" alone.
- Decorative icons and drawings are aria-hidden="true".

## 2. Keyboard (critical)

- Never a div or span as a button: use <button type="button">, or <a href> for navigation.
- Everything clickable is reachable with Tab, in reading order. No tabIndex above 0.
- Focus is visible (focus-visible:outline-2 focus-visible:outline-accent); never remove the outline without a replacement.
- Escape closes dialogs, menus and popovers.
- Anything that works on hover also works with the keyboard and on touch.

## 3. Dialogs and focus (critical)

- A modal keeps focus inside while open, puts focus on its first sensible control (the safe choice for a confirmation), and gives focus back to what opened it. The browser's <dialog> with showModal() does all three; the kit's ConfirmDialog uses it.
- Opening a dialog does not scroll the page.

## 4. Semantics

- One h1 per page; headings do not skip levels.
- Lists are ul/ol with li; tables use th (scope="col") for headers; navigation is in <nav>, the content in <main>.
- A role on an element brings its required attributes (role="tab" needs aria-selected and aria-controls).
- Toggles say their state: aria-pressed for a toggle button, aria-expanded (and aria-controls) for something that opens.

## 5. Forms and errors

- An error is tied to its field (aria-describedby on the input, the id on the message) and the field has aria-invalid. The kit's Field and Input do this when given error.
- Required fields say so in the label, not by colour alone.
- A disabled submit says why (a line under it), or stays enabled and explains on submit.
- Errors that block saving are announced: role="alert" or aria-live="polite".

## 6. Announcements

- Loading regions say so (aria-busy="true" or a status line).
- A toast is never the only place a critical message appears.

## 7. Contrast and state

- Text at least 4.5:1 against its background (3:1 for large text and icons). text-muted on bg-surface-2 is the case to check.
- Disabled, selected and error states do not rely on colour alone: add an icon, a word or a border.

## 8. Media and motion

- Images have alt: what it shows when it matters, alt="" when it is decoration.
- No autoplaying sound; motion that is not essential stops under prefers-reduced-motion.

## Reviewing

Critical first (names, keyboard, focus). Quote the snippet, say what fails, give the smallest fix:

```tsx
// icon-only button
<button onClick={close} aria-label="Close"><Icon name="x" /></button>
// error tied to its field
<input id="email" aria-invalid="true" aria-describedby="email-error" />
<p id="email-error" role="alert">Enter an email like name@example.com</p>
```

_Adapted from ui-skills by Julien Thibeaut (MIT), tuned to FreeAgentCoder's kit._
