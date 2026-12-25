/** Fyxable on an address of its own (lib/account/setup.ts names it too): its front page is /fyxable. */
const WORK = [{ type: 'host', value: 'work.freeagentcoder.com' }];
/**
 * The first address of the site. Installed extensions still ask it for /api and /go, the admin signs in there, and a project
 * made in Fyxable is kept in the browser under the address it was made on, so those stay. The pages people read move to the
 * site's own name: until 25 Dec 2026 a search showed both addresses.
 */
const OLD = [{ type: 'host', value: 'brain-rho-roan.vercel.app' }];
const HOME = 'https://www.freeagentcoder.com';
const STAYS = ['api', 'admin', 'go', 'get', 'r', 'testers', 'install', 'fyxable', 'playground', 'webcontainer'];
const ISOLATED = [
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
];

/** @type {import('next').NextConfig} */
const nextConfig = {
  // A separate build folder for test builds, so they never overwrite a running `next dev`.
  distDir: process.env.BRAIN_DIST_DIR || '.next',
  // Workspace packages ship TypeScript source; Next compiles them like app code.
  transpilePackages: ['@agentic/core', '@agentic/project-brain'],
  poweredByHeader: false,
  // A little more than the 1 MB default for admin forms. Testers' zips never come through here: they go straight to storage.
  experimental: { serverActions: { bodySizeLimit: '2mb' } },
  // The Playground became Fyxable, and the test lab became Testing; old links keep working, with their query.
  async redirects() {
    return [
      { source: '/playground', destination: '/fyxable', permanent: true },
      { source: '/admin/lab', destination: '/admin/testing', permanent: false },
      // Two guides answered the same Gemini search and competed with each other; now there is one.
      { source: '/gemini-api-key-vscode', destination: '/free-gemini-api-key-vs-code', permanent: true },
      { source: '/', has: OLD, destination: HOME, permanent: true },
      { source: `/:page((?!(?:${STAYS.join('|')})$)[a-z0-9-]+)`, has: OLD, destination: `${HOME}/:page`, permanent: true },
    ];
  },
  async rewrites() {
    return { beforeFiles: [{ source: '/', has: WORK, destination: '/fyxable' }] };
  },
  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
        ],
      },
      {
        // Pictures and videos: kept for a week, and still shown while a newer one is fetched.
        source: '/media/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=2592000' }],
      },
      {
        // Running a repository in the browser needs SharedArrayBuffer, which
        // needs the page to be cross-origin isolated. Only the workbench pages
        // get these headers: they load nothing from other origins, and the
        // rest of the site keeps its embeds and previews.
        source: '/:area(r|playground|fyxable)/:path*',
        headers: ISOLATED,
      },
      {
        source: '/fyxable',
        headers: ISOLATED,
      },
      { source: '/', has: WORK, headers: ISOLATED },
      // The same pages as on www, which is the one search engines should show.
      { source: '/:path*', has: WORK, headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
      { source: '/fyxable', has: OLD, headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ];
  },
};

export default nextConfig;
