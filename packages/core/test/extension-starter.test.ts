import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { extensionFiles, extensionNextSteps } from '../src/node/extensionStarter';
import { checksFor, nextSteps } from '../src/node/scaffold';

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function write(files: Record<string, string>): string {
  dir = mkdtempSync(path.join(tmpdir(), 'fac-extension-'));
  for (const [relative, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, relative)), { recursive: true });
    writeFileSync(path.join(dir, relative), content);
  }
  return dir;
}

const check = (root: string) => spawnSync(process.execPath, [path.join(root, 'scripts', 'check.mjs')], { encoding: 'utf8' });

describe('the browser extension starter', () => {
  it('is Manifest V3, asks for little, and checks out as written', () => {
    const files = extensionFiles('Page Reader', 'Counts the words on any page you open, and lists its headings.', 'page-reader');
    const manifest = JSON.parse(files['manifest.json']!);
    expect(manifest).toMatchObject({ manifest_version: 3, background: { service_worker: 'background.js' }, action: { default_popup: 'popup/popup.html' } });
    expect(manifest.permissions).toEqual(['storage', 'activeTab', 'scripting']);
    const root = write(files);
    // Every script it writes is valid JavaScript.
    for (const file of ['background.js', 'content.js', 'popup/popup.js', 'options/options.js', 'scripts/check.mjs']) {
      execFileSync(process.execPath, ['--check', path.join(root, file)]);
    }
    const ok = check(root);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain('The extension checks out');
  });

  it('finds what keeps an extension from loading or passing review', () => {
    const files = extensionFiles('Page Reader', 'x', 'page-reader');
    const manifest = JSON.parse(files['manifest.json']!);
    delete manifest.background.service_worker;
    manifest.background.scripts = ['background.js'];
    manifest.browser_action = { default_popup: 'popup/popup.html' };
    manifest.options_page = 'settings.html';
    manifest.host_permissions = ['<all_urls>'];
    files['manifest.json'] = JSON.stringify(manifest);
    files['popup/popup.html'] = files['popup/popup.html']!.replace('</main>', '</main><script>alert(1)</script><script src="https://cdn.example.com/lib.js"></script><button onclick="go()">Go</button>');
    files['content.js'] += '\neval("1");\n';
    const result = check(write(files));
    expect(result.status).toBe(1);
    const said = result.stderr;
    expect(said).toContain('browser_action is Manifest V2');
    expect(said).toContain('background.scripts and background.page are Manifest V2');
    expect(said).toContain('manifest.json names settings.html, which is not in the folder');
    expect(said).toContain('popup/popup.html has an inline <script>');
    expect(said).toContain('popup/popup.html loads a script from the web');
    expect(said).toContain('popup/popup.html has an inline event handler');
    expect(said).toContain('content.js uses eval');
    expect(result.stdout).toContain('Warning: It asks for every site');
  });

  it('is checked with npm run check, and told to keep to Manifest V3 and the least permissions', () => {
    expect(checksFor('extension', '/w/reader').map((s) => s.command)).toEqual(['npm run check']);
    const next = nextSteps('extension', 'reader');
    expect(next).toBe(extensionNextSteps('reader'));
    expect(next).toContain('never background.scripts');
    expect(next).toContain('activeTab with scripting');
    expect(next).toContain('Load unpacked');
  });
});
