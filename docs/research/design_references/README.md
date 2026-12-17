# Design references

The owner's bar for what FreeAgentCoder builds. Open **index.html** here in a browser to see every picture beside what
was extracted from it.

## 15 Dec 2026: 44 designs collected for the kinds of product the library had one or none for

The picker (`packages/core/src/design/director.ts`) chooses by what a product is about and how it should feel, but with one
design for health, fitness or pets every dental, gym or vet page looked the same, and HR, telecom and project tools had
no page at all, restaurants and hotels no dashboard. So 27 landing pages (`landings-2026-12-15/`) and 17 dashboards
(`dashboards-2026-12-15/`) were collected: real design-led sites captured full-page, Mobbin screens and Dribbble shots,
each judged by eye against the 49 already here and the bar above (one clear accent, real craft, no pop-ups, not a
lookalike). The library is 93 designs; every kind of product has at least two landing designs and one dashboard.

- `references-2026-12-15.json`: the extractions, in the same shape as the other batches, plus `label` (the domains and
  moods the picker reads, also in `DESIGN_LABELS`), `use` for landings (the page kinds, openings, touches and pieces, also
  in `LANDING_USE` in referenceScheme.ts) and `source` (where the picture came from). Only abstract design facts are
  kept: no text, logos or photos of a source go into anything generated.
- The pictures' file names start with the collecting batch's letter (P, A to G).
- Colours were measured from the pixels and snapped to the exact shade the picture uses, as before; a page that shows
  no success or error colour gets a readable green and red, listed in `estimated`.
- Labels were checked against the picks: a design is labelled only for products a designer would honestly use it for
  (a pet grooming design is not offered to a preschool, a smart-ring page not to a hair salon).
- Kinds still thin, for the next batch: fitness, fashion and pet dashboards (one or two each), and a second dark
  design for local businesses.

## 12 Dec 2026: 7 more dashboards, saved and colour-measured, NOT yet extracted

`dashboards-2026-12-12/` (01 to 07), shared by the owner as the look they want Fyx's dashboard and FreeAgentCoder's
apps to have. Step 1 and 2 of "How it was made" are done (`samples.json` holds the measured shades); steps 3 to 5
(extract each to the JSON shape, merge, regenerate `referenceThemes.ts` and the gallery) are still to do.

What they share (the grammar to extract):

- A **pill top navigation** instead of a sidebar (02, 04, 06, 07), with a black pill for the active page; or a dark
  rounded rail (05).
- A big, **light-weight welcome or page heading** and **large thin numerals** for the key numbers (02, 04, 06).
- Very **round cards** (28 to 32 px) on a soft page; warm cream going to pale yellow (02), cream and black (04), mint
  with pastel cards (05), sage (07).
- **Hatched (diagonal stripe) bars and areas** for the inactive or comparison part, one solid accent bar for the live
  one (03, 04, 06, 07).
- One **pop accent** (yellow, lime or orange) used for the highlighted value chip, never for large fills.
- One **dark inverted card** among the light ones (a task stack, a timer): 02, 03, 04.
- An **AI card** with an abstract blob and a prompt chip that ends in a black round arrow (06, 07).
- Outline pill filters (D W M Y), round icon buttons, dotted separators.

01 (lavender, 3D gradient shapes) is the outlier: soft purple with illustrative 3D artwork; keep for learning and
course products only. The owner's colour rule (solid colours only, no gradients) still applies when these are read into
themes: use the solid colours where a picture has a gradient or glass.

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
