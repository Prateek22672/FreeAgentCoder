import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { creditLine, findImageTool, relevance, stockPhotos, usable, useImageSearch, type ImageCandidate } from '../src/node/find-image';
import { isPrepared } from '../src/tools/types';
import { LocalWorkspace } from '../src/node/local-workspace';

const image = (over: Partial<ImageCandidate> = {}): ImageCandidate => ({ title: 'Kathmandu flood rescue boats', url: 'https://x/y.jpg', width: 1600, height: 900, license: 'CC BY-SA 4.0', author: 'A. Photographer', source: 'https://commons.wikimedia.org/wiki/File:x.jpg', ...over });

describe('find_image', () => {
  it('keeps only licences free for any use, and images big enough', () => {
    expect(usable(image(), 1000)).toBe(true);
    expect(usable(image({ license: 'CC0' }), 1000)).toBe(true);
    expect(usable(image({ license: 'CC BY-NC 2.0' }), 1000)).toBe(false);
    expect(usable(image({ license: 'CC BY-ND 4.0' }), 1000)).toBe(false);
    expect(usable(image({ license: 'All rights reserved' }), 1000)).toBe(false);
    expect(usable(image({ width: 640 }), 1000)).toBe(false);
  });

  it('ranks by the words a title shares with the query, and writes the credit', () => {
    expect(relevance('Kathmandu flood rescue boats', 'kathmandu flood 2024 rescue')).toBe(3);
    expect(creditLine(image())).toBe('Kathmandu flood rescue boats — A. Photographer, CC BY-SA 4.0, via https://commons.wikimedia.org/wiki/File:x.jpg');
  });

  it('accepts the stock licences, which allow any use without payment', () => {
    for (const license of ['Pexels License', 'Pixabay Content License', 'Unsplash License']) expect(usable(image({ license }), 1000)).toBe(true);
  });
});

describe('find_image with a stock-photo search', () => {
  afterEach(() => {
    useImageSearch(undefined);
    vi.unstubAllGlobals();
  });

  it('takes no archive picture whose title shares no word with the slide', async () => {
    // A deck on AI got "Observation tower" for privacy: the archive ranks by text, not by what the picture shows.
    const root = mkdtempSync(path.join(tmpdir(), 'fac-img-'));
    const page = { title: 'File:Observation tower.jpg', imageinfo: [{ mime: 'image/jpeg', thumburl: 'https://upload.wikimedia.org/tower.jpg', thumbwidth: 1600, thumbheight: 1000, extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: 'D. R.' } }, descriptionurl: 'https://commons.wikimedia.org/tower' }] };
    vi.stubGlobal('fetch', async (url: string) => (String(url).includes('commons') ? Response.json({ query: { pages: { 1: page } } }) : Response.json({ results: [] })));
    const ctx = { workspace: new LocalWorkspace(root), signal: new AbortController().signal };
    const prepared = await findImageTool.prepare({ query: 'privacy surveillance camera', save_as: 'images/privacy.jpg' }, ctx as never);
    const result = await (prepared as { run: () => Promise<{ content: string }> }).run();
    expect(result.content).toContain('No freely licensed image of "privacy surveillance camera" was found');
  });

  it('takes the stock photo first and never asks the archives when it has one', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-img-'));
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      asked.push(String(url));
      return new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { headers: { 'content-type': 'image/jpeg' } });
    });
    useImageSearch(async () => [
      image({ title: 'Doctor reading an x-ray on a tablet', url: 'https://images.pexels.com/photos/1.jpeg?w=1920', license: 'Pexels License', author: 'Jo Lens', source: 'https://www.pexels.com/photo/1/' }),
      image({ title: 'Small', url: 'https://images.pexels.com/photos/2.jpeg', width: 400, license: 'Pexels License' }),
    ]);
    const ctx = { workspace: new LocalWorkspace(root), signal: new AbortController().signal };
    const prepared = await findImageTool.prepare({ query: 'doctor x-ray tablet', save_as: '.freeagentcoder/images/xray.jpg' }, ctx as never);
    expect(isPrepared(prepared)).toBe(true);
    const result = await (prepared as { run: () => Promise<{ content: string }> }).run();
    expect(result.content).toContain('Pexels License');
    expect(result.content).toContain('Jo Lens');
    expect(asked).toEqual(['https://images.pexels.com/photos/1.jpeg?w=1920']);
    expect(readFileSync(path.join(root, '.freeagentcoder/images/xray.jpg')).length).toBe(4);
  });
});

describe('starting photos', () => {
  afterEach(() => {
    useImageSearch(undefined);
    vi.unstubAllGlobals();
  });

  it('shows the thing, not a stranger, unless people were asked for', async () => {
    const root = mkdtempSync(path.join(tmpdir(), 'fac-img-'));
    vi.stubGlobal('fetch', async () => new Response(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), { headers: { 'content-type': 'image/jpeg' } }));
    useImageSearch(async () => [
      image({ title: 'Smiling woman holding a cake', url: 'https://x/woman.jpg', license: 'Pexels License' }),
      image({ title: 'A cake on a stand', url: 'https://x/cake.jpg', license: 'Pexels License' }),
    ]);
    const thing = path.join(root, 'cake.jpg');
    const team = path.join(root, 'team.jpg');
    const signal = new AbortController().signal;
    expect((await stockPhotos([{ query: 'custom cakes', target: thing }], signal)).get(thing)?.url).toBe('https://x/cake.jpg');
    expect((await stockPhotos([{ query: 'the team at work', target: team }], signal)).get(team)?.url).toBe('https://x/woman.jpg');
  });
});
