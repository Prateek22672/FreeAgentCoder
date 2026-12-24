import { describe, expect, it } from 'vitest';
import { madeUpClasses } from '../src/util/restyle';

const css = `@theme { --color-clay: #b4553d; --color-ink: #1f1f1f; }
@layer components { .eyebrow { font-size: 12px } .glass-chip { backdrop-filter: blur(8px) } .btn { display: flex } .btn-light { background: white } .btn-ink { background: black } .shadow-soft { box-shadow: none } }`;
const made = (before: string, after: string) => madeUpClasses(before, after, css);

describe('a restyle that makes class names up', () => {
  // The three swaps of the measured run of 21 Dec, with a second "eyebrow" left in place as it was there.
  it('is caught for a component class and for a colour', () => {
    const before = '<span className="eyebrow glass-chip">A</span><span className="eyebrow">B</span><i className="text-clay">*</i><button className="btn btn-light btn-lg">Go</button>';
    const after = '<span className="eyebrow-mono">A</span><span className="eyebrow">B</span><i className="text-signal">*</i><button className="btn btn-signal btn-lg">Go</button>';
    expect(made(before, after)).toEqual([
      { made: 'eyebrow-mono', instead: 'eyebrow' },
      { made: 'text-signal', instead: 'text-clay' },
      { made: 'btn-signal', instead: 'btn-light' },
    ]);
  });

  it('leaves real changes alone: the site’s own classes, Tailwind’s, and a new rule added first', () => {
    const before = '<p className="text-clay shadow-soft">x</p><button className={`btn btn-light ${on ? "bg-ink" : ""}`}>Go</button>';
    const after = '<p className="text-ink shadow-lg text-lg md:text-signal">x</p><button className={`btn btn-ink ${on ? "bg-white/40" : "bg-gradient-to-r"}`}>Go</button>';
    expect(made(before, after)).toEqual([]);
    expect(madeUpClasses('<a className="btn btn-light">x</a>', '<a className="btn btn-glow">x</a>', css + ' .btn-glow { color: red }')).toEqual([]);
  });

  it('says nothing about a class that replaced none of the site’s', () => {
    expect(made('<div className="wrap">x</div>', '<div className="wrap card-hero">x</div>')).toEqual([]);
  });
});
