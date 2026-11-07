// Builds the free-trial Worker (index.ts) into dist/worker.js with the repo's esbuild, so the Worker has no packages
// of its own and the monorepo's install is untouched. Run from the repo: node apps/brain/worker/build.mjs
//
// The trial code imports the agent package only for PRESETS (the providers' addresses and sizes), but the package's
// index pulls in the whole agent: the Anthropic SDK, a JavaScript parser, the design system. Here "@agentic/core" is
// the presets file alone, and its Anthropic provider (never used by the trial) a stand-in, which keeps the Worker
// small and quick to start.
import { build } from 'esbuild';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const core = path.resolve(here, '..', '..', '..', 'packages', 'core', 'src');
mkdirSync(path.join(here, 'dist'), { recursive: true });

const trialOnly = {
    name: 'trial-only',
    setup(b) {
        b.onResolve({ filter: /^server-only$/ }, () => ({ path: 'server-only', namespace: 'stand-in' }));
        b.onResolve({ filter: /^@agentic\/core$/ }, () => ({ path: path.join(core, 'providers', 'presets.ts') }));
        b.onResolve({ filter: /^\.\/anthropic$/ }, (args) => (args.importer.startsWith(path.join(core, 'providers')) ? { path: 'anthropic', namespace: 'stand-in' } : undefined));
        b.onLoad({ filter: /^server-only$/, namespace: 'stand-in' }, () => ({ contents: '', loader: 'js' }));
        b.onLoad({ filter: /^anthropic$/, namespace: 'stand-in' }, () => ({
            contents: 'export class AnthropicProvider { constructor() { throw new Error("Anthropic is not used by the free trial."); } }',
            loader: 'js',
        }));
    },
};

const result = await build({
    entryPoints: [path.join(here, 'index.ts')],
    outfile: path.join(here, 'dist', 'worker.js'),
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    conditions: ['workerd', 'worker', 'browser'],
    mainFields: ['module', 'main'],
    // Node's built-ins come from the Workers runtime (nodejs_compat in wrangler.toml).
    external: ['node:*'],
    tsconfig: path.resolve(here, '..', 'tsconfig.json'),
    plugins: [trialOnly],
    minify: true,
    legalComments: 'none',
    metafile: true,
    logLevel: 'warning',
});
const inputs = Object.keys(result.metafile.inputs);
const bytes = Object.values(result.metafile.outputs).reduce((sum, o) => sum + o.bytes, 0);
console.log(`dist/worker.js: ${(bytes / 1024).toFixed(0)} KB from ${inputs.length} files`);
