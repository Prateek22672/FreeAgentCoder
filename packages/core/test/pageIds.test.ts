import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readAsk } from '../src/design/index';
import { landingKind } from '../src/design/sections';
import { missingIds, pageIdNote } from '../src/node/pageIds';

describe("a plain page's scripts looking for elements it does not have (21 Nov: 8 found one at a time, 100 steps)", () => {
  it('lists every missing id at once', () => {
    const page = '<main><section id="home"></section><span id="current-date">Loading...</span><button id="add-btn"></button></main>';
    const script = "const a = document.getElementById('view-landing'); const b = document.querySelector('#nav-toggle'); document.getElementById('current-date'); document.querySelectorAll('#view-landing'); document.getElementById('add-btn');";
    expect(missingIds([page], [script])).toEqual(['view-landing', 'nav-toggle']);
  });

  it('counts ids a script makes itself', () => {
    const script = "list.innerHTML = `<li id=\"row-1\"></li>`; const d = document.createElement('div'); d.id = 'toast'; document.getElementById('row-1'); document.getElementById('toast');";
    expect(missingIds(['<ul></ul>'], [script])).toEqual([]);
  });

  it('says so after a write in a plain site, and stays quiet in a project with package.json', async () => {
    const site = mkdtempSync(path.join(tmpdir(), 'fac-page-'));
    writeFileSync(path.join(site, 'index.html'), '<div id="app"></div><script src="js/app.js"></script>');
    mkdirSync(path.join(site, 'js'));
    writeFileSync(path.join(site, 'js', 'app.js'), "document.getElementById('app'); document.getElementById('view-booking');");
    const note = await pageIdNote([path.join(site, 'js', 'app.js')]);
    expect(note).toContain('#view-booking');
    expect(note).toContain('js/app.js');
    expect(note).not.toContain('#app,');
    writeFileSync(path.join(site, 'package.json'), '{}');
    expect(await pageIdNote([path.join(site, 'index.html')])).toBeUndefined();
  });
});

describe('an app that also asks for a landing page stays an app (21 Nov: a pet salon got the Cinema website look)', () => {
  const pet = "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking (ask before cancelling), a services list with prices in rupees, and a simple landing page. Front end only, save in the browser.";
  it('reads the brief as an app', () => {
    expect(readAsk(pet).goal).toBe('app');
    expect(landingKind(pet)).toBeUndefined();
    expect(landingKind('A booking app for Paws & Claws pet grooming salon with a landing page, appointments and services')).toBeUndefined();
    expect(landingKind('An inventory system for my hardware shop, plus a home page')).toBeUndefined();
  });
  it('keeps pages about a business as pages', () => {
    expect(landingKind('A landing page for a pet grooming salon')).toBeDefined();
    expect(landingKind('Website for my bakery')).toBeDefined();
    expect(readAsk('A landing page for a pet grooming salon').goal).toBe('website');
  });
});
