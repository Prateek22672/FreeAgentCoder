/**
 * Changing the look of a site that already exists ("improve the UI of my site, only the UI, don't break anything"). On
 * 20 Dec 2026 a real user's run of this took 7.7M tokens and left the site worse: it rewrote the stylesheet, reordered
 * package.json and patched forward for an hour. These read the ask, and say what such a task may touch and run.
 */

const BETTER =
  /\b(?:improve|enhance|polish|redesign|re-?style|revamp|refresh|moderni[sz]e|upgrade|beautify|elevate|refine|rework|uplift|better|nicer|prettier|premium|sleek|smooth(?:er)?|animat(?:e|ed|ion|ions)|motion|blur(?:ry)?|parallax|glass(?:morphism)?)\b/i;
const SURFACE = /\b(?:ui|ux|design|look|looks|style|styles|styling|visuals?|interface|site|website|web ?site|landing|pages?|homepage|theme|layout|feel|scroll(?:ing)?|animations?|effects?|front-?end)\b|\bui's\b/i;
// "Make the landing page look premium" is the page that is there; "make a landing page" is a new one.
const NEW = /\b(?:build|create|make|start|generate|scaffold)\s+(?:me\s+|us\s+)?(?:a|an|another)\s+(?:\w+\s+){0,3}(?:site|website|app|page|landing|project)\b/i;

/** The request asks to make an existing site look or move better, not to build a new one. */
export function asksRestyle(prompt: string): boolean {
  return BETTER.test(prompt) && SURFACE.test(prompt) && !NEW.test(prompt);
}

const ONLY_UI =
  /\b(?:only|just)\s+(?:change|touch|edit|update|improve|work on)?\s*(?:the\s+)?(?:ui|ui's|ux|design|look|looks|styles?|styling|css|visuals?|front-?end)\b|\b(?:ui|design|styling|css)[- ]only\b|\b(?:don'?t|do not|without|never)\s+(?:break|breaking|touch|touching|chang\w*)\s+(?:anything|the (?:logic|backend|functionality|features?|code)|other)|\bnothing (?:else|breaks?)\b|\bmake sure (?:nothing|it doesn'?t) break/i;

/** The person drew the line: the look changes and nothing else. */
export function asksUiOnly(prompt: string): boolean {
  return ONLY_UI.test(prompt);
}

/** Folders that hold the site's workings, not its look. */
const LOGIC_DIR = /^(?:lib|libs|api|apis|services?|store|stores|redux|state|utils?|helpers|hooks|context|contexts|providers|server|servers|backend|models?|routes|middlewares?|controllers?|config|db|database|prisma|supabase|migrations|scripts|python|functions|workers?|schemas?|types)$/i;
const BACKEND_TOP = /(?:^|[-_.])(?:backend|server|api)$/i;
const LOGIC_FILE =
  /^(?:package(?:-lock)?\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.env.*|vite\.config\.\w+|next\.config\.\w+|nuxt\.config\.\w+|svelte\.config\.\w+|astro\.config\.\w+|tsconfig.*\.json|jsconfig\.json|eslint\.config\.\w+|\.eslintrc.*|postcss\.config\.\w+|vercel\.json|netlify\.toml|dockerfile|docker-compose.*|\.gitignore|\.npmrc|middleware\.[jt]s)$/i;
const UI_EXT = /\.(?:css|scss|sass|less|pcss|[cm]?[jt]sx?|vue|svelte|astro|html?|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|mdx?)$/i;

/**
 * Why a file is outside a UI-only change, or undefined when it is part of the look. `file` is from the workspace root
 * with forward slashes; `site` is the site's folder ('' for the workspace).
 */
export function notUiFile(file: string, site: string): string | undefined {
  const parts = file.split('/').filter(Boolean);
  const name = parts[parts.length - 1] ?? '';
  if (site && !file.startsWith(`${site}/`)) return 'outside the site';
  if (!site && parts.length > 1 && BACKEND_TOP.test(parts[0]!)) return 'part of the server';
  if (LOGIC_FILE.test(name)) return 'the project\'s setup';
  const inner = site ? parts.slice(site.split('/').length, -1) : parts.slice(0, -1);
  const logic = inner.find((dir) => LOGIC_DIR.test(dir));
  if (logic) return `in ${logic}/, the site's workings`;
  if (!UI_EXT.test(name)) return 'not part of the look';
  // A route handler or server code beside the pages (Next.js route.ts, a server action file).
  if (/^(?:route|actions?)\.[jt]s$/i.test(name)) return 'server code';
  return undefined;
}

/** Why a command is outside a UI-only change, or undefined. Installing what is already listed (npm install, npm ci) is fine. */
export function notUiCommand(command: string): string | undefined {
  const cmd = command.trim();
  if (/\b(?:npm|pnpm|yarn|bun)\s+(?:i|install|add|remove|rm|uninstall|un|update|up|upgrade)\s+(?:-[\w-]+\s+)*[@\w]/i.test(cmd) && !/\b(?:npm|pnpm|yarn|bun)\s+(?:i|install)\s+(?:--?[\w-]+(?:=\S+)?\s*)*$/i.test(cmd)) {
    return "the project's packages stay as they are (for motion, add_motion needs none)";
  }
  if (/\bnpx\s+(?:-y\s+)?(?:@tailwindcss\/upgrade|tailwindcss\s+init|shadcn(?:-ui)?(?:@\S+)?\s+(?:init|add))/i.test(cmd)) return "the project's setup stays as it is";
  if (/\bgit\s+(?:checkout|reset|restore|clean|stash|rebase|revert)\b/i.test(cmd)) return 'its history and files are not reset by hand (every change here can be undone from the panel)';
  if (/(?:^|[;&|]\s*)(?:rm|del|erase|rmdir|rd|Remove-Item|ri)\s/i.test(cmd)) return 'nothing is deleted in a change to the look';
  return undefined;
}
