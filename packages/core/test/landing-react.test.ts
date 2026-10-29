import { transform } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { componentName, landingReact, lookFor, signatureFor } from '../src/design';
import { htmlToJsx, sectionComponent } from '../src/design/jsx';
import { SECTIONS } from '../src/design/sections';

describe('the section library as React', () => {
  it('turns its markup into JSX a visitor sees the same', () => {
    const { jsx, custom } = htmlToJsx('<label class="sr-only" for="e">Email</label><input id="e" type="email" required autocomplete="email"><div class="grid" style="--n:3;margin-top:12px"><span data-k-lines></span></div><p>Price {from}</p>');
    expect(jsx).toBe(
      [
        '<label className="sr-only" htmlFor="e">Email</label>',
        '<input id="e" type="email" required autoComplete="email" />',
        `<div className="grid" style={{ '--n': '3', marginTop: '12px' } as CSSProperties}>`,
        '  <span data-k-lines="" />',
        '</div>',
        "<p>Price {'{'}from{'}'}</p>",
      ].join('\n'),
    );
    expect(custom).toBe(true);
    // Text between two tags stays on their line, so the space between "Order ahead" and the arrow is kept.
    expect(htmlToJsx('<a class="btn">Order ahead <i>→</i></a>').jsx).toBe('<a className="btn">Order ahead <i>→</i>\n</a>');
    expect(htmlToJsx('<svg viewBox="0 0 24 24" stroke-width="1.6" stroke-linecap="round"><path d="M5 19"/></svg>').jsx).toBe('<svg viewBox="0 0 24 24" strokeWidth="1.6" strokeLinecap="round">\n  <path d="M5 19" />\n</svg>');
    // A handler written as text has no React form: the kit takes behaviour as an attribute instead.
    expect(() => htmlToJsx('<form onsubmit="event.preventDefault()"></form>')).toThrow(/inline handler/);
  });

  it('gives every section design a component that compiles', async () => {
    const look = lookFor('quiet-luxury');
    const ids = Object.keys(SECTIONS);
    // Food has a menu and no services, local the other way round, SaaS logos: between them, every design is drawn.
    const drawn = new Set<string>();
    for (const kind of ['food', 'local', 'saas']) {
      const files = landingReact(kind, look, 'Crumb & Co', 'A bakery.', ids, signatureFor('Crumb & Co', look));
      for (const [file, code] of Object.entries(files)) {
        if (!file.endsWith('.tsx')) continue;
        await expect(transform(code, { loader: 'tsx', jsx: 'automatic' }), file).resolves.toBeDefined();
        if (file.startsWith('src/sections/')) drawn.add(file);
      }
    }
    expect([...drawn].sort()).toEqual(ids.map((id) => `src/sections/${componentName(id)}.tsx`).sort());
  });

  it('draws the kit’s lines and moving bands itself, as React keeps its own elements where it put them', () => {
    const look = lookFor('glass-dark');
    const files = landingReact('saas', look, 'Ledgerly', 'Invoices for small teams.', ['nav-strip', 'hero-center', 'proof-logos', 'cta-split', 'footer-columns'], signatureFor('Ledgerly', look));
    const hero = files['src/sections/HeroCenter.tsx']!;
    expect(hero).toContain('<span className="k-line">');
    expect(hero).toContain("import type { CSSProperties } from 'react';");
    const logos = files['src/sections/ProofLogos.tsx']!;
    expect(logos).toContain('<div className="k-marquee-track">');
    expect(logos).toContain('<span aria-hidden="true" style={{ display: \'contents\' }}>');
    // The sign-up thanks the person through the kit, not a handler in the markup.
    expect(files['src/sections/CtaSplit.tsx']).toContain('data-k-signup="Thank you. We will be in touch."');
    // A nav with its announcement strip is two elements: a fragment.
    expect(files['src/sections/NavStrip.tsx']).toMatch(/return \(\n {4}<>\n/);
    expect(sectionComponent('cta-band', '<section class="cta-band"></section>', 'The call to action')).toContain('export function CtaBand()');
  });
});
