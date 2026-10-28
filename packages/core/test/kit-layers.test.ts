import { expect, it } from 'vitest';
import { KIT_STATIC, KIT_TSX, SECTIONS_CSS } from '../src/design';
import { unlayeredRules } from '../src/tools/css-layers';

it('the design kit never cancels the Tailwind classes next to it', () => {
  const sheets = Object.entries({ ...KIT_TSX, ...KIT_STATIC }).filter(([file]) => file.endsWith('.css'));
  expect(sheets.length).toBeGreaterThan(0);
  for (const [file, text] of sheets) expect(unlayeredRules(text, true), file).toEqual([]);
});

it("the section library never cancels the Tailwind classes of an app's own screens", () => {
  // "a { color: inherit }" outside a layer made a sign-in page's Create account button black on black.
  expect(unlayeredRules(SECTIONS_CSS, true)).toEqual([]);
});
