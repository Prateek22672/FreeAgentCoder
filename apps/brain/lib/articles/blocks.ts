import type { Art } from './art';
import type { Block } from './existing';

/** The parts a guide is written with. */
export const p = (text: string): Block => ({ type: 'p', text });
export const h2 = (text: string): Block => ({ type: 'h2', text });
export const ul = (items: string[]): Block => ({ type: 'ul', items });
export const ol = (items: string[]): Block => ({ type: 'ol', items });
export const table = (headers: string[], rows: string[][]): Block => ({ type: 'table', headers, rows });
export const callout = (text: string): Block => ({ type: 'callout', text });
export const art = (drawing: Art, caption?: string): Block => ({ type: 'art', art: drawing, ...(caption ? { caption } : {}) });

export const MARKETPLACE = 'https://marketplace.visualstudio.com/items?itemName=PrateekKoratala.freeagentcoder';

/** On every page that names another company. */
export const OURS = callout(
    'We make FreeAgentCoder, so read this page knowing that. It is not affiliated with, or endorsed by, any other company named here. Facts about other products were read on their own pages on 25 December 2026 and may change.',
);
