/**
 * The project around a kit's screens: a small Vite + React app in JavaScript. Every kit (shop, fees, bookings) is its
 * screens in src/desk/ plus these files.
 */

export interface KitInput {
  name: string;
  packageName: string;
  description: string;
  request: string;
  favicon: string;
  /** A reference design to wear by its id, instead of the one chosen for the request (the kit lab, tests). */
  design?: string;
  /**
   * Sign-in, with each account's desk kept on the server, not in the browser: the screens in client/, under the
   * full-stack starter's server (scaffold.ts deskServerFiles). The jewellery shop "with sign-in" of 16 Dec skipped the
   * kit for the full-stack starter and was still writing its screens by hand after 45 minutes.
   */
  accounts?: boolean;
}

/** Where a kit's screens are, how it saves, and how to run it, for what the model is told. */
export function kitPlace(folder: string, accounts = false): { cd: string; saved: string; run: string } {
  const cd = `${folder === '.' ? '' : `${folder}/`}${accounts ? 'client/' : ''}`;
  return accounts
    ? {
        cd,
        saved: 'Sign-up, sign-in and sign-out come first (a sign-in screen in the design, the account and Sign out at the foot of the menu), and each account\'s desk is saved on the server (server/src/routes/desk.ts, GET and PUT /api/desk; client/src/desk/saved.js sends what changed).',
        run: `Full-stack: client/ (the desk, Vite + React, JavaScript) and server/ (Express, TypeScript, MongoDB; sign-in in server/src/routes/auth.ts). npm run dev ${folder === '.' ? '' : `in ${folder} `}runs both (API 4000, page 5173); with no MONGODB_URI a development MongoDB starts by itself, with a demo account demo@example.com / Demo-pass-123. Before finishing, leave the app running (npm run dev in the background): FreeAgentCoder signs up a test account and signs in itself to check it.`,
      }
    : { cd, saved: 'Everything is saved in the browser.', run: '' };
}

/** The desk's own part of the server: GET and PUT /api/desk, each account's desk in parts (items, bills, log…). */
export const DESK_SERVER_FILES: Record<string, string> = {
  'server/src/models/desk.ts': String.raw`import mongoose from 'mongoose';

/**
 * A part of a user's desk (its items, its bills, its log…), kept as the JSON the client sent: the desk's rules live in
 * the client (client/src/desk/), and the server keeps each part for its owner. One document a part, so a sale sends the
 * parts it changed, not the whole desk; a part holds up to 16 MB.
 */
const deskPartSchema = new mongoose.Schema(
  {
    owner: { type: String, required: true },
    part: { type: String, required: true },
    json: { type: String, required: true },
  },
  { timestamps: true },
);
deskPartSchema.index({ owner: 1, part: 1 }, { unique: true });

export const DeskPart = mongoose.model('DeskPart', deskPartSchema);
`,
  'server/src/routes/desk.ts': String.raw`import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';
import { DeskPart } from '../models/desk.js';

/** GET /api/desk: the signed-in user's desk, part by part ({} for a new account, which then starts with examples). */
export interface DeskAnswer {
  data: Record<string, unknown>;
}

export const desk = Router();
desk.use(requireAuth);

desk.get('/', async (_req, res) => {
  const parts = await DeskPart.find({ owner: res.locals.userId }).lean();
  const data: Record<string, unknown> = {};
  for (const part of parts) data[part.part] = JSON.parse(part.json);
  res.json({ data } satisfies DeskAnswer);
});

const saveBody = z.object({ parts: z.record(z.string(), z.unknown()) });

/** PUT /api/desk { parts: { items: [...], invoices: [...] } }: the parts that changed, each saved whole. */
desk.put('/', validateBody(saveBody), async (req, res) => {
  const { parts } = req.body as z.infer<typeof saveBody>;
  const names = Object.keys(parts);
  if (!names.length) {
    res.status(204).end();
    return;
  }
  if (names.length > 40 || names.some((name) => !/^[A-Za-z][\w-]{0,40}$/.test(name))) throw new HttpError(400, 'Those are not parts of a desk.');
  await DeskPart.bulkWrite(
    names.map((part) => ({
      updateOne: { filter: { owner: res.locals.userId, part }, update: { $set: { json: JSON.stringify(parts[part] ?? null) } }, upsert: true },
    })),
  );
  res.status(204).end();
});
`,
};

/** The project files that stay at the root of a desk with accounts; the rest is the client, in client/. */
const AT_ROOT = new Set(['README.md', '.gitignore', 'AGENTS.md', 'DESIGN.md']);

/**
 * What a later chat reads instead of the files: AGENTS.md (where each thing is) and DESIGN.md (the look, in the format
 * ui-skills and Google's design.md read). Without them "change the colour" or "add a field" began by reading the app.
 */
function notes(name: string, css: string, checks: string, accounts = false, has: string[] = []): Record<string, string> {
  const theme = /The app's design: (.*?)\. Change/.exec(css)?.[1] ?? 'its own';
  const root = /:root \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? '';
  const tokens = [...root.matchAll(/^\s*--([a-z0-9-]+): (.+);$/gm)].map((m) => [m[1]!, m[2]!] as const);
  const group = (want: (key: string, value: string) => boolean) => tokens.filter(([key, value]) => want(key, value)).map(([key, value]) => `  ${key}: ${JSON.stringify(value)}`);
  // What is built already, read with every later request: on 16 Dec "now add pricing margins" to a shop that had them
  // read and ran the app for 83 steps and about 2M tokens to find that out, and changed nothing.
  const built = has.length
    ? ['## What it already does', '', 'Built and tested. A request for one of these is already met: say where it is and how to use it, and change only what is still missing.', '', ...has.map((line) => `- ${line}`), '']
    : [];
  if (accounts) {
    const plain = notes(name, css, checks);
    return {
      'DESIGN.md': plain['DESIGN.md']!.replace('at the top of src/design.css', 'at the top of client/src/design.css'),
      'AGENTS.md': [
        `# ${name}: how this project is built`,
        '',
        'Full-stack: client/ (Vite and React, JavaScript: the desk) and server/ (Express 5, TypeScript, zod, MongoDB with Mongoose), with sign-up, sign-in and sign-out ready. `npm run dev` here runs both: the API on 4000, the page on 5173 (it sends /api to the API).',
        '',
        '- Screens: client/src/desk/pages/, listed in client/src/desk/DeskApp.jsx.',
        '- Settings and starting data: client/src/desk/config.js.',
        `- Rules (${checks}): client/src/desk/, checked by npm test in client/.`,
        "- Saving: each account's desk is kept on the server, part by part (server/src/routes/desk.ts, GET and PUT /api/desk); client/src/desk/saved.js sends the parts that changed and says when one is not saved.",
        '- Sign-in: server/src/routes/auth.ts and client/src/desk/SignIn.jsx. With no MONGODB_URI a development MongoDB starts by itself (its data in server/.data), with a demo account demo@example.com / Demo-pass-123.',
        '- The look: DESIGN.md (client/src/design.css, then client/src/desk/desk.css).',
        '',
        'After a change: npm test in client/, then npm run build here.',
        '',
        ...built,
      ].join('\n'),
    };
  }
  return {
    'DESIGN.md': [
      '---',
      `name: ${JSON.stringify(name)}`,
      'colors:',
      ...group((_, value) => value.startsWith('#')),
      'typography:',
      ...group((key) => key.startsWith('font')),
      'rounded:',
      ...group((key) => key.startsWith('radius')),
      '---',
      '',
      `## The design: ${theme}`,
      '',
      'A side menu with labels on a computer, a tab bar along the bottom on a phone. Solid colours, no gradients.',
      'These values are CSS variables at the top of src/design.css: change them there, and use var(--accent), var(--surface)… in anything new, never a raw colour or font.',
      'Parts to reuse: .app, .side and .main (the frame), .head, .card, .stats with .stat, .list with .row, .badge, .btn with .primary or .quiet, .fields, table.desk-cards.',
      '',
    ].join('\n'),
    'AGENTS.md': [
      `# ${name}: how this project is built`,
      '',
      'Vite and React (JavaScript), everything saved in the browser.',
      '',
      '- Screens: src/desk/pages/, listed in src/desk/DeskApp.jsx.',
      '- Settings and starting data: src/desk/config.js.',
      `- Rules (${checks}): src/desk/, checked by npm test.`,
      '- The look: DESIGN.md (src/design.css, then src/desk/desk.css).',
      '',
      'After a change: npm test, then npm run build.',
      '',
      ...built,
    ].join('\n'),
  };
}

export function appFiles(
  input: KitInput,
  kit: { css: string; desk: Record<string, string>; config: string; test: string; checks: string; has?: string[] },
): Record<string, string> {
  const title = input.name.replace(/[&<>"]/g, '');
  const app = browserApp(input, kit, title);
  if (!input.accounts) return app;
  const client = Object.fromEntries(Object.entries(app).filter(([file]) => !AT_ROOT.has(file)).map(([file, text]) => [`client/${file}`, text]));
  const manifest = JSON.parse(app['package.json']!) as Record<string, unknown>;
  return {
    ...client,
    'client/package.json': `${JSON.stringify({ ...manifest, name: `${input.packageName}-client` }, null, 2)}\n`,
    'client/vite.config.js':
      "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\n// The server hands out the built app; in development the page sends /api to the server on 4000, so there is no CORS.\nexport default defineConfig({ base: './', plugins: [react()], server: { proxy: { '/api': 'http://localhost:4000' } } });\n",
    'client/src/main.jsx':
      "import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport './design.css';\nimport { openDesk } from './desk/saved.js';\n\nconst root = createRoot(document.getElementById('root'));\n\n// Who is signed in decides what opens: their desk, kept on the server, or the sign-in screen.\nopenDesk().then(async ({ user, problem }) => {\n  const Screen = user ? (await import('./App.jsx')).default : (await import('./desk/SignIn.jsx')).default;\n  root.render(\n    <StrictMode>\n      <Screen problem={problem} />\n    </StrictMode>,\n  );\n});\n",
    'README.md': `# ${input.name}\n\n${input.description}\n\n## Run it\n\n\`\`\`\nnpm install\nnpm install --prefix client\nnpm install --prefix server\nnpm run dev\n\`\`\`\n\nThe page is on http://localhost:5173 and the API on 4000. With no \`MONGODB_URI\` a development MongoDB starts by itself (its data in \`server/.data\`), with a demo account: demo@example.com, password Demo-pass-123.\n\n\`npm test\` in \`client/\` checks ${kit.checks}. \`npm run build\` builds the server and the page.\n\n## Put it online\n\nOne server for everything (Render, Railway, Fly.io or any Node host): build command \`npm install && npm install --prefix client && npm install --prefix server && npm run build\`, start command \`npm start\`. Set \`NODE_ENV=production\`, \`MONGODB_URI\` (a MongoDB Atlas database) and \`SESSION_SECRET\` (32 or more random characters) in the host's settings.\n\n## Change it\n\nThe name, money, and starting data are in \`client/src/desk/config.js\`. Each account's desk is saved on the server.\n`,
    '.gitignore': 'node_modules\ndist\n.env\n.env.local\n*.log\n.data\n',
    ...notes(input.name, kit.css, kit.checks, true, kit.has),
  };
}

function browserApp(input: KitInput, kit: { css: string; desk: Record<string, string>; config: string; test: string; checks: string; has?: string[] }, title: string): Record<string, string> {
  return {
    'package.json': `${JSON.stringify(
      {
        name: input.packageName,
        private: true,
        version: '0.1.0',
        type: 'module',
        scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview', test: `node --test ${kit.test}` },
        dependencies: { react: '^19.3.0', 'react-dom': '^19.3.0' },
        devDependencies: { '@vitejs/plugin-react': '^6.3.0', vite: '^8.4.0' },
      },
      null,
      2,
    )}\n`,
    'vite.config.js': "import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\n// Relative paths, so the built app opens from any folder of any host.\nexport default defineConfig({ base: './', plugins: [react()] });\n",
    'index.html': `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />\n    <link rel="icon" type="image/svg+xml" href="./favicon.svg" />\n    <title>${title}</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n`,
    'public/favicon.svg': input.favicon,
    'src/main.jsx': "import { StrictMode } from 'react';\nimport { createRoot } from 'react-dom/client';\nimport './design.css';\nimport App from './App.jsx';\n\ncreateRoot(document.getElementById('root')).render(\n  <StrictMode>\n    <App />\n  </StrictMode>,\n);\n",
    'src/design.css': kit.css,
    'src/App.jsx': "import DeskApp from './desk/DeskApp.jsx';\n\n/** The app's screens (src/desk/), with their settings and starting data in src/desk/config.js. */\nexport default function App() {\n  return <DeskApp />;\n}\n",
    ...kit.desk,
    'src/desk/config.js': kit.config,
    'README.md': `# ${input.name}\n\n${input.description}\n\n## Run it\n\n\`\`\`\nnpm install\nnpm run dev\n\`\`\`\n\n\`npm test\` checks ${kit.checks}. \`npm run build\` makes \`dist/\`.\n\n## Put it online\n\nVercel, Netlify or Cloudflare Pages: build command \`npm run build\`, output folder \`dist\`. No server and no environment variables are needed.\n\n## Change it\n\nThe name, money, and starting data are in \`src/desk/config.js\`. Everything typed in the app is kept in that browser.\n`,
    '.gitignore': 'node_modules\ndist\n.env\n*.log\n',
    ...notes(input.name, kit.css, kit.checks, false, kit.has),
  };
}
