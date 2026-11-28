/**
 * Emoji in an app's screens, said before the file is saved, with the icon to use instead: "rectangular cards with
 * emojis" was the first thing the owner named about the generated apps looking generic (28 Nov), and a starter that
 * brings lucide-react leaves no reason for one. Only screen files (.tsx, .jsx, .vue, .svelte, .html), only emoji the
 * change adds, refused once per file (the next try is written, so a model is never stuck on it), and never when the
 * person asked for emoji.
 */

const SCREEN = /\.(?:[jt]sx|vue|svelte|html?)$/i;
// Pictographs, with the variation selector and joiners that make one emoji of several code points.
const EMOJI = /\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic})*/gu;
/** Symbols that are text, not emoji: a copyright, a trademark, arrows and the like a page may well use. */
const TEXT_SYMBOLS = new Set(['©', '®', '™', '↔', '↕', '↩', '↪', '‼', '⁉', 'ℹ', '▪', '▫', '◻', '◼', '◽', '◾', '☑', '✔', '✖', '〰', '〽', '㊗', '㊙']);
const ASKED = /\bemoji|\bemoticon/i;

/** The icon from lucide-react for emoji models reach for most in apps. */
const ICON_FOR: Record<string, string> = {
  '🐶': 'Dog', '🐕': 'Dog', '🐱': 'Cat', '🐈': 'Cat', '🐾': 'PawPrint', '✂': 'Scissors', '💇': 'Scissors', '🛁': 'Bath', '🧼': 'Droplets',
  '📅': 'CalendarDays', '📆': 'CalendarDays', '🗓': 'CalendarDays', '⏰': 'AlarmClock', '🕒': 'Clock', '⏱': 'Timer', '⌛': 'Hourglass', '⏳': 'Hourglass',
  '💰': 'Wallet', '💵': 'Banknote', '💸': 'Banknote', '💳': 'CreditCard', '🧾': 'Receipt', '🏦': 'Landmark', '📈': 'TrendingUp', '📉': 'TrendingDown', '📊': 'ChartColumn',
  '📞': 'Phone', '📱': 'Smartphone', '📧': 'Mail', '✉': 'Mail', '💬': 'MessageCircle', '🔔': 'Bell', '📣': 'Megaphone',
  '✅': 'CircleCheck', '✔': 'Check', '❌': 'CircleX', '⚠': 'TriangleAlert', '❗': 'CircleAlert', '🚫': 'Ban', '🔒': 'Lock', '🔓': 'LockOpen',
  '⭐': 'Star', '🌟': 'Sparkles', '✨': 'Sparkles', '❤': 'Heart', '🔥': 'Flame', '🎉': 'PartyPopper', '🏆': 'Trophy', '🎯': 'Target',
  '🏠': 'House', '🏡': 'House', '🏪': 'Store', '🏬': 'Store', '🛒': 'ShoppingCart', '🛍': 'ShoppingBag', '📦': 'Package', '🚚': 'Truck', '🏷': 'Tag',
  '👤': 'User', '👥': 'Users', '🧑': 'User', '👨': 'User', '👩': 'User', '🎓': 'GraduationCap', '📚': 'BookOpen', '📖': 'BookOpen', '✏': 'Pencil', '📝': 'NotebookPen',
  '📍': 'MapPin', '🗺': 'Map', '🚗': 'Car', '✈': 'Plane', '🍽': 'Utensils', '☕': 'Coffee', '🍕': 'Pizza', '💊': 'Pill', '🩺': 'Stethoscope', '🦷': 'Smile', '💪': 'Dumbbell', '🏋': 'Dumbbell',
  '🔍': 'Search', '🔎': 'Search', '⚙': 'Settings', '🗑': 'Trash2', '➕': 'Plus', '➖': 'Minus', '🔄': 'RefreshCw', '📤': 'Upload', '📥': 'Download', '📄': 'FileText', '📋': 'ClipboardList', '📁': 'Folder', '🔗': 'Link', '💡': 'Lightbulb', '🎨': 'Palette', '📷': 'Camera', '🎵': 'Music', '🌙': 'Moon', '☀': 'Sun', '💎': 'Gem', '👋': 'Hand',
};

/** The emoji in a file's text, comments left out, each once, in order. */
export function emojiIn(content: string): string[] {
  const code = content.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:\\])\/\/.*$/gm, '$1').replace(/<!--[\s\S]*?-->/g, ' ');
  const found: string[] = [];
  for (const m of code.matchAll(EMOJI)) {
    const e = m[0];
    const base = e.replace(/️/g, '');
    if (TEXT_SYMBOLS.has(base) || /^[\d#*]$/.test(base)) continue;
    if (!found.includes(e)) found.push(e);
  }
  return found;
}

const refused = new Set<string>();

/**
 * Why a screen's new text is sent back, or undefined: the emoji it adds, and the lucide-react icons to use. `before` is
 * the file as it was (undefined for a new one), so emoji already there are not the change's fault.
 */
export function emojiProblem(path: string, before: string | undefined, after: string, request: string | undefined, shown: string): string | undefined {
  if (!SCREEN.test(path) || ASKED.test(request ?? '')) return undefined;
  const had = new Set(before === undefined ? [] : emojiIn(before));
  const added = emojiIn(after).filter((e) => !had.has(e));
  if (!added.length) return undefined;
  // Once a file: the next try is written whatever it holds, so a model is never stuck here.
  if (refused.has(path)) return undefined;
  refused.add(path);
  const icons = added
    .slice(0, 6)
    .map((e) => {
      const name = ICON_FOR[e.replace(/️/g, '')] ?? ICON_FOR[[...e][0]!];
      return name ? `${e} → ${name}` : `${e} → a fitting icon`;
    })
    .join(', ');
  return `Not written: ${shown} puts emoji in the app's screens (${icons}). Emoji make an app look generic and draw differently on every computer: use line icons from lucide-react instead, e.g. import { ${[...new Set(added.map((e) => ICON_FOR[e.replace(/️/g, '')] ?? ICON_FOR[[...e][0]!]).filter(Boolean))].slice(0, 4).join(', ') || 'Star'} } from 'lucide-react', and <Name className="size-4" aria-hidden /> where the emoji was. Send the file again with icons.`;
}
