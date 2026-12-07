import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { it } from 'vitest';
import { heroFor, lookHomeTsx, type LookStyle } from '../src/design';
import { LocalWorkspace } from '../src/node/local-workspace';
import { addResource } from '../src/node/resource';
import { writeFiles } from '../src/node/scaffold';

/** Not a test: writes one look variant into an installed app's client (LIVE_CLIENT), to build and look at. */
const VARIANTS: { name: string; brief: string; family: string; look: LookStyle; keepHome?: boolean }[] = [
  { name: 'Skyline Trips', brief: 'Plan trips and book flights and holidays with friends.', family: 'airy', look: 'glass' },
  { name: 'Nightjar', brief: 'Music streaming insights for independent artists.', family: 'night', look: 'glow' },
  { name: 'Pulse', brief: 'Keep every campaign and its numbers in one place.', family: 'soft-saas', look: 'canvas' },
  { name: 'Maison Nove', brief: 'Keep a journal of the timeless pieces you wear.', family: 'editorial-luxe', look: 'editorial' },
  { name: 'Lumio Home', brief: 'Control the lights and devices in your smart home.', family: 'warm-playful', look: 'canvas' },
  // A business site as the home page: its own landing stays; the app pages take the kit in its palette.
  { name: 'Glow Hair Salon', brief: 'Book a haircut at a salon in Pune.', family: '', look: 'canvas', keepHome: true },
];

it.skipIf(!process.env.LIVE_CLIENT)('writes the look variant', async () => {
  const v = VARIANTS[Number(process.env.VARIANT ?? 0)]!;
  const client = process.env.LIVE_CLIENT!;
  const fresh = await mkdtemp(path.join(tmpdir(), 'look-'));
  await writeFiles('fullstack', fresh, v.name, v.brief, undefined, v.family || undefined);
  const src = path.join(fresh, 'client');
  // The look forced to the one to see, its hero to match.
  if (!v.keepHome) {
    const html = (await readFile(path.join(src, 'index.html'), 'utf8')).replace(/data-look="\w+"/, `data-look="${v.look}"`);
    await writeFile(path.join(src, 'index.html'), html);
    await writeFile(path.join(src, 'src/pages/Home.tsx'), lookHomeTsx(true, heroFor(v.look, `${v.name}. ${v.brief}`)));
  }
  // A records page, as add_resource writes it, in the app's side panel.
  await addResource(
    new LocalWorkspace(fresh),
    { name: 'trip', fields: [{ name: 'title', type: 'text', required: true }, { name: 'starts on', type: 'date' }, { name: 'budget', type: 'number' }, { name: 'kind', type: 'choice', options: ['work', 'holiday', 'family'] }] },
    { checkpoints: { record() {} } },
  );
  // No server behind the preview: the API answers with two weeks of trips, so the dashboard shows real-looking records.
  await writeFile(
    path.join(src, 'src/lib/api.ts'),
    [
      'const DAY = 86_400_000;',
      "const NAMES = ['Goa weekend', 'Pune offsite', 'Family in Vizag', 'Hampi trek', 'Delhi meetings', 'Kerala backwaters', 'Mumbai launch'];",
      "const trips = Array.from({ length: 16 }, (_, i) => ({ id: String(i), title: NAMES[i % 7], startsOn: new Date(Date.now() - i * 3 * DAY).toISOString(), budget: 4000 + i * 750, kind: ['work', 'holiday', 'family'][i % 3], createdAt: new Date(Date.now() - i * 3 * DAY).toISOString() }));",
      'export async function api<T>(path: string, _options?: unknown): Promise<T> {',
      "  if (path === '/health') return { ok: true, database: 'connected' } as T;",
      "  return { data: path === '/trips' ? trips : [] } as T;",
      '}',
      '',
    ].join('\n'),
  );
  // The dashboard and the records page on routes of their own, in the app's frame though signed out, only in this copy.
  const router = (await readFile(path.join(src, 'src/router.tsx'), 'utf8')).replace(
    "      { path: '*', element: <NotFound /> },",
    "      { path: 'preview-dashboard', element: <Dashboard /> },\n      { path: 'preview-trips', element: <Trips /> },\n      { path: '*', element: <NotFound /> },",
  );
  await writeFile(path.join(src, 'src/router.tsx'), router);
  const menu = path.join(src, 'src/data/app.ts');
  await writeFile(menu, (await readFile(menu, 'utf8')).replace("'/dashboard'", "'/preview-dashboard'").replace("'/trips'", "'/preview-trips'"));
  const layout = path.join(src, 'src/components/Layout.tsx');
  await writeFile(layout, (await readFile(layout, 'utf8')).replace('if (user && appSections.some(', 'if (appSections.some(').replace('account={user.name || user.email}', "account={user?.name || 'Asha Rao'}"));
  await rm(path.join(client, 'src'), { recursive: true, force: true });
  await cp(path.join(src, 'src'), path.join(client, 'src'), { recursive: true });
  await cp(path.join(src, 'index.html'), path.join(client, 'index.html'));
  await cp(path.join(src, 'public'), path.join(client, 'public'), { recursive: true });
  // The client's types come from the server's shared file: the copy's, with the records page's type.
  await cp(path.join(fresh, 'server/src/shared/api.ts'), path.join(client, '..', 'server/src/shared/api.ts'));
  await writeFile(path.join(process.env.LIVE_CLIENT!, '..', 'look-variant.txt'), `${v.name} · ${v.family} · ${v.look}\n`);
});
