import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => ({ get: () => null }) }));

/**
 * The whole upload path against a stand-in for Supabase: the key-value functions
 * and the Storage REST API, as far as this site uses them. It shows the requests
 * are the ones Storage expects, as written in Supabase's own client. The real
 * thing can only be tried on the live project.
 */
const BASE = 'https://stand-in.supabase.test';
process.env.SUPABASE_URL = BASE;
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key-for-tests';

const kv = new Map<string, string>();
const sets = new Map<string, Set<string>>();
const counts = new Map<string, Record<string, number>>();
const bucket = { made: 0, options: undefined as undefined | Record<string, unknown> };
const objects = new Map<string, Uint8Array>();
const requests: { url: string; method: string; headers: Record<string, string>; body?: unknown }[] = [];

const OUTCOME_IDS = Array.from({ length: 2500 }, (_, i) => 2500 - i);

const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers: { 'content-type': 'application/json' } });

vi.stubGlobal('fetch', async (input: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) => {
    const url = String(input);
    const method = init.method ?? 'GET';
    const body = init.body ? JSON.parse(init.body) : undefined;
    requests.push({ url, method, headers: init.headers ?? {}, body });
    const path = url.slice(BASE.length);

    if (path.startsWith('/rest/v1/rpc/')) {
        const fn = path.slice('/rest/v1/rpc/'.length);
        if (fn === 'fac_kv_put') return kv.set(body.p_key, body.p_value), json(null);
        if (fn === 'fac_kv_get_many') return json((body.p_keys as string[]).filter((k) => kv.has(k)).map((k) => ({ k, v: kv.get(k) })));
        if (fn === 'fac_kv_add_member') return sets.set(body.p_key, (sets.get(body.p_key) ?? new Set()).add(body.p_member)), json(null);
        if (fn === 'fac_kv_members_of') return json([...(sets.get(body.p_key) ?? [])]);
        if (fn === 'fac_kv_member_count') return json((sets.get(body.p_key) ?? new Set()).size);
        if (fn === 'fac_kv_counts') return json(counts.get(body.p_key) ?? {});
        if (fn === 'fac_kv_add_counts') {
            const held = counts.get(body.p_key) ?? {};
            for (const [field, by] of Object.entries(body.p_counts as Record<string, number>)) held[field] = (held[field] ?? 0) + by;
            return counts.set(body.p_key, held), json(null);
        }
    }

    if (path.startsWith('/rest/v1/fac_task_outcomes')) {
        const query = new URL(url).searchParams;
        const before = Number(query.get('id')?.slice(3) ?? Infinity);
        // Supabase's own cap: 1,000 rows a request, whatever limit was asked for.
        const take = Math.min(1000, Number(query.get('limit')));
        const page = OUTCOME_IDS.filter((id) => id < before).slice(0, take);
        return json(page.map((id) => ({ id, created_at: '2026-11-01T00:00:00Z', extension: '0.6.7', corrected: false, worked: true, steps: 1, tokens: 1, duration_ms: 1, paused: false })));
    }
    if (path === '/storage/v1/bucket/tester-results') return bucket.made ? json({ id: 'tester-results', public: bucket.options?.public }) : json({ statusCode: '404', error: 'Bucket not found' }, 400);
    if (path === '/storage/v1/bucket' && method === 'POST') {
        bucket.made++;
        bucket.options = body;
        return json({ name: 'tester-results' });
    }
    const signUpload = /^\/storage\/v1\/object\/upload\/sign\/tester-results\/(.+)$/.exec(path);
    if (signUpload && method === 'POST') return json({ url: `/object/upload/sign/tester-results/${signUpload[1]}?token=upload-token` });
    const object = /^\/storage\/v1\/object\/tester-results\/(.+)$/.exec(path);
    if (object && method === 'HEAD') return objects.has(object[1]!) ? new Response(null, { headers: { 'content-length': String(objects.get(object[1]!)!.length) } }) : new Response(null, { status: 400 });
    if (object && method === 'GET') return objects.has(object[1]!) ? new Response(objects.get(object[1]!) as BodyInit) : new Response(null, { status: 400 });
    if (path === '/storage/v1/object/tester-results' && method === 'DELETE') {
        for (const prefix of body.prefixes as string[]) objects.delete(prefix);
        return json([]);
    }
    if (path === '/storage/v1/object/sign/tester-results' && method === 'POST') return json((body.paths as string[]).map((p) => ({ path: p, signedURL: `/object/sign/tester-results/${p}?token=batch`, error: null })));
    const signOne = /^\/storage\/v1\/object\/sign\/tester-results\/(.+)$/.exec(path);
    if (signOne && method === 'POST') return json({ signedURL: `/object/sign/tester-results/${signOne[1]}?token=one` });
    return new Response('stand-in does not know this', { status: 500 });
});

const { BUCKET, ensureBucket, finishUpload, getSubmission, listSubmissions, recordEvaluation, removeZip, signedDownloadUrl, signedDownloadUrls, startUpload } = await import('../lib/testing');
const testingModule = await import('../lib/testing');
const rulesModule = await import('../lib/testRules');
const { MAX_ZIP_BYTES, MAX_UPLOADS_A_DAY } = await import('../lib/testRules');
const { latestOutcomes } = await import('../lib/learning');

const maya = { id: 'tester-maya', name: 'Maya', owner: false };
const joaquin = { id: 'tester-joaquin', name: 'Joaquin', owner: false };
const answers = { prompt: 'clear', worked: 'yes', output: 4, clarity: 5, speed: 3, minutes: 4, tokens: '41K', notes: 'Worked.' };
const ZIP = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3]);

async function start(over: Record<string, unknown> = {}, actor = maya) {
    const started = await startUpload(actor, { version: '0.6.7', taskId: 'fix-broken-filter', fileName: 'project.zip', bytes: ZIP.length, ...over });
    if ('error' in started) throw new Error(started.error);
    return started;
}

/** Stands in for the browser's PUT to the signed link. */
function arrive(uploadUrl: string, contents = ZIP): string {
    const path = /tester-results\/([^?]+)\?/.exec(uploadUrl)![1]!;
    objects.set(path, contents);
    return path;
}

describe('the bucket', () => {
    it('is made once, private, with the size limit and zip types', async () => {
        await ensureBucket();
        await ensureBucket();
        expect(BUCKET).toBe('tester-results');
        expect(bucket.made).toBe(1);
        expect(bucket.options).toMatchObject({ id: 'tester-results', name: 'tester-results', public: false, file_size_limit: MAX_ZIP_BYTES });
        expect(bucket.options!.allowed_mime_types).toContain('application/zip');
        const made = requests.find((r) => r.url.endsWith('/storage/v1/bucket'))!;
        expect(made.headers).toMatchObject({ apikey: 'service-key-for-tests', authorization: 'Bearer service-key-for-tests' });
    });
});

describe('an upload', () => {
    it('gives the browser a signed link holding no key, at a path the server chose', async () => {
        const { uploadUrl, id } = await start();
        expect(uploadUrl).toBe(`${BASE}/storage/v1/object/upload/sign/tester-results/0.6.7/fix-broken-filter/${id}.zip?token=upload-token`);
        expect(uploadUrl).not.toContain('service-key');
    });

    it('takes no path from the browser: an odd file name changes nothing', async () => {
        const { uploadUrl, id } = await start({ fileName: '../../../secrets.zip' });
        expect(uploadUrl).toContain(`/0.6.7/fix-broken-filter/${id}.zip`);
        expect(uploadUrl).not.toContain('secrets');
    });

    it('refuses a bad version, an unknown task, a wrong type or too big a file', async () => {
        const refused = (over: Record<string, unknown>) => startUpload(maya, { version: '0.6.7', taskId: 'fix-broken-filter', fileName: 'p.zip', bytes: 10, ...over });
        expect(await refused({ version: '../../x' })).toEqual({ error: expect.stringContaining('version') });
        expect(await refused({ taskId: '../../x' })).toEqual({ error: expect.stringContaining('task') });
        expect(await refused({ fileName: 'p.exe' })).toEqual({ error: expect.stringContaining('.zip') });
        expect(await refused({ bytes: MAX_ZIP_BYTES + 1 })).toEqual({ error: expect.stringContaining('50 MB') });
    });

    it('records the run after looking at what really arrived', async () => {
        const { id, uploadUrl } = await start();
        arrive(uploadUrl);
        expect(await finishUpload(maya, id, answers)).toEqual({ id });
        const saved = await getSubmission(id);
        expect(saved).toMatchObject({ id, testerId: 'tester-maya', testerName: 'Maya', taskId: 'fix-broken-filter', version: '0.6.7', bytes: ZIP.length, tokens: 41_000, output: 4, fileName: 'project.zip' });
        expect((await listSubmissions()).map((s) => s.id)).toContain(id);
    });

    it('will not record a zip that never arrived', async () => {
        const { id } = await start();
        expect(await finishUpload(maya, id, answers)).toEqual({ error: expect.stringContaining('did not arrive') });
        expect(await getSubmission(id)).toBeUndefined();
    });

    it('refuses and removes a file that is not really a zip', async () => {
        const { id, uploadUrl } = await start();
        const path = arrive(uploadUrl, new TextEncoder().encode('MZ this is a program'));
        expect(await finishUpload(maya, id, answers)).toEqual({ error: expect.stringContaining('not a real zip') });
        expect(objects.has(path)).toBe(false);
        expect(await getSubmission(id)).toBeUndefined();
    });

    it('refuses and removes a file over the limit, whatever the browser claimed', async () => {
        const { id, uploadUrl } = await start();
        const big = new Uint8Array(MAX_ZIP_BYTES + 1);
        big.set(ZIP);
        const path = arrive(uploadUrl, big);
        expect(await finishUpload(maya, id, answers)).toEqual({ error: expect.stringContaining('too big') });
        expect(objects.has(path)).toBe(false);
    });

    it('will not let one tester finish another tester\'s upload', async () => {
        const { id, uploadUrl } = await start();
        arrive(uploadUrl);
        expect(await finishUpload(joaquin, id, answers)).toEqual({ error: expect.stringContaining('not known') });
        expect(await getSubmission(id)).toBeUndefined();
    });

    it('cannot be recorded twice from the same link, and takes only real ids', async () => {
        const { id, uploadUrl } = await start();
        arrive(uploadUrl);
        await finishUpload(maya, id, answers);
        expect(await finishUpload(maya, id, answers)).toEqual({ error: expect.stringContaining('not known') });
        expect(await finishUpload(maya, '../pb:keypool', answers)).toEqual({ error: expect.stringContaining('not known') });
    });

    it('checks the answers too, so a run is never saved half filled in', async () => {
        const { id, uploadUrl } = await start();
        arrive(uploadUrl);
        expect(await finishUpload(maya, id, { ...answers, output: 9 })).toEqual({ error: expect.stringContaining('rate') });
        expect(await getSubmission(id)).toBeUndefined();
    });

    it('limits one tester per day, but not the owner', async () => {
        const busy = { id: 'tester-busy', name: 'Busy', owner: false };
        for (let i = 0; i < MAX_UPLOADS_A_DAY; i++) await start({}, busy);
        expect(await startUpload(busy, { version: '0.6.7', taskId: 'explain-code', fileName: 'p.zip', bytes: 10 })).toEqual({ error: expect.stringContaining('today') });
        const owner = { id: 'owner', name: 'Owner', owner: true };
        for (let i = 0; i < MAX_UPLOADS_A_DAY + 1; i++) await start({}, owner);
    });
});

describe('getting a zip back', () => {
    it('makes a short-lived link with our own file name, never the tester\'s', async () => {
        const { id, uploadUrl } = await start({ fileName: 'evil"name.zip' });
        arrive(uploadUrl);
        await finishUpload(maya, id, answers);
        const url = await signedDownloadUrl((await getSubmission(id))!);
        expect(url).toContain(`${BASE}/storage/v1/object/sign/tester-results/0.6.7/fix-broken-filter/${id}.zip?token=one&download=0.6.7-fix-broken-filter-`);
        expect(url).not.toContain('evil');
        const signing = requests.findLast((r) => r.url.includes('/object/sign/'))!;
        expect((signing.body as { expiresIn: number }).expiresIn).toBeLessThanOrEqual(15 * 60);
    });

    it('signs a whole batch', async () => {
        const all = await listSubmissions();
        const links = await signedDownloadUrls(all);
        expect(links.size).toBe(all.length);
        for (const link of links.values()) expect(link).toContain('token=batch&download=');
    });
});

describe('reading task outcomes for the charts', () => {
    it('reads past the 1,000 rows Supabase returns per request, with no row twice', async () => {
        const { rows, capped } = await latestOutcomes();
        expect(rows).toHaveLength(2500);
        expect(capped).toBe(false);
        expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
        expect(rows[0]!.id).toBe(2500);
    });

    it('stops at the limit, keeps the newest, and says it stopped', async () => {
        const { rows, capped } = await latestOutcomes(2200);
        expect(rows).toHaveLength(2200);
        expect(capped).toBe(true);
        expect(rows.at(-1)!.id).toBe(301);
    });
});

describe('after evaluating', () => {
    it('keeps the record when the zip is removed, and only then', async () => {
        const { id, uploadUrl } = await start();
        const path = arrive(uploadUrl);
        await finishUpload(maya, id, answers);
        await removeZip(id);
        expect(objects.has(path)).toBe(true);
        expect(await recordEvaluation(id, 'great', '')).toEqual({ error: expect.any(String) });
        expect(await recordEvaluation(id, 'passed', 'Filter fixed.')).toEqual({ ok: true });
        expect((await getSubmission(id))?.evaluation).toMatchObject({ result: 'passed', note: 'Filter fixed.' });
        await removeZip(id);
        expect(objects.has(path)).toBe(false);
        expect(await getSubmission(id)).toMatchObject({ id, evaluation: { result: 'passed' }, zipRemovedAt: expect.any(Number) });
    });

    it('does not take an evaluation for something that does not exist', async () => {
        expect(await recordEvaluation('00000000-0000-4000-8000-00000000dead', 'passed', '')).toEqual({ error: expect.stringContaining('not known') });
    });
});

describe('builds for testers', () => {
    const { buildBytes, currentBuilds, finishBuildUpload, lastDownloaded, listBuilds, rememberDownload, removeBuild, signedBuildUrl, startBuildUpload, versionRecord } = testingModule;
    const { versionFromBuildName, buildRefusal } = rulesModule;
    const VSIX = { version: '0.6.8', channel: 'alpha', note: 'Try the unclear prompt.', fileName: 'freeagentcoder-0.6.8.vsix', bytes: ZIP.length };

    async function upload(over: Record<string, unknown> = {}, contents: typeof ZIP | null = ZIP) {
        const started = await startBuildUpload({ ...VSIX, ...over });
        if ('error' in started) throw new Error(started.error);
        if (contents) arrive(started.uploadUrl, contents);
        return { ...started, finished: await finishBuildUpload(started.id) };
    }

    it('reads the version from the file name', () => {
        expect(versionFromBuildName('freeagentcoder-0.6.8.vsix')).toBe('0.6.8');
        expect(versionFromBuildName('build.vsix')).toBeUndefined();
    });

    it('refuses anything but a normal .vsix, and never the build made for one computer', async () => {
        expect(buildRefusal({ fileName: 'freeagentcoder-0.6.8.vsix', bytes: 10 })).toBeUndefined();
        expect(buildRefusal({ fileName: 'project.zip', bytes: 10 })).toContain('.vsix');
        expect(buildRefusal({ fileName: 'freeagentcoder-0.6.8-fyx.vsix', bytes: 10 })).toContain('Fyx test build');
        expect(buildRefusal({ fileName: 'a.vsix', bytes: MAX_ZIP_BYTES + 1 })).toContain('limit');
        expect(await startBuildUpload({ ...VSIX, fileName: 'freeagentcoder-0.6.8-fyx.vsix' })).toEqual({ error: expect.stringContaining('Fyx test build') });
        expect(await startBuildUpload({ ...VSIX, version: 'latest' })).toEqual({ error: expect.stringContaining('version') });
        expect(await startBuildUpload({ ...VSIX, channel: 'gamma' })).toEqual({ error: expect.stringContaining('Alpha or Beta') });
    });

    it('offers a build only once it has really arrived and really is a package', async () => {
        const missing = await upload({}, null);
        expect(missing.finished).toEqual({ error: expect.stringContaining('did not arrive') });
        const fake = await upload({}, new Uint8Array([0x3c, 0x68, 0x74, 0x6d]));
        expect(fake.finished).toEqual({ error: expect.stringContaining('not a real .vsix') });
        expect(objects.has(`builds/${fake.id}.vsix`)).toBe(false);
        expect((await listBuilds()).some((b) => b.id === fake.id || b.id === missing.id)).toBe(false);
        expect(await finishBuildUpload('../pb:keypool')).toEqual({ error: expect.stringContaining('not known') });
    });

    it('gives testers the newest of each kind, as a link holding no key, under a name of ours', async () => {
        const old = await upload({ version: '0.6.8' });
        const beta = await upload({ version: '0.6.7', channel: 'beta' });
        const newest = await upload({ version: '0.6.9' });
        const offered = currentBuilds(await listBuilds());
        expect(offered.map((b) => b.id)).toEqual([newest.id, beta.id]);
        expect((await listBuilds()).some((b) => b.id === old.id)).toBe(true);
        const link = await signedBuildUrl(offered[0]!);
        expect(link).toContain('download=freeagentcoder-0.6.9.vsix');
        expect(link).not.toContain('service-key');
    });

    it('keeps every build on the record, whatever comes after', async () => {
        const first = await upload({ channel: 'beta', version: '0.1.0' });
        for (const version of ['0.1.1', '0.1.2', '0.1.3', '0.1.4']) await upload({ channel: 'beta', version });
        expect((await listBuilds()).filter((b) => b.channel === 'beta').map((b) => b.version)).toEqual(expect.arrayContaining(['0.1.0', '0.1.1', '0.1.2', '0.1.3', '0.1.4']));
        expect(objects.has(`builds/${first.id}.vsix`)).toBe(true);
    });

    it('frees a file when asked, and keeps its line in the record', async () => {
        const { id } = await upload({ version: '0.7.0', channel: 'alpha' });
        expect(currentBuilds(await listBuilds()).some((b) => b.id === id)).toBe(true);
        await removeBuild(id);
        expect(objects.has(`builds/${id}.vsix`)).toBe(false);
        const kept = (await listBuilds()).find((b) => b.id === id)!;
        expect(kept.removedAt).toBeGreaterThan(0);
        expect(currentBuilds(await listBuilds()).some((b) => b.id === id)).toBe(false);
    });

    it('lists every version: published, given to testers, or both, newest first', () => {
        const build = (version: string, channel: 'alpha' | 'beta') => ({ id: version, version, channel, note: '', path: '', bytes: 1, at: 1 });
        const lines = versionRecord([build('0.6.8', 'alpha'), build('0.6.7', 'beta'), build('0.6.8', 'beta')], [{ version: '0.6.7', at: '2026-10-29' }, { version: '0.10.0', at: '2026-12-01' }, { version: '0.1.0', at: '2026-09-15' }]);
        expect(lines.map((l) => l.version)).toEqual(['0.10.0', '0.6.8', '0.6.7', '0.1.0']);
        expect(lines[1]!.publishedAt).toBeUndefined();
        expect(lines[1]!.builds).toHaveLength(2);
        expect(lines[2]!.publishedAt).toBe('2026-10-29');
        expect(lines[2]!.builds).toHaveLength(1);
    });

    it('remembers what a tester last downloaded, for each tester apart', async () => {
        expect(await lastDownloaded('tester-new')).toBeUndefined();
        await rememberDownload('tester-new', '0.6.8');
        expect(await lastDownloaded('tester-new')).toBe('0.6.8');
        expect(await lastDownloaded('tester-other')).toBeUndefined();
    });

    it('counts build files toward what storage holds', () => {
        const build = { id: 'x', version: '0.6.8', channel: 'alpha' as const, note: '', path: '', bytes: 100, at: 1 };
        expect(buildBytes([build, { ...build, bytes: 50 }, { ...build, removedAt: 2 }])).toBe(150);
    });
});
