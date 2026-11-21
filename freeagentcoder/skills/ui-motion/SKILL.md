---
name: ui-motion
description: Animation that stays smooth (what to animate, scroll effects, blur, measuring); read it before adding or fixing any animation or transition.
---

# Motion that stays smooth

Animate only when the person asked for it or it explains a change. Work within the animation system the project already has; never mix two in one component or migrate libraries unasked.

## What costs what

- Cheap (compositor): transform, opacity. Use these.
- Paint: colour, background, borders, shadows, filters, gradients. Only on small, local things (a button, an icon).
- Layout: width, height, top, left, margin, padding, gap, flex and grid sizes. Never animate these on anything large; the page reflows every frame.

## Never

- Read layout and write it in the same frame (getBoundingClientRect, then style.left, in a loop).
- Drive an animation from scroll events, scrollY or scrollTop.
- A requestAnimationFrame loop with no stop condition.
- An animated blur or backdrop-filter on a large surface, or a blur above 8px that moves.
- will-change left on outside an animation that is running.
- Animate a CSS variable that children inherit.

## Prefer

- transform and opacity for movement and fades; FLIP (measure once, animate the transform) for things that change place or size.
- Scroll-linked effects with CSS scroll or view timelines (animation-timeline: view()), or IntersectionObserver to start and pause.
- Pause or stop anything looping once it is off-screen.
- ease-out on entrance; 150 to 200ms for feedback to a click or key; no custom easing curves unless asked.
- View transitions only between pages, never inside a control people interact with quickly.
- Under prefers-reduced-motion, no movement that is not essential (apps FreeAgentCoder composes already turn it off globally).

## Fixes

```css
/* before: reflows every frame */ .panel { transition: width 0.3s; }
/* after */ .panel { transition: transform 0.2s ease-out; }
```

```css
/* before: JS on every scroll */ /* window.onscroll = () => el.style.opacity = scrollY / 500 */
/* after */ .reveal { animation: fade-in linear both; animation-timeline: view(); animation-range: entry 0% cover 30%; }
```

When you keep a costly technique, say what makes it acceptable (a small surface, a one-shot effect, the interaction needs it).

_Adapted from ui-skills by Julien Thibeaut (MIT), tuned to FreeAgentCoder's kit._
