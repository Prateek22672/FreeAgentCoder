import type { Workspace } from '../workspace/types';

/**
 * The kit's Icon draws a plain dot for a name it does not have, so a page asking for "heart" or "star" builds and shows
 * a dot (the pet salon's home page, 8 Dec: three of its feature icons were dots). Said when the file is written, with
 * the names the kit does have, so the closest one is chosen while the page is still in view.
 */

const USED = [/<Icon\b[^>]*?\bname=["']([a-z][a-z0-9-]*)["']/g, /\bicon=["']([a-z][a-z0-9-]*)["']/g, /\bicon:\s*["']([a-z][a-z0-9-]*)["']/g];
const cache = new Map<string, { at: number; names: Set<string> }>();

/** The icon names in the kit's src/components/ui.tsx nearest the file, or undefined when there is no kit. */
async function kitNames(ws: Workspace, abs: string): Promise<Set<string> | undefined> {
  let dir = ws.dirname(abs);
  for (let i = 0; i < 8; i++) {
    const ui = ws.join(ws.join(ws.join(dir, 'src'), 'components'), 'ui.tsx');
    const st = await ws.stat(ui).catch(() => null);
    if (st?.type === 'file') {
      const known = cache.get(ui);
      if (known && known.at === st.mtimeMs) return known.names;
      const text = await ws.readFile(ui).catch(() => '');
      const block = /const PATHS = \{([\s\S]*?)\n\}/.exec(text)?.[1];
      if (!block) return undefined;
      const names = new Set([...block.matchAll(/^\s*'?([a-z][a-z0-9-]*)'?\s*:/gm)].map((m) => m[1]!));
      cache.set(ui, { at: st.mtimeMs, names });
      return names;
    }
    if (!ws.relative(dir) || !ws.isInside(dir)) return undefined;
    const up = ws.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
  return undefined;
}

/** Whether the kit draws something for this name: itself, without its ending, or its first word (as Icon tries them). */
function drawn(name: string, names: ReadonlySet<string>): boolean {
  return names.has(name) || names.has(name.replace(/-[^-]+$/, '')) || names.has(name.split('-')[0]!);
}

/** A sentence for the tool's answer naming the icons this file asks for that the kit does not have, or ''. */
export async function kitIconNote(ws: Workspace, abs: string, content: string): Promise<string> {
  if (!/\.[jt]sx$/i.test(abs) || !/\bicon\b|<Icon\b/i.test(content)) return '';
  const names = await kitNames(ws, abs);
  if (!names?.size) return '';
  const missing = new Set<string>();
  for (const pattern of USED) for (const m of content.matchAll(pattern)) if (!drawn(m[1]!, names)) missing.add(m[1]!);
  if (!missing.size) return '';
  const list = [...missing];
  return ` The kit's Icon has no ${list.map((n) => `"${n}"`).join(', ')}, so ${list.length === 1 ? 'it shows' : 'they show'} as a plain dot. Its icons: ${[...names].join(', ')}. Use the closest of these instead.`;
}
