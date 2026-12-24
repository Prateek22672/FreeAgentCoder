import { describe, expect, it } from 'vitest';
import { pageReloads } from '../src/util/routerImports';

const app = (body: string) => `import { NavLink, Outlet } from 'react-router';\n${body}`;

describe('a screen change that loads a whole new page (15 Dec: the shop upgrade opened on "Not found")', () => {
  it('is found in a hand-made redirect, a path set on window.location and a plain link to a screen', () => {
    expect(pageReloads('src/App.jsx', app('function Navigate({ to }) { window.location.href = to; return null; }'))).toContain('window.location');
    expect(pageReloads('src/pages/Returns.tsx', app("window.location.assign('/invoices');"))).toContain('window.location');
    expect(pageReloads('src/pages/Home.jsx', app('return <a href="/billing">Billing</a>;'))).toContain('<a href=');
  });

  it('leaves alone links that leave the app, files, the home page, reading the address and apps with no router', () => {
    expect(pageReloads('src/a.jsx', app("window.location.href = `https://wa.me/${phone}`; window.location.href = mail; window.location.href = '/';"))).toBeUndefined();
    expect(pageReloads('src/a.jsx', app('return <a href="/price-list.pdf">Prices</a>;'))).toBeUndefined();
    expect(pageReloads('src/a.jsx', app("if (window.location.href === '/billing') open();"))).toBeUndefined();
    expect(pageReloads('src/a.jsx', "function Navigate({ to }) { window.location.href = to; }")).toBeUndefined();
    expect(pageReloads('README.md', app("window.location.href = '/billing'"))).toBeUndefined();
  });
});
