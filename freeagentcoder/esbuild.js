const esbuild = require("esbuild");

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

/**
 * @type {import('esbuild').Plugin}
 */
const esbuildProblemMatcherPlugin = {
	name: 'esbuild-problem-matcher',

	setup(build) {
		build.onStart(() => {
			console.log('[watch] build started');
		});
		build.onEnd((result) => {
			result.errors.forEach(({ text, location }) => {
				console.error(`✘ [ERROR] ${text}`);
				if (location) {
					console.error(`    ${location.file}:${location.line}:${location.column}:`);
				}
			});
			console.log('[watch] build finished');
		});
	},
};

/**
 * The OCR engine itself is downloaded on first use, not shipped, so every
 * `tesseract.js-core/...` import inside the worker is pointed at a small shim
 * that loads the downloaded file.
 * @type {import('esbuild').Plugin}
 */
const ocrCorePlugin = {
	name: 'ocr-core',
	setup(build) {
		const shim = require('path').join(__dirname, 'src', 'attachments', 'ocr-core.js');
		build.onResolve({ filter: /^tesseract\.js-core/ }, () => ({ path: shim }));
	},
};

/** @type {import('esbuild').BuildOptions} */
const shared = {
	bundle: true,
	// When this build was made: shown beside the version in Settings, so a test install can be told from another.
	define: {
		__FAC_BUILT__: JSON.stringify(new Date().toISOString()),
		// The Fyx beta in the panel (the header orb, its card, Try it beside VS Code, the offers): held back to 0.7.0 so
		// 0.6.9 ships as a fix release (the owner, 14 Nov). FYX_BETA=1 turns it on, as a test build or 0.7.0 does.
		__FYX_BETA__: JSON.stringify(process.env.FYX_BETA === '1'),
		// Where Get Fyx goes: the public download (the Store's web installer or the release feed), set at release time as
		// FYX_STORE_URL. Until then Get Fyx and the "New" badge stay hidden. FYX_TEST_INSTALLER is for test builds only.
		__FYX_URL__: JSON.stringify(process.env.FYX_STORE_URL || process.env.FYX_TEST_INSTALLER || ''),
		// The portable Fyx beside VS Code (src/fyx/companion.ts): its public download, or a local copy in a test build.
		__FYX_COMPANION__: JSON.stringify(process.env.FYX_COMPANION_URL || process.env.FYX_TEST_COMPANION || ''),
	},
	minify: production,
	sourcemap: !production,
	sourcesContent: false,
	logLevel: 'silent',
	plugins: [esbuildProblemMatcherPlugin],
};

async function main() {
	const contexts = await Promise.all([
		// Extension host (Node).
		esbuild.context({
			...shared,
			entryPoints: ['src/extension.ts'],
			format: 'cjs',
			platform: 'node',
			target: 'node20',
			outfile: 'dist/extension.js',
			// unpdf and tesseract.js live in dist/pdf.js and dist/ocr.js (below), so
			// opening the panel parses neither pdf.js nor the text reader.
			external: ['vscode', 'unpdf', 'tesseract.js'],
		}),
		// pdf.js on its own: most of the size, needed only when a PDF is attached.
		esbuild.context({
			...shared,
			entryPoints: ['src/attachments/pdfjs.ts'],
			format: 'cjs',
			platform: 'node',
			target: 'node20',
			outfile: 'dist/pdf.js',
		}),
		// The local text reader, used only when an image is attached.
		esbuild.context({
			...shared,
			entryPoints: ['src/attachments/ocr-engine.ts'],
			format: 'cjs',
			platform: 'node',
			target: 'node20',
			outfile: 'dist/ocr.js',
		}),
		// Its worker thread, which Tesseract runs the recognition in.
		esbuild.context({
			...shared,
			entryPoints: ['node_modules/tesseract.js/src/worker-script/node/index.js'],
			format: 'cjs',
			platform: 'node',
			target: 'node20',
			outfile: 'dist/ocr-worker.js',
			plugins: [...shared.plugins, ocrCorePlugin],
		}),
		// The release check, run from a terminal with npm run release-check; never packaged.
		esbuild.context({
			...shared,
			entryPoints: ['src/lab/release/cli.ts'],
			format: 'cjs',
			platform: 'node',
			target: 'node20',
			outfile: 'dist/release-check.js',
		}),
		// Chat UI (webview). Also emits dist/webview.css from its CSS import.
		esbuild.context({
			...shared,
			entryPoints: ['src/webview/app/main.ts'],
			format: 'iife',
			platform: 'browser',
			target: 'es2022',
			outfile: 'dist/webview.js',
			// Fyx's pictures travel inside the script, which the panel already loads (its CSP allows data: images). The serif's
			// files go beside the styles, in dist/fonts, which the panel's CSP allows (font-src is the extension).
			loader: { '.webp': 'dataurl', '.woff2': 'file' },
			assetNames: 'fonts/[name]',
		}),
	]);
	if (watch) {
		await Promise.all(contexts.map((ctx) => ctx.watch()));
	} else {
		await Promise.all(contexts.map((ctx) => ctx.rebuild()));
		await Promise.all(contexts.map((ctx) => ctx.dispose()));
	}
}

main().catch(e => {
	console.error(e);
	process.exit(1);
});
