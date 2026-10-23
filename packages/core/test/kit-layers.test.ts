import { expect, it } from 'vitest';
import { KIT_STATIC, KIT_TSX } from '../src/design';
import { unlayeredRules } from '../src/tools/css-layers';

it('the design kit never cancels the Tailwind classes next to it', () => {
  const sheets = Object.entries({ ...KIT_TSX, ...KIT_STATIC }).filter(([file]) => file.endsWith('.css'));
  expect(sheets.length).toBeGreaterThan(0);
  for (const [file, text] of sheets) expect(unlayeredRules(text, true), file).toEqual([]);
});
