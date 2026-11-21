---
name: ui-metadata
description: Page titles, descriptions, social cards, favicons, canonical URLs and structured data; read it when shipping a public page or fixing how links preview when shared.
---

# Metadata

Keep metadata in one place per page and the change scoped to metadata only. Follow the project's own pattern (index.html for a Vite app, the metadata API in Next.js, react-helmet if it is there); do not add a second system.

## Correct first

- One title, one description, one canonical, one robots per page: never two competing.
- No random or changing values; escape anything that comes from people's input.
- Every page has a sensible default title and description.

## Title and description

- A short, readable title in one format across the site ("Page · Site name").
- A plain-text description for any page people find or share: one or two sentences, no markdown.

## Canonical and indexing

- canonical points to the page's preferred address, and og:url matches it.
- noindex only for private, duplicate, preview or staging pages.

## Social cards

- og:title, og:description and og:image (an absolute URL, 1200×630) on any page people share; og:type website (article for posts); twitter:card summary_large_image.
- Check the card on the real address, not localhost.

## Icons

- A favicon (an SVG or 32px PNG), apple-touch-icon (180px) when it may be saved to a phone, a manifest only when it is used and valid, and a theme-color that matches the page's top bar.

## Structured data

- JSON-LD only when it describes what the page really shows. Never invent ratings, reviews, prices or company details.

## Language

- html lang set to the page's language; hreflang only for pages that exist in that language.

_Adapted from ui-skills by Julien Thibeaut (MIT), tuned to FreeAgentCoder's kit._
