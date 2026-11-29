# Design references

The owner's bar for what FreeAgentCoder builds. Open **index.html** here in a browser to see every picture beside what
was extracted from it.

## 30 Nov 2026: 26 dashboards and 4 landing pages, extracted as full themes

| Folder | What |
|---|---|
| `dashboards-2026-11-30/` | 26 dashboards the owner chose (01 to 26) |
| `landings-2026-11-30/` | 4 landing pages (L1 portfolio, L2 to L4 a bakery) |
| `references-2026-11-30.json` | What was extracted from each one (below) |
| `index.html` | Every picture beside its extraction |

What each picture was read into:

- **Palette by role:** page, cards, wells, lines, ink, muted text, accent and text on it, detail, sidebar, success,
  warning, danger, and up to 5 chart colours. These were measured from the picture's pixels; `estimated` lists the roles
  too small to measure, which were read by eye.
- **Fonts:** heading, body and numbers, matched to free Google Fonts or Fontshare families, with why.
- **Type scale:** sizes at 1440 px wide.
- **Shape:** corners, spacing and shadow.
- **Layout:** the frame.
- **Parts:** each component, in the picture's own grammar.
- **Charts:** how each chart is drawn.
- **Signature, avoid and solid colours:** the signature to keep, what would break it, and the solid colours to use where
  the picture has a gradient or glass (the owner's rule: solid colours only).

How it feeds the app generator:

- `packages/core/src/design/referenceThemes.ts` is the same data as typed code. It is generated: run
  `node docs/research/design_references/to-themes.mjs` after changing the JSON, and do not edit it by hand.
- `packages/core/src/design/referenceScheme.ts` chooses the reference an app wears and makes it the app's theme:
  - **Matching:** a brief that names what a reference fits (a hospital, a crypto wallet, sales) gets that reference.
  - **Default:** a dashboard family (soft-saas, night, corporate) gets one of its own references, picked by the
    project's name.
  - **Exceptions:** a shop's desk and a brief that gives its own colour keep their own looks.
  - **What the app gets:** the reference's colours, fonts, corners, spacing and shadow become the app's tokens. Text is
    only moved where it would not read. Its frame, parts, charts and type go into the project's design notes.

How it was made, to repeat for new pictures:

1. Put the pictures in a dated folder.
2. Run `python docs/research/design_references/sample-colours.py <folder>`. This writes `samples.json`, the measured
   shades.
3. Extract each picture to the JSON shape above.
4. Run `python docs/research/design_references/merge-refs.py <batch.json>...`. The sampler rounded shades down, so this
   snaps each measured colour back to the exact colour the picture uses.
5. Run `node docs/research/design_references/to-themes.mjs` and `node docs/research/design_references/build-gallery.mjs`.

## 15 Nov 2026: the first ten dashboards

These are in `dashboards-2026-11-15/`. They were read into layout recipes in `packages/core/src/design/references.ts`,
which a family still uses when no 30 Nov reference fits. The folder has its own README.
