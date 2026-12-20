import { describe, expect, it } from 'vitest';
import { asksRestyle, asksUiOnly, notUiCommand, notUiFile } from '../src/util/restyle';

// Worded like the real ask of 20 Dec, and the ways people say it.
const REAL = "can you improve the UI of my existing site? it's a pdf reader. only change UI's and make sure nothing breaks";

describe('a request to make an existing site look better', () => {
  it('is told apart from a new build and from other work', () => {
    expect(asksRestyle(REAL)).toBe(true);
    expect(asksRestyle('make the landing page look premium with smooth scroll and blur animations')).toBe(true);
    expect(asksRestyle('redesign my portfolio, it looks dated')).toBe(true);
    expect(asksRestyle('add some animations to the website')).toBe(true);
    expect(asksRestyle('build me a new website for my bakery')).toBe(false);
    expect(asksRestyle('create a modern landing page for a dentist')).toBe(false);
    expect(asksRestyle('fix the login bug')).toBe(false);
    expect(asksRestyle('improve the performance of the api')).toBe(false);
  });

  it('hears when the person draws the line at the look', () => {
    expect(asksUiOnly(REAL)).toBe(true);
    expect(asksUiOnly('polish the design only')).toBe(true);
    expect(asksUiOnly('just the UI please, do not touch the backend')).toBe(true);
    expect(asksUiOnly("redesign it but don't break anything")).toBe(true);
    expect(asksUiOnly('improve the UI')).toBe(false);
  });
});

describe('what a UI-only change may touch', () => {
  it('pages, components, stylesheets and pictures, and nothing of the workings or the setup', () => {
    for (const file of ['src/pages/Home.jsx', 'src/index.css', 'src/components/Navbar.jsx', 'src/App.jsx', 'public/hero.webp', 'index.html', 'src/styles/book.css']) expect(notUiFile(file, '')).toBeUndefined();
    expect(notUiFile('package.json', '')).toMatch(/setup/);
    expect(notUiFile('.env', '')).toMatch(/setup/);
    expect(notUiFile('vite.config.js', '')).toMatch(/setup/);
    expect(notUiFile('src/lib/api.js', '')).toMatch(/lib\//);
    expect(notUiFile('src/hooks/useAuth.js', '')).toMatch(/hooks\//);
    expect(notUiFile('books-backend/server.js', '')).toMatch(/server/);
    expect(notUiFile('app/api/books/route.ts', '')).toMatch(/api\//);
    expect(notUiFile('web/src/App.jsx', 'web')).toBeUndefined();
    expect(notUiFile('api/index.js', 'web')).toMatch(/outside/);
  });

  it('may install what is listed and run the site, but not add packages, reset files or delete', () => {
    for (const ok of ['npm install', 'npm ci', 'npm install --legacy-peer-deps', 'npm run dev', 'npm run build', 'npx vite build']) expect(notUiCommand(ok)).toBeUndefined();
    expect(notUiCommand('npm install framer-motion')).toMatch(/packages/);
    expect(notUiCommand('npm i -D tailwindcss@3')).toMatch(/packages/);
    expect(notUiCommand('pnpm add gsap')).toMatch(/packages/);
    expect(notUiCommand('npx @tailwindcss/upgrade')).toMatch(/setup/);
    expect(notUiCommand('git checkout src/index.css')).toMatch(/undone from the panel/);
    expect(notUiCommand('rm -rf src/styles')).toMatch(/deleted/);
    expect(notUiCommand('cd src && del old.css')).toMatch(/deleted/);
  });
});
