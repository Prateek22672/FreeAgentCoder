import type { Tier } from '../shared/protocol';

/**
 * Senior-engineer playbooks: what a production-quality project in a given
 * stack needs (structure, checks, security, release steps). A matching
 * playbook is added to complex build tasks as a brief, and its quality gates
 * are checked against the commands the agent actually ran before it may finish.
 */

export type GateStatus = 'passed' | 'failed' | 'not_run';
type Requirement = 'always' | 'release' | 'optional';

export interface QualityGate {
    id: string;
    label: string;
    command: string;
    /** Recognizes this gate in a run_command command line. */
    matches: RegExp;
    required: Requirement;
}

export interface Playbook {
    id: string;
    name: string;
    request: RegExp;
    /** Files in the project root that mean the project already uses this stack. */
    projectFiles: string[];
    toolchains: string[];
    /**
     * Files that mean there is something to build or test ("*.ext" matches by
     * ending). When set and none is near the files a task changed, the gates do
     * not apply: a plain HTML page has no build to pass.
     */
    manifests?: string[];
    /** Its gates are required only once the task has changed files (running a project that already compiles needs no analysis). */
    onlyAfterEdits?: boolean;
    guide: string[];
    /** More guide, sent only when the request names what it is for; with none named, all of it. */
    parts?: { when: RegExp; guide: string[] }[];
    gates: QualityGate[];
    security: string[];
    release: string[];
}

export interface CommandRun {
    command: string;
    exitCode: number | null;
    background: boolean;
    /** Order within the task, when known, to tell a check from before the last edit from one after it. */
    seq?: number;
}

export interface GateResult {
    label: string;
    command: string;
    required: boolean;
    status: GateStatus;
    exitCode?: number | null;
    /** It passed or failed before the last edit, so it says nothing about the code as it is now. */
    stale?: boolean;
}

const PM = String.raw`(?:npm|pnpm|yarn|bun)`;

const FLUTTER: Playbook = {
    id: 'flutter',
    name: 'Flutter',
    request: /\b(?:flutter|dart)\b/i,
    projectFiles: ['pubspec.yaml'],
    toolchains: ['flutter', 'dart', 'java', 'android'],
    guide: [
        'Create apps with `flutter create --org com.<yourname> --project-name <snake_case_name> <folder>` so the application ID is not com.example. Keep `publish_to: none` in pubspec.yaml for apps.',
        'Structure: lib/main.dart only starts the app; code lives in lib/src/ (models/, services/, state/, screens/, widgets/). Keep widgets small and pass BuildContext into helper methods (a StatelessWidget has no context field).',
        'Use one state approach (provider or riverpod) consistently, keep business logic out of widgets, and rewrite test/widget_test.dart to test the real app.',
        'Add packages with `flutter pub add <package>`, only ones you use. Use bundled assets or URLs you have verified; never invent image or API URLs.',
        'Platform features (setting the wallpaper, camera, storage) need a real plugin or platform channel plus the matching Android and iOS permissions. Never fake a feature with a label.',
        'Run the app to check it: `flutter run -d windows` or `flutter run -d chrome` with background=true, then read its output with the process tool.',
    ],
    gates: [
        { id: 'format', label: 'Formatting', command: 'dart format --output=none --set-exit-if-changed lib test', matches: /\bdart\s+format\b/, required: 'optional' },
        { id: 'analyze', label: 'Static analysis', command: 'flutter analyze', matches: /\b(?:flutter|dart)\s+analyze\b/, required: 'always' },
        { id: 'test', label: 'Tests', command: 'flutter test', matches: /\bflutter\s+test\b/, required: 'always' },
        {
            id: 'build',
            label: 'Release build',
            command: 'flutter build apk --release',
            matches: /\bflutter\s+build\s+(?:apk|appbundle|ipa|ios|web|windows|macos|linux)\b/,
            required: 'release',
        },
    ],
    security: [
        'No API keys or secrets in Dart code or assets (use --dart-define or a backend).',
        'HTTPS only, with no cleartext traffic allowed in AndroidManifest.xml.',
        'Request only the permissions the app actually uses.',
        'key.properties and the upload keystore are kept out of git.',
        'Release builds use --obfuscate --split-debug-info.',
    ],
    release: [
        'A unique application ID (not com.example) and a real app name.',
        'Version and build number set in pubspec.yaml.',
        'Release signing configured in android/app/build.gradle(.kts) from key.properties.',
        'Launcher icons and splash screen (for example with flutter_launcher_icons).',
        'Target SDK meets the current Google Play requirement.',
        'Privacy policy URL, store listing text and screenshots.',
    ],
};

const WEB: Playbook = {
    id: 'web',
    name: 'Web app',
    request: /\b(?:react(?!\s*native)|next\.?js|vite|vue|svelte|angular|astro|website|web\s*app|web\s*site|landing\s+page|dashboard|frontend|front-end)\b/i,
    projectFiles: [
        'vite.config.ts',
        'vite.config.js',
        'vite.config.mjs',
        'next.config.js',
        'next.config.mjs',
        'next.config.ts',
        'svelte.config.js',
        'astro.config.mjs',
        'angular.json',
    ],
    toolchains: ['node', 'npm'],
    manifests: ['package.json'],
    guide: [
        'A portfolio, CV or personal site: create_project kind react with starter "portfolio" and the direction the brief names: a finished, designed site from the kit, checked at desktop and phone widths, where you only fill src/data/site.ts. Plain HTML only when the user asks for it.',
        'If no stack is named for another website (a landing page, a business site): create_project kind static: plain HTML, CSS and JavaScript with the design kit (headline lines, reveals, the nav and its phone menu, image frames, a timeline, a working form), set up instantly with nothing to install. Use kind react for a site with app state, screens or data, or when React is asked for (kind next for Next.js); it installs and configures Vite, React, TypeScript, Tailwind CSS 4 and the same kit, and checks that it builds. Write only the pages and their styles: never hand-write the reveal, nav or menu scripts the kit already has. Without create_project, by hand: `npx --yes create-vite@latest <folder> --template react-ts --no-interactive --no-immediate` (without --no-interactive it waits for answers it never gets).',
        'Structure for an app: src/components/ (small typed components, one per file), src/pages/ (one per screen), src/hooks/ (data loading and shared logic), src/lib/ (an api.ts wrapper around fetch, helpers), src/data/ (content and seed data in one place), src/types.ts.',
        'React: pages with react-router-dom (createBrowserRouter, a layout route for the shared header and footer, a 404 route); state in useState/useReducer and context, a store library only when several screens share a lot of state; data loaded in hooks with loading, empty and error states (TanStack Query when there is a lot of server data); forms controlled, validated, and showing their errors next to the field.',
        'Next.js when it is asked for, or when pages need search ranking with server data: create_project kind next, or by hand `npx create-next-app@latest <folder> --ts --tailwind --eslint --app --src-dir --import-alias "@/*" --use-npm --yes` in the background. App Router: app/layout.tsx, a folder with page.tsx per route, Server Components by default and "use client" only on the interactive parts, API in app/api/<name>/route.ts, metadata exported from each page, next/image and next/link.',
        "Vue, Svelte or another framework only when named: Vite templates vue-ts or svelte-ts with the same flags, Angular with `npx @angular/cli@latest new <folder> --defaults --skip-git`. Keep each one's own conventions (Vue single-file components with Pinia for shared state, Svelte 5 runes, Angular standalone components).",
        'Tailwind CSS 4 (what npm installs): no init command and no tailwind.config.js. With Vite, npm install -D tailwindcss @tailwindcss/vite, add tailwindcss() to the plugins in vite.config.ts, and make @import "tailwindcss"; the first line of src/index.css (theme colours and fonts under @theme there). Remove the template styles from index.css and App.css.',
        'Icons: lucide-react has no brand logos (no Github, Linkedin, Twitter or X): draw those as small inline SVG components. Check other icon names exist before importing them.',
        'Everything in client code is public: only VITE_ or NEXT_PUBLIC_ variables reach the browser, never secrets.',
        'Accessible (labels, alt text, keyboard focus) and responsive at phone width, with loading and error states.',
        'Check it runs, at a desktop and a phone width. An app: start the dev server with background=true, then check_page with its url (for example http://localhost:5173/). Plain files: check_page with the HTML file. Then test_app on the same address or file, which presses every button and link. Fix every error and every layout problem it reports (text running off the screen, a title below the first screen), then call it with a script that uses the main controls and returns what changed. The editor shows a plain page to the user when you finish, so do not start a server for one. A flow that needs a sequence (sign up, add something, see it appear): walk it with browser.',
    ],
    gates: [
        {
            id: 'typecheck',
            label: 'Type check',
            command: 'npx tsc --noEmit',
            matches: new RegExp(String.raw`\btsc\b|\b${PM}\s+(?:run\s+)?(?:typecheck|type-check|check-types|check)\b`),
            required: 'optional',
        },
        { id: 'lint', label: 'Lint', command: 'npm run lint', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?lint\b|\beslint\b|\bbiome\s+(?:check|lint)\b`), required: 'optional' },
        { id: 'test', label: 'Tests', command: 'npm test', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?test\b|\bvitest\b|\bjest\b|\bplaywright\s+test\b`), required: 'optional' },
        { id: 'build', label: 'Production build', command: 'npm run build', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?build\b|\b(?:next|vite|astro|ng)\s+build\b`), required: 'always' },
    ],
    security: [
        'No secrets or private API keys in client code or committed .env files.',
        'User input is never rendered as raw HTML (no dangerouslySetInnerHTML or v-html with user data).',
        'Dependencies checked with `npm audit --omit=dev`.',
        'Security headers (CSP, HTTPS redirect) set on the host.',
    ],
    release: [
        'The production build passes with no type errors.',
        'Page titles, meta description, favicon and social preview image.',
        '.env.example documents every variable.',
        'Deploy config for the chosen host (vercel.json, netlify.toml or a Dockerfile).',
        'A 404 page and no broken links.',
    ],
};

const NODE_API: Playbook = {
    id: 'node-api',
    name: 'Node.js API',
    request: /\b(?:express|fastify|nestjs|hono|koa|node(?:\.js)?\s+(?:api|server|backend)|rest\s*api|graphql\s+(?:api|server)|api\s+server)\b/i,
    projectFiles: [],
    toolchains: ['node', 'npm'],
    manifests: ['package.json'],
    guide: [
        'Structure: src/routes/, src/services/, src/db/, src/middleware/, src/config.ts; validate every request body and query (for example with zod).',
        'Configuration from environment variables with an .env.example; fail fast when one is missing.',
        'Consistent JSON errors with correct status codes, and a GET /health endpoint.',
        'Check it runs: start the server with background=true, then fetch_url its /health endpoint.',
    ],
    gates: [
        {
            id: 'typecheck',
            label: 'Type check',
            command: 'npx tsc --noEmit',
            matches: new RegExp(String.raw`\btsc\b|\b${PM}\s+(?:run\s+)?(?:typecheck|type-check|check-types|build)\b`),
            required: 'optional',
        },
        { id: 'test', label: 'Tests', command: 'npm test', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?test\b|\bvitest\b|\bjest\b|\bnode\s+--test\b`), required: 'always' },
    ],
    security: [
        'All input validated and size-limited.',
        'Parameterized queries or an ORM; no SQL built from strings.',
        'Passwords hashed with bcrypt or argon2; tokens signed with a secret from the environment.',
        'helmet, rate limiting and a CORS allowlist.',
        'Secrets only in environment variables, with .env in .gitignore.',
    ],
    release: [
        'Health check and graceful shutdown.',
        'Structured logging that never prints secrets.',
        'A Dockerfile or deploy config.',
        'Database migrations committed.',
        '.env.example lists every variable.',
    ],
};

/**
 * Frontend, API and database together. Without it a "MERN app" request got
 * only the generic guide, and a React app and an Express server were built as
 * two unrelated folders, each with its own port and no way to talk.
 */
const FULLSTACK: Playbook = {
    id: 'fullstack',
    name: 'Full-stack app',
    request:
        /\b(?:mern|mean|mevn|pern|full[\s-]?stack|mongo(?:db|ose)?)\b|\b(?:react|vue|angular|svelte)\b[\s\S]{0,60}\b(?:express|node(?:\.js)?\s+(?:back-?end|server|api))\b|\b(?:express|node(?:\.js)?\s+(?:back-?end|server|api))\b[\s\S]{0,60}\b(?:react|vue|angular|svelte)\b/i,
    projectFiles: [],
    toolchains: ['node', 'npm'],
    manifests: ['package.json'],
    guide: [
        'Start with create_project kind fullstack: it sets up everything below, wired and building, in one step. The layout it makes (and, without that tool, what to build by hand): one project folder with client/ (Vite + React + TypeScript + Tailwind CSS) and server/ (Express + TypeScript), each with its own package.json, plus a root package.json with concurrently and the scripts "dev" (`npm run dev --prefix server` and `npm run dev --prefix client` together), "build" and "start".',
        "The product first. Before any screen, write the app's main jobs from the brief as the plan (PackLight: create a trip with dates and a weight limit, add items with weights, see the total against the limit), and build each one end to end, form, API route, model and list, before any polish. Sign-in comes ready with create_project: build on it, never rewrite it. Extras the brief did not ask for (Google sign-in, emails, payments) wait for the offer at the end.",
        'Server: src/index.ts (reads the config, connects the database, starts listening on PORT, default 4000), src/app.ts (express(), express.json() with a size limit, the routes, one error handler), src/routes/, src/controllers/, src/models/ (Mongoose schemas with TypeScript types), src/middleware/ (auth, validation, errors), src/config.ts (reads and checks every environment variable). Develop with `tsx watch src/index.ts`; build with tsc to dist/.',
        'API: every route under /api, every body and query validated with zod, errors passed to the one error handler, which answers { "error": message } with the right status (400, 401, 404, 409, 500), and GET /api/health. Lists are paginated.',
        "The client calls relative /api/... URLs through one src/lib/api.ts (JSON in and out, throws with the server's error message; it reads the body as text and parses it only when it is JSON, so a plain-text answer such as a rate limit shows its own words, never an Unexpected token error; every page calls it, none calls fetch itself), and vite.config.ts proxies /api to http://localhost:4000, so development needs no CORS and no host written into the code. In production the server serves client/dist, or CORS allows only the client's address.",
        'MongoDB: the address comes from MONGODB_URI in server/.env, with server/.env.example. Use the one the user gave, or a local MongoDB if inspect_environment finds mongod; otherwise a development MongoDB (mongodb-memory-server), so the app runs with nothing to install. Its first start downloads MongoDB once for the computer (about 800 MB on Windows, a few minutes): start the server in the background, wait for "API listening" with the process tool, and never restart it while it says Downloading. Say in the report how to switch to a free MongoDB Atlas cluster. Never write a real connection string or password into code.',
        'Sign-in, when the app needs accounts: passwords hashed with bcrypt, a JWT signed with JWT_SECRET from the environment and kept in an httpOnly, sameSite cookie (never localStorage), a requireAuth middleware on private routes, and on the client an auth context, a guarded route and a sign-out. Sign-up signs the new user in too (sets the cookie), and sign-up, sign-in and /me all answer { user } with the same public fields.',
        "One answer shape, written once and used everywhere: { data } for records (a list, or one record) and { user } for sign-in, with src/lib/api.ts returning exactly that data under matching types. A server that sent { trips } to a client expecting an array left the dashboard blank, then crashed on the first new trip.",
        "Forms and the API agree on every field. A date input sends \"2026-06-15\" and a number input sends text, so the server takes them as forms send them (the starter's fields.date and fields.number; never z.string().datetime() or z.number() alone), and every form shows the server's error message (api.ts throws it) beside its button, never swallowing it. A real app could not save a single trip: the form sent a date, the server wanted a date-time, and the form said nothing.",
        'A seed script (npm run seed in server/) with a few realistic records, so every screen has something to show the first time. It ends by disconnecting, stopping any in-memory database it started (await memoryServer.stop()) and exiting with process.exit, success or failure: a seed that left mongodb-memory-server running never returned. The starter\'s development database keeps its data in server/.data across restarts; one made by hand with no dbPath is emptied on every restart (tsx watch restarts after each edit), so seed it from the server at startup.',
        "An account to try it with, when the user asks for one or a check needs one: the starter's development database has demo@example.com / Demo-pass-123; otherwise sign one up through the app's own sign-up route (curl -X POST, the body as the form sends it) and give the user that email and password. Never add a route that creates users or an admin, or a password written in the code: a real task did, and the account was gone at the next restart anyway.",
        'Servers: start the dev script once with background=true and leave it running; tsx watch and Vite reload by themselves after every edit, so a change needs no restart. Starting the same app again stops its earlier run first. Never stop a server by killing its PID, and never let a second copy take the next port (5174): its page talks to an API that may be the old one.',
        "Fixing an app that exists: read the route and the screen that uses it together. A list that stays empty after a save, or a screen that crashes with \"trips.map is not a function\" or \"items.reduce is not a function\", is nearly always the server answering { trips: [...] } where the client reads an array (or the reverse): make every caller read what the route sends, then check_page that screen after creating an item. \"Not authenticated\" right after sign-up means sign-up did not set the cookie.",
        'Postgres (PERN) instead of MongoDB: Prisma or Drizzle with migrations committed, DATABASE_URL from the environment, and the same layout. SQLite for a local-only app.',
        "Prove each main job works the way a person does it before calling it done: npm run typecheck in server/ and npm run build in client/ pass; the root dev script runs with background=true; curl the main action with the body exactly as the form sends it and read it back; then check_page http://localhost:5173/ with a script that signs up or in and does the main action through the screens (page.fill, page.click, page.waitFor), finishing only when the new item shows. Sign-in working while the main action fails is not done.",
        'When it works, end with one offer for what comes next, such as hosted data and sign-in so it runs beyond this computer: Supabase (Postgres, sign-in and file storage, with a free plan), or Firebase, Neon (Postgres) or MongoDB Atlas. With the Supabase MCP server connected in Settings, MCP servers, the agent can see the project\'s tables and logs.',
    ],
    gates: [
        {
            id: 'typecheck',
            label: 'Type check',
            command: 'npx tsc --noEmit',
            matches: new RegExp(String.raw`\btsc\b|\b${PM}\s+(?:run\s+)?(?:typecheck|type-check|check-types)\b`),
            required: 'always',
        },
        { id: 'test', label: 'Tests', command: 'npm test', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?test\b|\bvitest\b|\bjest\b|\bnode\s+--test\b`), required: 'optional' },
        { id: 'build', label: 'Production build', command: 'npm run build', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?build\b|\bvite\s+build\b`), required: 'always' },
    ],
    security: [
        'Every input validated with zod before it reaches the database, so no query operators ({ "$gt": "" }) from a request reach MongoDB.',
        'Passwords hashed with bcrypt; JWT_SECRET and MONGODB_URI only in server/.env, which is in .gitignore.',
        "helmet, a rate limit on the sign-in and sign-up routes that answers JSON ({ error }) and is generous enough to test with (about 50 tries in 15 minutes, never a handful: 5 locked a real user out while trying the form), and CORS limited to the client's address.",
        'Error answers never include stack traces or database messages in production.',
        'Each user only reads and changes their own records: every query is filtered by the signed-in user.',
    ],
    release: [
        'The client build is served by the server, or deployed separately (for example the client on Vercel and the server on Render or Railway) with the API address in VITE_API_URL.',
        'MONGODB_URI points at a hosted database (MongoDB Atlas) with its network access list set.',
        'A health check, graceful shutdown and structured logs without secrets.',
        'README with setup, seed, run and deploy steps; .env.example lists every variable.',
    ],
};

/**
 * An AI chatbot. A real "AI Student Chatbot" build spent 48 steps and 900K tokens on a model the provider had
 * retired ("llama3-8b-8192 has been decommissioned"), a key that was never set ("Invalid API Key") and a dozen
 * throwaway test scripts, and asked the user to install uv first. The chat starter has none of that to get wrong.
 */
const CHAT: Playbook = {
    id: 'chat',
    name: 'AI chat app',
    request: /\b(?:chat\s?bots?|ai\s+(?:chat|assistant|tutor|helper|companion)|chat\s+(?:app|assistant|interface|ui)|gen\s?ai\s+(?:app|project|chat\w*)|llm\s+(?:app|api|chat\w*))\b/i,
    projectFiles: [],
    toolchains: [],
    guide: [
        'Start with create_project kind chat, stack python when the user asks for Python, Flask or FastAPI and node otherwise: a server that keeps the API key and streams the answers, a chat page with Stop and New chat, tests, and a demo mode that says so until there is a key. Never build the chat by hand.',
        "Make it the user's: its personality, audience and rules in prompt.md, its name, greeting and three suggestions in public/index.html, its colours at the top of public/chat.css.",
        'The key goes in .env, put there by the user: never ask for it in this chat and never write one into a file. Never write a model name from memory into the code (models are retired); the server asks the provider for its current one.',
        'Tests go in tests/ (Python) or test/ (Node) and run with the project\'s test command; write no throwaway scripts (tmp_test.py, test_groq.py).',
        "Check it like a person: start the server with background=true, then check_page http://localhost:8000/ with a script that fills 'Message', clicks 'Send' and waits for the answer (\"Demo mode\" until there is a key).",
    ],
    gates: [{ id: 'test', label: 'Tests', command: 'the project\'s tests (pytest or npm test)', matches: new RegExp(String.raw`\bpytest\b|\b${PM}\s+(?:run\s+)?test\b|\bnode\s+--test\b`), required: 'always' }],
    security: ['The API key only in .env on the server, .env in .gitignore, never in the page or in git.', 'Questions are size-limited and the conversation sent is capped.'],
    release: ['.env.example lists every variable.', 'A health endpoint (GET /api/health).'],
};

/**
 * A Chrome or Edge extension. Without its own guide, "a chrome extension that summarises any website" got the web
 * playbook (for "website"): its site starters, and a production build gate an extension, which has no build, never passes.
 */
const EXTENSION: Playbook = {
    id: 'extension',
    name: 'Browser extension',
    request: /\b(?:chrome|browser|edge|firefox|brave)\s+(?:extension|add-?on|plugin)s?\b|\bmanifest\s*v?3\b|\bweb\s*extensions?\b/i,
    projectFiles: [],
    toolchains: ['node'],
    manifests: ['manifest.json'],
    guide: [
        'Start with create_project kind extension: Manifest V3 with a popup that runs content.js on the clicked tab and shows what it returns, options kept in chrome.storage.sync, a service worker that sets defaults, and npm run check. Never write the extension by hand or from a site starter (static, react).',
        'Make it do what was asked: the work on the page goes in content.js (its last value is what the popup receives), the popup shows it (popup/popup.html, popup.js), settings go in options/. Add a permission only for what it uses: host_permissions for the sites it fetches, content_scripts only when it must run without a click.',
        'Every script is a file in the folder: no inline <script> or onclick=, nothing loaded from a CDN (put a library it needs in the folder), no eval or new Function.',
        'Run npm run check after every change and fix what it names. The popup runs only inside the browser, so check_page cannot open it: finish by telling the user how to load it (chrome://extensions, Developer mode, Load unpacked, the folder).',
    ],
    gates: [{ id: 'check', label: 'Extension check', command: 'npm run check', matches: new RegExp(String.raw`\b${PM}\s+(?:run\s+)?check\b|\bnode\s+scripts[\\/]check\.mjs\b`), required: 'always' }],
    security: ['The fewest permissions: activeTab with scripting, never <all_urls> unless the user wants every site.', 'No remote code: every script ships in the folder.'],
    release: ['README says how to load it unpacked and why it needs each permission.', 'Icons at 16, 32, 48 and 128 pixels in manifest.json before the Chrome Web Store.'],
};

const PYTHON_API: Playbook = {
    id: 'python-api',
    name: 'Python backend',
    request: /\b(?:fastapi|django|flask|python\s+(?:api|backend|server|web\s*app))\b/i,
    projectFiles: ['manage.py'],
    toolchains: ['python'],
    guide: [
        'Work in a virtual environment: uv if it is installed, otherwise python -m venv .venv, which always works. Never stop to ask about uv or poetry. Pin dependencies.',
        'Structure: app/ (routers or views, models, schemas, services) and tests/; settings from environment variables.',
        'Validate input with pydantic or forms and return proper status codes.',
        'Check it runs: start uvicorn or `manage.py runserver` with background=true, then fetch_url a health or home URL.',
    ],
    gates: [
        { id: 'lint', label: 'Lint', command: 'ruff check .', matches: /\bruff\b|\bflake8\b|\bpylint\b/, required: 'optional' },
        { id: 'types', label: 'Type check', command: 'mypy .', matches: /\bmypy\b|\bpyright\b/, required: 'optional' },
        { id: 'test', label: 'Tests', command: 'python -m pytest', matches: /\bpytest\b|\bmanage\.py\s+test\b/, required: 'always' },
    ],
    security: [
        'DEBUG off and SECRET_KEY read from the environment in production.',
        'ORM or parameterized SQL only.',
        'Passwords hashed with argon2 or bcrypt; CSRF protection on forms; CORS allowlist.',
        'Pinned dependencies checked with pip-audit.',
    ],
    release: [
        'Locked dependencies (uv.lock, poetry.lock or a pinned requirements.txt).',
        'Migrations committed.',
        'A production server (gunicorn or uvicorn workers) and a Dockerfile.',
        'A health check endpoint.',
        '.env.example lists every variable.',
    ],
};

const ML: Playbook = {
    id: 'ml',
    name: 'Machine learning',
    request:
        /\b(?:machine\s+learning|deep\s+learning|ml\s+(?:model|pipeline|project|app)|neural\s+net\w*|train(?:ing)?\s+(?:a\s+)?model|fine-?tun\w*|pytorch|tensorflow|keras|scikit-learn|sklearn|hugging\s*face|transformers)\b/i,
    projectFiles: [],
    toolchains: ['python'],
    guide: [
        'Structure: src/ (data.py, model.py, train.py, evaluate.py), configs/, notebooks/; data/ and models/ git-ignored.',
        'Reproducible: fixed seeds, pinned versions, hyperparameters in a config file or CLI arguments rather than hard-coded.',
        'Never load a whole dataset to look at it; check shapes and a few rows.',
        'Prove the pipeline end to end with a smoke run: a tiny subset, one epoch or a few batches, on CPU if there is no GPU.',
        'Log metrics and save checkpoints to models/ together with the config used.',
    ],
    gates: [
        {
            id: 'smoke',
            label: 'Smoke run on a tiny subset',
            command: 'python src/train.py --epochs 1 --limit 100',
            matches: /\bpython3?\b[^\n]*\b(?:train|fit|main|run|pipeline|evaluate|predict|infer)\w*\.py\b|\bpython3?\s+-m\s+\S*(?:train|main)\b/,
            required: 'always',
        },
        { id: 'test', label: 'Tests', command: 'python -m pytest', matches: /\bpytest\b/, required: 'optional' },
        { id: 'lint', label: 'Lint', command: 'ruff check .', matches: /\bruff\b|\bflake8\b/, required: 'optional' },
    ],
    security: [
        'No datasets with personal data, model weights or tokens (HF_TOKEN, API keys) committed to git.',
        'Pickle or torch checkpoints only loaded from trusted sources.',
        'Licenses of datasets and pretrained models checked.',
    ],
    release: [
        'README explains setup, getting the data, and reproducing the results.',
        'Locked dependencies.',
        'Evaluation metrics recorded with the config that produced them.',
        'A model card for any published model.',
    ],
};

/** What a documents request is for, to send only the part of the guide it needs. */
const DECK_WORDS = /\b(?:pptx?|power\s*point|slides?|slide\s*deck|deck|presentation)\b/i;
const WORKBOOK_WORDS = /\b(?:excel|xlsx|spreadsheets?|workbooks?)\b/i;
/** "An Excel report" is a workbook, not a Word report. */
const REPORT_WORDS = /\b(?:pdf|docx|word\s+(?:doc|document|file)|(?<!(?:excel|xlsx|spreadsheet)\s)report|infographic|poster|brochure|handout)\b/i;
const SCRIPT_WORDS = new RegExp(`${REPORT_WORDS.source}|${WORKBOOK_WORDS.source}`, 'i');

/**
 * Slides, PDFs, Word and Excel files made by a script. The guide holds the
 * mistakes that cost real tasks most: colour formats that differ between
 * python-pptx and matplotlib, paths that only work from one folder, and
 * converters that are rarely installed.
 */
const DOCUMENTS: Playbook = {
    id: 'documents',
    name: 'Documents, workbooks and presentations',
    request: /\b(?:pptx?|power\s*point|slides?|slide\s*deck|presentation|pdf|docx|word\s+(?:doc|document|file)|xlsx|spreadsheets?|workbooks?|excel|report|infographic|poster|brochure|handout)\b/i,
    projectFiles: [],
    toolchains: ['python'],
    manifests: ['*.py'],
    guide: [],
    // Only what the request is for: a deck does not need the Word rules, and a report does not need the slide rules.
    parts: [
        {
            when: DECK_WORDS,
            guide: [
                'A presentation, deck or slides means a real .pptx file (and a PDF copy), not an HTML page, unless the user asks for web slides. Build every deck with make_deck: never write python-pptx or matplotlib code for slides.',
                'Make it look like a deck made with Gamma, the standard people now expect. Plan the story first: a title slide with a picture, an opening that frames the question, sections in a logical order, a close with the takeaways, then a closing statement and sources. Ten to twelve slides for a talk.',
                'Each slide: a short tag (subtitle, two or three words in capitals, e.g. "WHY IT MATTERS"), a title that is the point as a sentence ("AI already reads scans faster than doctors", not "Healthcare"), and one visual anchor: icons on cards, a picture filling one side, a chart, a big number, a table, steps or a timeline. Prefer cards with icons, steps and tables over bullet lists; use bullets at most twice per deck.',
                'Layout for the content: four short ideas are cards (2 x 2, each with an icon, a two-word heading and one sentence); a comparison is two_columns; risks and remedies or options side by side are a table, or a matrix when each row is a kind (a coloured tag per row, legend chips for what the colours mean); a scenario or case study is quote_panels (the message itself beside the questions it raises); a framework or loop is stages along one line; a list of limits under one photo is a banner; a process is steps; dates are a timeline; one strong figure is big_number; trends with real figures are a chart; three examples with pictures are a gallery. Never three slides alike in a row, and no empty section slides in a short deck.',
                'Use callout on two or three key slides for the one line to remember ("Final thought: …"), and end with closing: the conclusion as one strong sentence, subtitle "Thank you".',
                'Facts: only figures you are sure of, rounded, with their source on the slide (chart and big_number need one). Never invent scores, ratings or percentages to fill a chart: without real figures use cards or a table. A quote only when you are certain of the exact words and who said them; otherwise leave it out. A question with two sides ("is X an advantage or a disadvantage") gets both sides fairly, then a clear conclusion. End with a sources slide that lists what you cited.',
                'Keep the user\'s folder clean: only the .pptx and its PDF go where the user asked. Save pictures with find_image under .freeagentcoder/images/ (e.g. save_as ".freeagentcoder/images/ai-doctor.jpg") and pass that path as image. Never leave scripts, drafts or extra copies beside the deck.',
                'Pictures: find_image with concrete, photographable subjects ("radiologist reading a scan on screen", "robot arms in a car factory"), for the title slide and two or three others; pass the saved file as image with its credit, and it fills one side of the slide. Check each result fits the point: a picture that does not clearly show it (an old print, an unrelated landscape) is worse than none, so drop it and use imageNote or another layout.',
                'Theme: workshop (white, bold, blue title slide) for business, school and training; editorial (dark charcoal, serif, copper) for culture, history and stories; terminal (black, mono) for technology; or midnight, ember, ivory, forest, ocean. Keep one theme for the whole deck.',
                'Steps cost the user tokens, so keep a deck to a few: get every picture in one find_image call (images: a list of query and save_as), then one make_deck call. make_deck creates the folder, checks the file and exports the PDF itself: no mkdir, no Python, no check_document after it.',
                'If make_deck says Not built, change only the fields it lists (it shows how each slide is written) and call it again with the same path; never switch to writing a script, and never make a second deck file. To change a deck later, call make_deck again on the same path with the edited outline.',
                'make_deck returns the file check and a review of the rendered slides. Fix what it lists by changing the outline and calling make_deck again, at most three rounds, and tell the user what the last review still noted. Never edit the .pptx by hand.',
            ],
        },
        {
            when: SCRIPT_WORDS,
            guide: [
                'A report or a workbook is made by one build script kept out of sight in .freeagentcoder/scripts/build_<name>.py (the user sees only the file it makes), unless the script itself is what was asked for. After any change, run that script again; never edit an output by hand, and edit the one script instead of writing a new one.',
                'Paths from the script itself: HERE = os.path.dirname(os.path.abspath(__file__)), and every figure and output joined to HERE, so it runs from any folder. Write each figure to the exact name the document reads.',
                'Colours: keep the palette as hex strings ("1B2A33"). matplotlib takes "#1B2A33" and python-docx RGBColor.from_string("1B2A33"). Never pass a 0-255 tuple to matplotlib. Figures with matplotlib (Agg backend): axis limits from the data, never a fixed range smaller than the values; labelled axes; 200 dpi PNGs; one idea per figure.',
                'Write text files with encoding="utf-8".',
            ],
        },
        {
            when: REPORT_WORDS,
            guide: [
                'Word documents (python-docx): built-in Heading 1-3 styles, a title page, paragraph spacing instead of empty paragraphs, tables with a header row and the same style throughout, images with captions, page numbers in the footer. PDF reports (reportlab platypus): the same structure, with a header and page numbers, and no page left blank.',
                'Facts: only figures you are sure of, with their source; never invent figures to fill a table or a chart.',
                'Then run check_document on every .docx and .pdf you made: it checks the file and looks at the rendered pages. Fix what it lists, rebuild and check again (at most three rounds).',
            ],
        },
        {
            when: WORKBOOK_WORDS,
            guide: [
                'An Excel file means a real .xlsx written with openpyxl (pandas only to read the source data). A workbook people can use: a Summary sheet first with the key figures (and a chart when it helps), then one sheet per table of data.',
                'Each table: a bold header row with a fill, frozen under it (ws.freeze_panes = "A2"), an Excel table (ws.add_table) or at least an auto filter, column widths set to fit the content, and no merged cells inside the data.',
                'Numbers stay numbers: write int, float and datetime values, never text such as "1,200.50", and give them a number format ("#,##0.00", "0.0%", "dd mmm yyyy"). Totals and anything worked out from other cells are formulas (=SUM(B2:B40), =IFERROR(C2/B2,0)), so the workbook recalculates when someone edits it.',
                'Charts with openpyxl.chart (BarChart, LineChart, PieChart) built from cell references, with a title and axis titles, placed beside their table, not over it. Conditional formatting (CellIsRule, ColorScaleRule) only for what should stand out.',
                'Then run check_document on the .xlsx: it reports cell errors, formulas that point at a missing sheet or at empty cells, figures stored as text, totals typed in, a header that scrolls away and text cut off by narrow columns. Fix the build script, rebuild and check again (at most three rounds).',
            ],
        },
    ],
    gates: [
        {
            id: 'build',
            label: 'Deck or document built',
            command: 'make_deck (decks) or python build_<name>.py (reports)',
            matches: /\bpython3?\b[^|;&]*\.py\b|^make_deck\b/,
            required: 'always',
        },
    ],
    security: ['No personal data or API keys in the document or the script.'],
    release: ['The script, its outputs and a short README on how to rebuild them.'],
};

export const DOCUMENT_EDIT_ID = 'document-edit';

/**
 * Changing a file that is there. No required check: a build gate made a PDF conversion "not finished" until a script ran,
 * and at the end of a real chat the agent re-ran its scripts to satisfy it, adding a template to the person's report again.
 */
export const DOCUMENT_EDIT: Playbook = {
    id: DOCUMENT_EDIT_ID,
    name: 'Changing your document',
    request: /$^/,
    projectFiles: [],
    toolchains: [],
    manifests: [],
    guide: [
        'Change the file the person means. Never make a new deck or document instead, and never rebuild it from scratch.',
        'First run check_document on each file: it lists what is on every page. "The 2nd slide" is page 2 of the file being changed, counted from its start as it is now, never the second of what is being added to it, unless the person says "of those". "The last 4 pages" of a named file are its last four. Never work them out from paragraph or image counts. If the note above read it differently, the person\'s own words win.',
        'Then make every change in ONE call to edit_document: a page or slide that should show only a picture is replace_page_with_image (it takes the old page away itself), remove_pages takes pages away with nothing in their place, append_pages adds pages from another file, replace_image swaps one picture inside a page when the person says "the 2nd image", replace_text changes words, and export_pdf makes a PDF. It keeps everything else as it was, checks the result, saves it and lists the new pages. Do not write python-docx or python-pptx for these, and do not read the file with a script first.',
        'Page numbers are those of the file as it is now, so several changes in one call cannot get in each other\'s way. Compare the list it returns with what was asked: if something is off, change only that, in another call.',
        'If it says a file is open in another app, stop and ask the person in one line to close it. Never kill their app with taskkill or Stop-Process.',
        'Only for what edit_document cannot do, write one script under .freeagentcoder/scripts/ that works on a copy under .freeagentcoder/work/, and run it once: it is not safe to run again on its own output. Nothing extra goes in the person\'s folder. Use python, not python3, and do not switch between them: on Windows they can be different installs. /tmp in Git Bash is not a path Windows Python can open.',
        'When it is done, say in two to four plain lines what changed and where the file is, with what you could not check. No "Changes", "Verification" or "Security" headings.',
    ],
    gates: [],
    security: [],
    release: [],
};

/**
 * A script that does a chore on the user's files or data: rename and sort, convert, merge, clean, fetch, report. It
 * runs on real files, so it is safe by default and tried on a sample first.
 */
const AUTOMATION: Playbook = {
    id: 'automation',
    name: 'Automation script',
    request: /\b(?:python\s+script|scripts?\s+(?:to|that|which)|automat(?:e|es|ed|ing|ion)|batch[\s-](?:rename|convert|resize|process)|(?:rename|sort|organi[sz]e|move|resize|convert)\s+(?:all\s+)?(?:my|the|these|all)\s+(?:files|photos|pictures|images|pdfs|documents)|scrap(?:e|er|ing)|cron\s+job|task\s+scheduler)\b/i,
    projectFiles: [],
    toolchains: ['python'],
    manifests: ['*.py'],
    guide: [
        'The script is what was asked for: keep it in the user\'s folder with a clear name (rename_photos.py), a docstring saying what it does and the command to run it, argparse options for the folders and choices, and `if __name__ == "__main__":`. The standard library first (pathlib, csv, shutil, datetime); a package only when it does the job much better (openpyxl, pandas, requests, Pillow), listed in requirements.txt.',
        'Safe by default: anything that moves, renames, overwrites or deletes files has --dry-run, which lists what it would do; it never overwrites an existing file (it adds a number instead), it writes what it changed to a log (changes.csv) so it can be undone, and it moves files to a trash folder rather than deleting them.',
        'Try it on a sample first: copy a few of the user\'s files, or make some, into .freeagentcoder/sample/, run it there with --dry-run, then for real, and read what it printed and the files it made. Never run it first on the user\'s real files; when it is right, give the user the one command to run it on theirs.',
        'It runs from anywhere: paths come from its options or from its own folder (Path(__file__).parent), never from where it was started; pathlib, so Windows and macOS paths both work; text files read and written with encoding="utf-8".',
        'It fails clearly: a missing folder, an unreadable file or a bad row is one plain line saying what to do; it carries on with the rest and ends with a summary ("12 renamed, 2 skipped: …"), with no stack trace for a problem it expected.',
        'Reading the web: an official API or a download link when there is one; otherwise requests with a timeout and a browser User-Agent, a pause between pages, and the site\'s robots.txt respected.',
        'To run it on a schedule (every Monday, each morning), give the exact Task Scheduler steps (Windows) or crontab line (macOS, Linux) with the full paths to python and the script; do not set it up yourself.',
    ],
    gates: [{ id: 'run', label: 'Ran on a sample', command: 'python <script>.py --dry-run, then for real, on a sample folder', matches: /\bpython3?\b[^|;&]*\.py\b/, required: 'always' }],
    security: ['No API keys or passwords in the script: read them from environment variables or a .env file that git ignores.', 'It touches only the folders it is given.'],
    release: ['A README: what it does, how to install what it needs (pip install -r requirements.txt) and the exact command to run it.'],
};

const DOTNET: Playbook = {
    id: 'dotnet',
    name: '.NET',
    request: /\b(?:asp\.?net|\.net\s*(?:core|\d)|blazor|razor\s+pages|entity\s*framework|ef\s*core|c#|csharp)\b/i,
    projectFiles: ['global.json', 'Directory.Build.props'],
    toolchains: ['dotnet'],
    manifests: ['*.csproj', '*.sln'],
    guide: [
        'Create with the dotnet CLI and non-interactive flags (dotnet new mvc -n Name, dotnet new webapi). Add packages with dotnet add package, pinned to the SDK major version.',
        'Configuration in appsettings.json with secrets from user-secrets or environment variables; EF Core migrations or EnsureCreated plus a seed for a demo.',
        'Check it: dotnet build with no warnings, then dotnet run with background=true and fetch_url the home page and one API endpoint.',
    ],
    gates: [
        { id: 'build', label: 'Build', command: 'dotnet build', matches: /\bdotnet\s+build\b/, required: 'always' },
        { id: 'test', label: 'Tests', command: 'dotnet test', matches: /\bdotnet\s+test\b/, required: 'optional' },
    ],
    security: [
        'ASP.NET Core Identity for passwords, lockout and roles; never a custom password table.',
        'Anti-forgery on every state-changing form; EF Core queries only, no SQL built from input.',
        'Authorization on the server for every page and endpoint, not only hidden links.',
    ],
    release: ['Production appsettings with HTTPS and HSTS, secrets outside source control, and a README with run steps and demo logins.'],
};

/**
 * Running a project so the user can see it, including installing a missing
 * toolchain from a file they supplied. Learned from a real chat where the agent
 * told the user six times to install Flutter, ignored the zip they downloaded,
 * and wrote %USERPROFILE% into Git Bash, which made a folder by that name.
 */
const RUN: Playbook = {
    id: 'run',
    name: 'Run and preview',
    request: /(?!)/,
    projectFiles: [],
    toolchains: [],
    guide: [
        'The goal is the project running and a link (or window) the user can open. Do it yourself; never hand the user commands you can run.',
        'Find the project first: the folder the user named, then how it starts (package.json scripts, pubspec.yaml, manage.py, requirements.txt, *.csproj, index.html).',
        'First run inspect_environment. Toolchains FreeAgentCoder installed before (in %LOCALAPPDATA%\FreeAgentCoder\sdk) are already on PATH for your commands: if it lists Flutter, just use flutter. Never install, unpack or delete that folder again; the editor refuses it.',
        'Install only the minimum the preview needs, nothing "recommended". Flutter in a browser: only the Flutter SDK, which already contains Dart; run it with -d web-server, which needs no Chrome, no Android Studio, no Visual Studio and no flutter doctor fixes. Android, iOS or Windows desktop builds need more (Android SDK, Xcode, Visual Studio C++): never install those just to show the app; use the web preview. Node or Python projects: only their runtime and the dependencies of the project.',
        'Only when it is truly missing and the user gave an installer or zip (in the message or the project folder): unpack it once into %LOCALAPPDATA%\FreeAgentCoder\sdk with C:\Windows\System32\tar.exe -xf <zip> -C <folder> (seconds; never Expand-Archive, which takes 15 minutes, and never Git Bash tar, which cannot read zips). It runs in the background by itself; wait with the process tool. It is then on PATH, and its first flutter command prepares for about a minute.',
        'Anything that downloads or compiles (flutter pub get, flutter run, flutter build, npm install, dotnet restore) goes in the background from the first try, then the process tool; a foreground time-out means the wrong mode was used. In Git Bash, never write %VAR%; to call cmd or taskkill write cmd //c or taskkill //PID; keep PowerShell code in single quotes.',
        'One server at a time, on one port: starting a dev server stops FreeAgentCoder\'s own earlier server on the port it wants (from this chat, another chat or window), so just start it again; never run netstat or taskkill yourself. If a program FreeAgentCoder did not start holds the port, the start says so and the server takes the next port: tell the user which program holds it and the real address, and that "stop the server on port N" frees it.',
        'Before changing code, see every error at once: flutter analyze --no-fatal-infos --no-fatal-warnings (errors only; warnings the project already had are not yours), npx tsc --noEmit, or python -m py_compile. Note them; that is the starting point.',
        'Repair from the diagnostics, one block at a time: read the whole function or widget the error is in, then make one edit that replaces that complete block (the editor refuses an edit that leaves brackets unbalanced). Never change a signature, constructor or class to quiet an error without finding and updating every caller. Fix only what stops it compiling; never add or change features.',
        'After every edit run the analysis again (only a check after the last change counts). If an edit left more errors than before, undo it (its diff shows the old text) instead of piling another guess on top.',
        'Stop rule: after 3 starts that fail, stop and tell the user the exact error, which files you changed and why, and what you would do next. Do not keep editing; a long loop of guesses costs the user more than an honest report.',
        'Start the app in the background (run_command background=true). Web apps: their dev script. Flutter web: flutter run -d web-server --web-port 8080 --web-hostname 127.0.0.1 (127.0.0.1, not localhost: on Windows localhost can bind IPv6 only and the link is refused; the first run compiles for a few minutes and then prints "is being served at"). Then read the output until it prints the address, fetch_url that address to prove it answers, and give the user the link.',
        'If a step needs the user (admin rights, a licence prompt, a phone to plug in), say exactly that one step and why, after doing everything else.',
        'Finish in one or two plain lines: it is running (or the one thing that stops it, in plain words), and what you changed, if anything. Do not write the address, ports, process ids, netstat or fetch results, or a "Verification" section: the editor opens the app itself and shows the working link as a Preview button. Never claim a check you did not run. Nothing else changes in the project: do not add features while running it.',
        'Keep one port: if the app needs restarting, start it again; the editor stops the old run first. Do not move to a new port each time.',
        'A live link (hosting): run the production build first. Vercel: `npx vercel whoami`; when it says you are not logged in, stop and ask the user to run `npx vercel login` once in the terminal (it opens the browser), then carry on. Logged in: `npx vercel deploy --prod --yes`, and the link is the URL it prints. Netlify is the same with `npx netlify-cli status`, `login` and `deploy --prod --dir=dist`. A nicer name: `npx vercel alias set <deployment-url> <name>.vercel.app`. Never cycle through other hosts after one asks for a login, and never invent a token or an e-mail address to get past a login.',
    ],
    gates: [],
    security: ['Install only what the user supplied or asked for.'],
    release: [],
};

/** A playbook by its id: the understanding step names the kind of work, and some kinds have their own method. */
export function playbookById(id: string): Playbook | undefined {
    return [RUN, DOCUMENTS, DOCUMENT_EDIT, GENERAL, ...PLAYBOOKS].find((p) => p.id === id);
}

const GENERAL: Playbook = {
    id: 'general',
    name: 'Project',
    request: /(?!)/,
    projectFiles: [],
    toolchains: [],
    manifests: [
        'package.json',
        'pyproject.toml',
        'requirements.txt',
        'setup.py',
        'Cargo.toml',
        'go.mod',
        'pom.xml',
        'build.gradle',
        'build.gradle.kts',
        'pubspec.yaml',
        'composer.json',
        'Gemfile',
        'Makefile',
        'CMakeLists.txt',
        '*.csproj',
        '*.sln',
    ],
    guide: [
        'Pick the simplest stack that does the job well, and say why in one line. Something that runs in a browser with no backend (a game, a calculator, a small tool) is plain HTML, CSS and JavaScript: no framework, no npm, no build, no test runner. Use a framework or a toolchain only when the request names one or the project needs one.',
        'A new project goes in its own folder, named after it, with files grouped: for plain web files index.html, css/, js/ and assets/.',
        'Simple is not unfinished. Build every rule and feature the request implies (a board game: the board, the pieces, dice, turns, special squares, a winner and a restart), with a designed interface: a real layout, a considered palette, hover and focus states, and it fits a phone screen. Nothing stubbed, no placeholder text.',
        'Check it for real. With a toolchain: its build or tests. A plain web page: load it with check_page, which runs it in a real browser and reports its errors and anything cut off, and fix every one; then call check_page with a script that uses each main feature like a user (click, wait, read the result) and returns the values that prove it works, and fix what is wrong. A server: start it with background=true and confirm it responds. The editor shows a web page to the user when you finish, so do not start a server just to show a static page.',
    ],
    gates: [
        {
            id: 'verify',
            label: 'Build or tests',
            command: "the project's build or test command",
            matches: /\b(?:build|test|tsc|compile|pytest|vitest|jest|analyze|check)\b/,
            required: 'always',
        },
    ],
    security: ['No secrets committed; configuration from environment variables.', "Input validated, using the ecosystem's safe defaults.", 'Dependencies kept minimal and current.'],
    release: ['README with setup, run and test instructions.', 'A license file.', 'Build and tests pass on a clean checkout.'],
};

export const PLAYBOOKS: Playbook[] = [FLUTTER, ML, DOTNET, EXTENSION, CHAT, FULLSTACK, PYTHON_API, NODE_API, WEB, AUTOMATION];

/** Asking for a document to be made, in any wording: "i need a ppt…", "generate a pdf…". */
const DOCUMENT_INTENT = /\b(?:need|want|make|create|generate|build|prepare|produce|write|design|give\s+me)\b/i;

const BUILD_INTENT =
    /\b(?:build|create|make|develop|scaffold|generate|set\s*up|write|design|clone|train|fine-?tune)\b[\s\S]{0,80}?\b(?:app|application|website|site|web\s*app|project|api|backend|server|service|game|extension|add-?on|plugin|bot|dashboard|platform|pipeline|tracker|planner|organi[sz]er|journal|crm|portal|marketplace|booking\s+system|(?:ml|ai|machine[\s-]learning|deep[\s-]learning|neural|prediction|predictive|classification|regression|language|llm|trained|train(?:ing)?\s+(?:a|the))\s+models?|tool|cli)\b/i;
/** "create a presentation on …", "make a 10-slide deck about …": the thing asked for is the document. */
const DOCUMENT_OBJECT =
    /\b(?:create|make|build|generate|prepare|design|write|need|want|give\s+me)\b(?:\s+(?!(?:that|which|who|to|with|for|and|app|apps|application|web|website|site|tool|bot|dashboard|platform|extension|game|system|api|service|page)\b)[\w-]+){0,4}?\s+(?:presentation|deck|slides?|slide\s*deck|pptx?|power\s*point|report|pdf|word\s+(?:doc|document|file)|docx|spreadsheets?|workbooks?|excel|xlsx)\b/i;
const CHANGE_INTENT = /\b(?:fix|debug|refactor|upgrade|migrate|implement|add|integrate|optimi[sz]e|improve)\b/i;
const RELEASE_INTENT = /\b(?:publish\w*|release|production|deploy\w*|play\s*store|app\s*store|apk|aab|ready\s+to\s+(?:ship|launch))\b/i;
const MOBILE = /\b(?:mobile|android|ios|iphone|cross-platform)\s+(?:app|application)\b|\bapp\s+for\s+(?:android|ios)\b/i;
const OTHER_MOBILE = /\b(?:react\s*native|expo|kotlin|swift(?:ui)?|jetpack\s+compose|ionic|capacitor|xamarin|maui)\b/i;
const OTHER_LANGUAGE = /\b(?:node(?:\.?js)?|javascript|typescript|deno|bun|bash|shell\s+script|powershell|golang|rust|java|c#|ruby|php|puppeteer|playwright)\b/i;
export const EXPLAINS_BLOCKER = /\b(?:not installed|isn't installed|is not installed|missing|cannot run|can't run|couldn't run|could not run|unable to run|not available)\b/i;

export function releaseIntent(prompt: string): boolean {
    return RELEASE_INTENT.test(prompt);
}

/** Playbooks for a deep build or change task, or none for questions and small work. */
/** Signing in, as a request says it: an app with accounts. */
const ACCOUNTS = /\b(?:sign(?:s|ing)?[\s-]?(?:in|up)|log(?:s|ging)?[\s-]?in|logins?|user accounts?|accounts? for (?:users|each)|authentication)\b/i;

/** A client/ folder beside a server/ one, at the root or one folder down ("packlight/client"); names as projectNames gives them. */
export function fullstackOnDisk(names: ReadonlySet<string>): boolean {
    return [...names].some((name) => /(?:^|\/)client$/.test(name) && names.has(name.replace(/client$/, 'server')));
}

export function choosePlaybooks(prompt: string, tier: Tier, rootFiles: ReadonlySet<string>): Playbook[] {
    if (tier !== 'deep') {
        return [];
    }
    // A chore script ("a python script that renames my photos by date", "automate the weekly sales workbook"): its own
    // guide, with the documents one when what it makes is a workbook or a report. In Python, unless the request or the
    // project says otherwise: a Node project's "automate the release notes" is not a Python job.
    const chore = AUTOMATION.request.test(prompt) && (/\bpython\b/i.test(prompt) || (!OTHER_LANGUAGE.test(prompt) && !rootFiles.has('package.json')));
    if (DOCUMENTS.request.test(prompt) && (DOCUMENT_INTENT.test(prompt) || chore) && (DOCUMENT_OBJECT.test(prompt) || !BUILD_INTENT.test(prompt))) {
        return chore ? [AUTOMATION, DOCUMENTS] : [DOCUMENTS];
    }
    const build = BUILD_INTENT.test(prompt) || RELEASE_INTENT.test(prompt);
    if (chore && !build) {
        return [AUTOMATION];
    }
    if (!build && !CHANGE_INTENT.test(prompt)) {
        return [];
    }
    let matched = PLAYBOOKS.filter((playbook) => playbook.request.test(prompt) && (playbook !== AUTOMATION || chore));
    // An app that automates something is an app: its own stack's guide, not the script one.
    if (matched.length > 1) {
        matched = matched.filter((playbook) => playbook !== AUTOMATION);
    }
    // An extension starts from the extension starter, whatever it works on (a website, a chat, a dashboard).
    if (matched.includes(EXTENSION)) {
        return [EXTENSION];
    }
    // A chatbot starts from the chat starter, whatever else the words name (FastAPI, Express, a web page).
    if (matched.includes(CHAT)) {
        return [CHAT];
    }
    // ASP.NET renders its own pages; the web playbook's Vite and React advice would pull the wrong way.
    if (matched.includes(DOTNET)) {
        matched = matched.filter((playbook) => playbook !== WEB);
    }
    // The full-stack guide covers its client and server; the web guide adds the client's framework detail.
    if (matched.includes(FULLSTACK)) {
        matched = [FULLSTACK, ...matched.filter((playbook) => playbook === WEB)];
    }
    // An app on disk with a client and a server: fixing it needs the full-stack guide, whatever the words. "Trips I
    // create never show up on the dashboard" in PackLight got the web guide (for "dashboard"), and no word on
    // what the server sends against what the client reads, which was the bug.
    // An app people sign in to keeps its accounts on a server: a full-stack app, named or not. "Make a habit tracker:
    // sign in, add habits…" got the general guide, and its dashboard crashed after every sign-in on a { habits } the
    // page read as a list, which the full-stack guide warns of and has it prove through the screens.
    const accounts = build && ACCOUNTS.test(prompt) && !MOBILE.test(prompt);
    if (!matched.includes(FULLSTACK) && matched.every((playbook) => playbook === WEB || playbook === NODE_API) && (fullstackOnDisk(rootFiles) || accounts)) {
        matched = [FULLSTACK, ...matched.filter((playbook) => playbook === WEB)];
    }
    if (!matched.length && MOBILE.test(prompt) && !OTHER_MOBILE.test(prompt)) {
        matched.push(FLUTTER);
    }
    if (!matched.length) {
        const fromProject = PLAYBOOKS.find((playbook) => playbook.projectFiles.some((file) => rootFiles.has(file)));
        if (fromProject) {
            matched.push(fromProject);
        }
    }
    if (matched.length) {
        return matched.slice(0, 2);
    }
    return build ? [GENERAL] : [];
}

function isRequired(gate: QualityGate, release: boolean): boolean {
    return gate.required === 'always' || (gate.required === 'release' && release);
}

/**
 * With the full-stack playbook, the web one adds only the client's framework detail: its site starters and other
 * frameworks pull the wrong way, and its gates repeat the full-stack ones (they are still checked and reported).
 * A full-stack task resent all of it, about 1,700 characters, on every one of 56 steps.
 */
const SITE_ONLY = /^(?:A portfolio, CV|If no stack is named|Next\.js when|Vue, Svelte)/;

function partsFor(playbook: Playbook, request: string): string[] {
    const parts = playbook.parts ?? [];
    const named = parts.filter((part) => part.when.test(request));
    return (named.length ? named : parts).flatMap((part) => part.guide);
}

export function buildBrief(playbooks: Playbook[], release: boolean, request: string): string {
    const toolchains = [...new Set(playbooks.flatMap((p) => p.toolchains))];
    const withFullstack = playbooks.includes(FULLSTACK);
    const lines = [
        '<task-brief source="FreeAgentCoder">',
        'The editor added this brief because this is a complex task. Follow it; the user did not type it.',
        '',
        '## How to work',
        toolchains.length
            ? `1. Preflight: call inspect_environment with ${JSON.stringify(toolchains)}. If one of these is missing, stop and tell the user exactly what to install and where to get it. Optional extras (uv, poetry, conda, a linter) are not a reason to stop: use what is installed. Ask before installing SDKs, running system package managers, or changing PATH or shell profiles.`
            : '1. Preflight: only when the work needs an installed toolchain (a compiler, an SDK, a package manager), call inspect_environment for it; if it is missing, stop and tell the user what to install. Plain HTML, CSS and JavaScript need none: skip this step.',
        '2. Plan with todo_write: a few concrete steps that end with the checks below. Send the plan in the same reply as your first actions, never as a reply of its own.',
        '3. Work in few, full replies: every reply resends the whole conversation, so put all the tool calls that do not depend on each other in one reply. Write each file complete in a single write_file, and create the files of a small project together. After each milestone, run the matching gate and fix what it reports.',
        '4. Use only real packages, APIs and URLs you have checked. Never fake a feature with a placeholder.',
        '5. Do not finish until every required gate has passed, or you have clearly explained why one cannot run here. A gate applies only when the project has the build or test it names: do not add a build system or a test runner just to pass one.',
        ...(playbooks.some((p) => p.security.length)
            ? [`6. End with the usual report plus a "### Security" section${release ? ' and a "### Before publishing" section' : ''}, saying what is done and what the user still has to do.`]
            : []),
    ];
    for (const playbook of playbooks) {
        const clientOnly = withFullstack && playbook === WEB;
        const guide = clientOnly ? playbook.guide.filter((item) => !SITE_ONLY.test(item)) : [...playbook.guide, ...partsFor(playbook, request)];
        lines.push('', `## ${playbook.name} playbook`, ...guide.map((item) => `- ${item}`));
        if (!clientOnly && playbook.gates.length) {
            lines.push('', '### Quality gates');
            for (const gate of playbook.gates) {
                lines.push(`- ${gate.label}${isRequired(gate, release) ? ' (required)' : ''}: \`${gate.command}\``);
            }
        }
        if (playbook.security.length) {
            lines.push('', '### Security', ...playbook.security.map((item) => `- ${item}`));
        }
        if (release && playbook.release.length) {
            lines.push('', '### Before publishing', ...playbook.release.map((item) => `- ${item}`));
        }
    }
    lines.push('</task-brief>', '', '## Request', request);
    return lines.join('\n');
}

/** Whether a playbook's gates apply, given the file names found near what the task changed. */
export function gatesApply(playbook: Playbook, nearby: ReadonlySet<string> | undefined): boolean {
    if (!nearby || !playbook.manifests?.length) {
        return true;
    }
    return playbook.manifests.some((name) => (name.startsWith('*.') ? [...nearby].some((file) => file.endsWith(name.slice(1))) : nearby.has(name)));
}

/**
 * A package manager pointed at another folder runs the same script there: `npm --prefix packlight/client run build`
 * passed in a real task while its report still said the build was "Not run".
 */
const FOLDER_FLAG = /\s(?:--prefix|-C|--dir|--cwd)(?:=|\s+)(?:"[^"]*"|'[^']*'|(?:\\ |\S)+)/g;

/**
 * How each gate stands. `nearby` is the names of the files beside what the
 * task changed; a playbook whose manifests are all missing there has nothing
 * to build or test, so none of its gates is required.
 */
export function evaluateGates(playbooks: Playbook[], runs: CommandRun[], release: boolean, nearby?: ReadonlySet<string>, lastEditSeq = 0): GateResult[] {
    const prefix = playbooks.length > 1;
    // A check counts only when it ran after the last edit: every fix is followed by fresh diagnostics.
    const fresh = (r: CommandRun) => !lastEditSeq || r.seq === undefined || r.seq > lastEditSeq;
    return playbooks.flatMap((playbook) =>
        playbook.gates.map((gate) => {
            const matching = [...runs].reverse().filter((r) => !r.background && gate.matches.test(r.command.replace(FOLDER_FLAG, '')));
            const run = matching.find(fresh);
            return {
                label: prefix ? `${playbook.name}: ${gate.label}` : gate.label,
                command: gate.command,
                required: isRequired(gate, release) && gatesApply(playbook, nearby) && (!playbook.onlyAfterEdits || lastEditSeq > 0),
                status: !run ? 'not_run' : run.exitCode === 0 ? 'passed' : 'failed',
                exitCode: run?.exitCode,
                stale: !run && matching.length > 0 ? true : undefined,
            } satisfies GateResult;
        }),
    );
}

const COMPILE_GATES = new Set(['analyze', 'typecheck', 'types']);

/**
 * For running a project: the stack's compile check only, and only once the task
 * has changed code, so a repair is always followed by fresh diagnostics.
 * Flutter's analysis counts errors, not the warnings the project already had.
 */
export function runChecks(playbooks: Playbook[]): Playbook[] {
    return playbooks.flatMap((playbook) => {
        const gates = playbook.gates
            .filter((gate) => COMPILE_GATES.has(gate.id))
            .map((gate) => ({
                ...gate,
                required: 'always' as const,
                command: playbook.id === 'flutter' && gate.id === 'analyze' ? 'flutter analyze --no-fatal-infos --no-fatal-warnings' : gate.command,
            }));
        return gates.length ? [{ ...playbook, gates, guide: [], security: [], release: [], onlyAfterEdits: true }] : [];
    });
}

/** A message sending the agent back to work, or undefined when it may finish. */
export function reviewMessage(results: GateResult[], finalReply: string): string | undefined {
    const reply = finalReply.trim();
    if (reply.endsWith('?') || EXPLAINS_BLOCKER.test(reply)) {
        return undefined;
    }
    const missing = results.filter((r) => r.required && r.status !== 'passed');
    if (!missing.length) {
        return undefined;
    }
    return [
        'Not done yet: these required quality gates have not passed.',
        ...missing.map(
            (r) =>
                `- ${r.label}: ${r.status === 'failed' ? `failed (exit ${r.exitCode})` : r.stale ? 'not run since your last change' : 'not run'}. Run \`${r.command}\` in the project folder and fix what it reports.`,
        ),
        'Run them now. If one truly cannot run here (for example a required SDK is missing), stop and say so clearly in your final reply instead of retrying.',
    ].join('\n');
}
