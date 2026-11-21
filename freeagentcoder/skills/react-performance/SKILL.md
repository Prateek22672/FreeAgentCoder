---
name: react-performance
description: Fast React and API code (no waterfalls, small bundles, few re-renders); read when writing data fetching, lists or reusable components.
---

# React that stays fast

The rules that matter most in a Vite + React app with an Express API, highest impact first. Fix the first group before the last.

## 1. No waterfalls (critical)

- Independent requests run together: `await Promise.all([api('/orders'), api('/customers')])`, never one awaited after the other.
- Start a request as early as you can and await it where the value is needed; check cheap conditions before awaiting anything.
- In an Express route, start every independent query at the top, then await them together.
- A parent and child that both fetch: lift the fetch so both start at once, or fetch in the route's loader.

## 2. Small bundles (critical)

- Import from the module itself, not a barrel index that pulls in everything (`import { Button } from './components/ui'` is fine for our kit; avoid `import * as Icons from 'lucide-react'`).
- Heavy parts load when needed: a chart, a PDF maker or an editor through `lazy(() => import('./Chart'))` inside Suspense.
- Analytics and chat widgets load after the page is interactive.

## 3. Data on the client

- One request per piece of data: share it through context or a small cache instead of fetching the same list in three components.
- Scroll and touch listeners `{ passive: true }`; one global listener, not one per row.
- localStorage holds a small, versioned shape (`{ v: 1, items }`), read once.

## 4. Re-renders

- Work that can be computed while rendering is computed, not copied into state through useEffect (a filtered list, a total, a label).
- Interaction logic goes in the event handler, not in an effect that watches state.
- Effects depend on primitives (`user.id`, not `user`).
- `setItems((list) => [...list, item])` for updates from callbacks.
- `useState(() => expensive())` for an expensive first value.
- Never define a component inside another component (it remounts every render).
- Typing stays smooth on big screens: `useDeferredValue` for the filtered list, or `startTransition` for the update.
- Do not wrap cheap values in useMemo; memo only what is measurably slow.

## 5. Rendering

- `cond ? <A /> : null`, not `cond && <A />` when cond can be 0 or "".
- Long lists: `content-visibility: auto` on rows, or pagination; no layout reads (getBoundingClientRect) during render.
- Static JSX and constant arrays live outside the component.
- Animate a wrapping div, not an SVG's internals.

## 6. Components that scale

- No boolean prop pile-ups (`isCompact`, `isPrimary`, `hasIcon`…): give the component explicit variants (`variant="primary"`) or compose smaller parts (`<Card><Card.Header/></Card>`).
- State that siblings share lives in their parent or a provider; the provider is the only place that knows how it is stored.
- Pass children instead of render-prop chains where you can.

## 7. Plain JavaScript

- A Map or Set for repeated lookups instead of `.find` inside a loop; combine `.filter().map()` passes over big arrays; return early; build a RegExp once outside the loop.

_Condensed from Vercel's react-best-practices and composition-patterns skills (github.com/vercel-labs/agent-skills, MIT): their Next.js and server-component rules are left out, since FreeAgentCoder's apps are Vite + Express._
