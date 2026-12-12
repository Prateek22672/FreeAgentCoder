# Fyx does the work (1.1, Dec 2026)

Fyx takes the small, repeated computer work off the person: forms, files, copied data, spreadsheets, their projects,
their day, small breakdowns, life admin. Not integrations: the person's own workflows across apps.

Everything here follows Fyx's rules (see ../agent.js, ../brain.js):

- **Local only.** Nothing the person has (their details, their files, what they type) goes to the network or a model.
  A model may see a field's *label* or a request's *words*, never a stored value or a file's contents.
- **Reading is free; changing is shown first.** A skill's `plan()` only looks and changes nothing. What it would change
  is shown as one plain line plus a short list, and done only after the person says yes. Sending, submitting, paying and
  anything that leaves the computer always waits for the person; Fyx never presses Submit.
- **Nothing is deleted.** "Removing" moves the file to Fyx's set-aside folder (`ctx.setAside`), and every run keeps an
  undo list. Overwriting is never done: a name that is taken gets " (2)".
- **Never learned, never filled:** passwords, one-time codes, card numbers, CVV, bank PINs, CAPTCHA answers.
- **Fail honestly.** A skill says what it could not do and why, in plain words. A wrong answer is worse than none:
  when unsure, leave it and say so.
- **Code, not prompt text.** Understanding is rules, data and small local models; no long prompts.

## A skill

```js
/** @type {import('./skill').Skill} */
module.exports = {
  id: 'organize-folder',          // kebab-case, unique
  category: 2,                    // 1-10, see CATEGORIES in ./skill.js
  title: 'Tidy a folder',         // plain words, shown to the person
  examples: ['organise my downloads', 'clean up my desktop'],
  // Rules, no model: how well a request fits (0..1) and what it asks for. null when it does not fit.
  match(text, ctx) { return { score: 0.9, params: { folder: 'downloads' } }; },
  // Looks only. Never changes anything.
  async plan(params, ctx) { return { summary, details, changes, needsOk: true, output }; },
  // Carries out a plan the person approved. Uses ctx.apply(changes) for file changes, so undo is kept.
  async run(plan, ctx) { return { ok, summary, done, failed, undo, output }; },
};
```

- `summary`: one plain line ("Move 23 files in Downloads into 6 folders").
- `details`: up to 8 short lines a person can check.
- `changes`: what would change, as data (see `changes.js`): `move`, `copy`, `rename`, `mkdir`, `write`.
- `output`: what the person gets: `{ kind: 'text', text }`, `{ kind: 'file', path }`, `{ kind: 'table', columns, rows }`,
  `{ kind: 'files', items: [{ path, why }] }`.

`ctx` (made in main.js, faked in tests): `fs` (node:fs/promises), `path`, `home`, `dirs` (`downloads`, `desktop`,
`documents`, `pictures`), `now()`, `run(file, args, { timeoutMs })` → `{ code, stdout, stderr }` (PowerShell and exe
helpers; never a shell string), `clipboard` (`readText`, `writeText`), `setAside` (folder), `apply(changes)` (from
changes.js), `vault` (the Personal Brain, forms/vault.js), `log(line)`.

Tests: `node --test test/work-*.test.js`. Each area tests its skills on messy, real-shaped input (odd names, unicode,
long paths, empty and locked files, duplicates, wrong extensions) and reports which conditions pass.
