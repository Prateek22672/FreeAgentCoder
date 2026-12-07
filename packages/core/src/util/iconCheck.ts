import type { Workspace } from '../workspace/types';

/**
 * Icon names a model makes up, or remembers from an older lucide-react (AlertCircle → CircleAlert, Home → House),
 * fail only when the page loads: "does not provide an export named …". This reads the names the installed
 * lucide-react really exports and, before the file is saved, rewrites a wrong one to the real icon under the name the
 * file uses (`import { CircleAlert as AlertCircle }`), so every use of it keeps working. Brand icons (Twitter, Github,
 * Facebook…) were removed from lucide: those are named, not guessed at.
 */

const IMPORT = /import\s*\{([^}]*)\}\s*from\s*(['"])lucide-react\2/g;
const BRANDS = new Set(['twitter', 'facebook', 'instagram', 'linkedin', 'github', 'gitlab', 'youtube', 'twitch', 'dribbble', 'figma', 'slack', 'discord', 'codepen', 'chrome', 'pocket', 'framer', 'trello', 'whatsapp', 'tiktok', 'reddit', 'pinterest', 'apple', 'google', 'microsoft']);
/** Words models use for icons lucide names differently. */
const SYNONYMS: Record<string, string> = { hamburger: 'Menu', burger: 'Menu', close: 'X', cross: 'X', cog: 'Settings', gear: 'Settings', trash: 'Trash2', delete: 'Trash2', remove: 'Trash2', edit: 'Pencil', pen: 'Pencil', profile: 'User', avatar: 'CircleUser', logout: 'LogOut', signout: 'LogOut', login: 'LogIn', signin: 'LogIn', email: 'Mail', envelope: 'Mail', notification: 'Bell', notifications: 'Bell', cart: 'ShoppingCart', basket: 'ShoppingBasket', dollar: 'DollarSign', money: 'Banknote', location: 'MapPin', pin: 'MapPin', time: 'Clock', date: 'Calendar', warning: 'TriangleAlert', error: 'CircleX', success: 'CircleCheck', info: 'Info', dashboard: 'LayoutDashboard', more: 'Ellipsis', options: 'EllipsisVertical', like: 'Heart', favorite: 'Heart', favourite: 'Heart', share: 'Share2', add: 'Plus', minus: 'Minus', loader: 'LoaderCircle', spinner: 'LoaderCircle', expand: 'Maximize2', collapse: 'Minimize2' };

const cache = new Map<string, { at: number; names: Set<string> }>();

/** The names the lucide-react nearest to a file exports, or undefined when it is not installed. */
async function lucideNames(ws: Workspace, from: string): Promise<Set<string> | undefined> {
  let dir = ws.dirname(from);
  for (;;) {
    const pkgDir = ws.join(ws.join(dir, 'node_modules'), 'lucide-react');
    const pkgFile = ws.join(pkgDir, 'package.json');
    const st = await ws.stat(pkgFile);
    if (st?.type === 'file') {
      const known = cache.get(pkgFile);
      if (known && known.at === st.mtimeMs) return known.names;
      const pkg = JSON.parse(await ws.readFile(pkgFile)) as { types?: string; typings?: string };
      const types = await ws.readFile(ws.join(pkgDir, pkg.types ?? pkg.typings ?? 'dist/lucide-react.d.ts')).catch(() => '');
      const names = new Set<string>();
      for (const block of types.matchAll(/export\s*\{([^}]*)\}/g)) {
        for (const item of block[1]!.split(',')) {
          const name = item.trim().split(/\s+as\s+/).pop()?.replace(/^type\s+/, '').trim();
          if (name) names.add(name);
        }
      }
      for (const m of types.matchAll(/declare const (\w+)/g)) names.add(m[1]!);
      if (!names.size) return undefined;
      cache.set(pkgFile, { at: st.mtimeMs, names });
      return names;
    }
    if (!ws.isInside(dir) || ws.relative(dir) === '') return undefined;
    const up = ws.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

const words = (name: string) => name.replace(/Icon$/, '').replace(/^Lucide/, '').split(/(?=[A-Z0-9])/).map((w) => w.toLowerCase());

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const keep = row[j]!;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = keep;
    }
  }
  return row[b.length]!;
}

/** The real icon a wrong name most likely meant, or undefined when nothing is close enough. */
export function nearestIcon(name: string, names: ReadonlySet<string>): string | undefined {
  const lower = name.toLowerCase();
  const plain = name.replace(/Icon$/, '').replace(/^Lucide/, '');
  const byCase = [...names].find((n) => n.toLowerCase() === lower || n.toLowerCase() === plain.toLowerCase());
  if (byCase) return byCase;
  const synonym = SYNONYMS[plain.toLowerCase()];
  if (synonym && names.has(synonym)) return synonym;
  // The same words in another order: AlertCircle → CircleAlert.
  const key = words(plain).sort().join(' ');
  const reordered = [...names].find((n) => !/Icon$|^Lucide/.test(n) && words(n).sort().join(' ') === key);
  if (reordered) return reordered;
  if (plain.length < 5) return undefined;
  let best: { n: string; d: number } | undefined;
  for (const n of names) {
    if (/Icon$|^Lucide/.test(n) || Math.abs(n.length - plain.length) > 2) continue;
    const d = distance(plain.toLowerCase(), n.toLowerCase());
    if (d <= 2 && (!best || d < best.d)) best = { n, d };
  }
  return best?.n;
}

/** The content with wrong lucide-react names mapped to real icons, what was fixed, and what has no real icon. */
export async function fixIconImports(ws: Workspace, abs: string, content: string): Promise<{ content: string; fixed: string[]; unknown: string[] }> {
  if (!/lucide-react/.test(content) || !/\.[cm]?[jt]sx?$/i.test(abs)) return { content, fixed: [], unknown: [] };
  const names = await lucideNames(ws, abs);
  if (!names) return { content, fixed: [], unknown: [] };
  const fixed: string[] = [];
  const unknown: string[] = [];
  const out = content.replace(IMPORT, (whole, list: string, quote: string) => {
    let changed = false;
    const items = list.split(',').map((raw) => {
      const item = raw.trim();
      if (!item || /^type\s/.test(item)) return raw;
      const [imported, local] = item.split(/\s+as\s+/).map((s) => s.trim()) as [string, string | undefined];
      if (names.has(imported)) return raw;
      const real = BRANDS.has(imported.replace(/Icon$/, '').toLowerCase()) ? undefined : nearestIcon(imported, names);
      if (!real) {
        unknown.push(imported);
        return raw;
      }
      changed = true;
      fixed.push(`${imported} → ${real}`);
      return raw.replace(item, `${real} as ${local ?? imported}`);
    });
    return changed ? `import {${items.join(',')}} from ${quote}lucide-react${quote}` : whole;
  });
  return { content: out, fixed, unknown };
}

/** One line for the tool's reply; empty when every icon is real. */
export function iconNote(found: { fixed: string[]; unknown: string[] }): string {
  const parts: string[] = [];
  if (found.fixed.length) parts.push(`Icon names lucide-react does not have were mapped to real ones (${found.fixed.slice(0, 6).join(', ')}); the names in the file still work.`);
  if (found.unknown.length) {
    parts.push(
      `lucide-react has no icon ${found.unknown.slice(0, 6).map((n) => `"${n}"`).join(', ')}${found.unknown.some((n) => BRANDS.has(n.replace(/Icon$/, '').toLowerCase())) ? ' (brand logos were removed from lucide: draw them as a small inline SVG)' : ''}: pick another icon, or the page will not load.`,
    );
  }
  return parts.length ? ` ${parts.join(' ')}` : '';
}
