/**
 * What to do on the platforms people ship to, said when a request or the
 * project uses one: how to check the login, the exact commands, where the
 * settings go, and the mistake each is known for. A model left alone cycled
 * through four hosts, invented a token to get past a login, and deployed an
 * Express API to a static host. Only the user can log in or create an
 * account; everything after that the agent does itself.
 */

interface Platform {
    id: string;
    name: string;
    /** In the request. */
    request: RegExp;
    /** In the project folder: a file or folder name at the root. */
    files?: string[];
    notes: string[];
}

/** A request to put the project online. */
const DEPLOYING = /\b(?:deploy\w*|host\w*|publish\w*|go\s+live|live\s+(?:link|url|site)|put\s+(?:it\s+)?online|(?:make|put|take|get)\s+(?:it|this|the\s+\w+)\s+(?:live|online)|production)\b/i;

const LOGIN_RULE = 'Only the user can log in: when the check says you are not logged in, stop and ask them to run the login command once in the terminal (it opens the browser), then carry on. Never ask for a password or a token in the chat, and never invent one.';

export const PLATFORMS: Platform[] = [
    {
        id: 'github',
        name: 'GitHub',
        request: /\bgit\s*hub\b|\bgh\s+(?:repo|pr)\b|\bpush\s+(?:it|this|the\s+code|to\s+(?:a\s+)?(?:repo|remote))\b|\bpull\s+request\b|\bgithub\s+actions\b|\brepo(?:sitory)?\b/i,
        files: ['.github'],
        notes: [
            'Check the login with `gh auth status`; not logged in: the user runs `gh auth login` once.',
            'Before the first commit: a .gitignore with node_modules, dist and every .env file (`git check-ignore .env` must print it). Never commit a secret.',
            'A new repository from this folder: `git init` if needed, commit, then `gh repo create <name> --private --source . --remote origin --push`. An existing remote: `git remote -v`, then `git push -u origin <branch>`.',
            'A pull request: `gh pr create --fill`. CI: `.github/workflows/ci.yml` that runs `npm ci`, the build and the tests on push.',
        ],
    },
    {
        id: 'vercel',
        name: 'Vercel',
        request: /\bvercel\b/i,
        files: ['vercel.json', '.vercel'],
        notes: [
            'Check `npx vercel whoami`; not logged in: the user runs `npx vercel login`.',
            'Build first, then from the app folder: `npx vercel deploy --prod --yes`; the link is the URL it prints. For a full-stack project deploy client/ here and the API on Render or Railway: an Express server with a database does not run on Vercel as it is.',
            'A Vite or React Router app needs vercel.json `{ "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }`, or every page but the first is a 404 on reload.',
            'Settings: `npx vercel env add NAME production` (the value on stdin: `echo "value" | npx vercel env add NAME production`), then deploy again. Only VITE_ variables reach a Vite client, and they are public.',
        ],
    },
    {
        id: 'netlify',
        name: 'Netlify',
        request: /\bnetlify\b/i,
        files: ['netlify.toml', '.netlify'],
        notes: [
            'Check `npx netlify-cli status`; not logged in: the user runs `npx netlify-cli login`.',
            'First deploy: `npx netlify-cli deploy --prod --dir=dist --create-site <name>`; after that `npx netlify-cli deploy --prod --dir=dist`.',
            'A single-page app needs `public/_redirects` with `/* /index.html 200`. Settings: `npx netlify-cli env:set NAME value`.',
        ],
    },
    {
        id: 'cloudflare',
        name: 'Cloudflare',
        request: /\bcloud\s*fl(?:a|ea)re\b|\bwrangler\b|\bworkers?\b(?=.*\bcloudflare\b)|\bpages\.dev\b|\bd1\b(?=.*\bdatabase\b)/i,
        files: ['wrangler.toml', 'wrangler.jsonc', 'wrangler.json'],
        notes: [
            'Check `npx wrangler whoami`; not logged in: the user runs `npx wrangler login`.',
            'A built site (Pages): `npx wrangler pages deploy dist --project-name <name>`; a single-page app works as is (with no 404.html, Pages serves index.html).',
            'An API (Workers): wrangler.toml with name, main and compatibility_date, then `npx wrangler deploy`. Express does not run on Workers as it is: write the API with Hono. Secrets: `npx wrangler secret put NAME`; a database: `npx wrangler d1 create <name>` (SQLite), storage: `npx wrangler kv namespace create <name>`.',
        ],
    },
    {
        id: 'supabase',
        name: 'Supabase',
        request: /\bsupa\s*base\b/i,
        files: ['supabase'],
        notes: [
            'The user makes the project at supabase.com (the free plan pauses after a week without use) and gives you the Project URL and the anon (publishable) key from Project Settings, API. Put them in .env as VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY; the service_role key never goes in the client.',
            'Client: `npm install @supabase/supabase-js`, then `createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)` in src/lib/supabase.ts.',
            'Sign-in: `supabase.auth.signUp({ email, password })`, `signInWithPassword`, `signOut`, and `onAuthStateChange` to keep the user in a React context. Google: `signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } })` after the user turns Google on under Authentication, Providers (with a Google OAuth client whose redirect URI is https://<project-ref>.supabase.co/auth/v1/callback) and adds the site address under Authentication, URL Configuration.',
            'Every table: Row Level Security on, with policies such as `using (auth.uid() = user_id)`. Without them anyone with the anon key reads every row.',
            'Schema as migrations: `npx supabase login` (the user), `npx supabase link --project-ref <ref>`, `npx supabase migration new <name>`, `npx supabase db push`; types: `npx supabase gen types typescript --linked > src/types/supabase.ts`.',
        ],
    },
    {
        id: 'firebase',
        name: 'Firebase',
        request: /\bfire\s*base\b|\bfirestore\b/i,
        files: ['firebase.json', '.firebaserc'],
        notes: [
            'Check `npx firebase-tools login:list`; not logged in: the user runs `npx firebase-tools login`. The user makes the project in the Firebase console and gives you its web config (it is public; it may sit in the client).',
            '`firebase init` asks questions: write firebase.json yourself instead, `{ "hosting": { "public": "dist", "ignore": ["firebase.json", "**/.*", "**/node_modules/**"], "rewrites": [{ "source": "**", "destination": "/index.html" }] } }`, and .firebaserc with the project id, then `npx firebase-tools deploy --only hosting --project <id>`.',
            'Sign-in: getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword, and GoogleAuthProvider with signInWithPopup after the user turns the providers on under Authentication, Sign-in method. Firestore needs security rules that check request.auth.uid before it holds real data.',
        ],
    },
    {
        id: 'render',
        name: 'Render',
        // "render the chart on the server" is React, not the host.
        request: /\brender\.com\b|\b(?:on|to|with|using|via)\s+render\b(?=.*\b(?:deploy|host)\w*\b)|\b(?:deploy|host)\w*\b.*\b(?:on|to|with)\s+render\b/i,
        files: ['render.yaml'],
        notes: [
            'Render deploys from a GitHub repository: push it first. A full-stack starter project is one Web Service: build `npm install --prefix server --include=dev && npm install --prefix client --include=dev && npm run build`, start `npm start`, and environment NODE_ENV=production, MONGODB_URI, SESSION_SECRET (32+ random characters) and CLIENT_ORIGIN (its own address). --include=dev keeps TypeScript and Vite, which NODE_ENV=production would skip.',
            'Write render.yaml (a Blueprint) so the user only connects the repository in the dashboard. Free web services sleep after 15 minutes idle; the first request after that takes up to a minute.',
        ],
    },
    {
        id: 'railway',
        name: 'Railway',
        request: /\brailway\b/i,
        files: ['railway.json', 'railway.toml'],
        notes: [
            'Check `npx @railway/cli whoami`; not logged in: the user runs `npx @railway/cli login`. Then `npx @railway/cli init`, `npx @railway/cli up`, settings with `npx @railway/cli variables --set "NAME=value"`, and a public address with `npx @railway/cli domain`.',
        ],
    },
    {
        id: 'atlas',
        name: 'MongoDB Atlas',
        request: /\batlas\b|\bmongodb\b.*\b(?:cloud|deploy|production|online|hosted|live)\b|\bmongodb\+srv\b/i,
        notes: [
            'The user makes a free M0 cluster at cloud.mongodb.com, a database user, and allows the server\'s address under Network Access (0.0.0.0/0 for Render or Railway), then gives you the connection string. It goes in MONGODB_URI as mongodb+srv://<user>:<password>@<cluster>/<db>?retryWrites=true&w=majority, in .env only, never in code.',
        ],
    },
    {
        id: 'google-auth',
        name: 'Google sign-in',
        request: /\bgoogle\b.*\b(?:sign[\s-]?in|log[\s-]?in|auth\w*|oauth|account)\b|\b(?:sign[\s-]?in|log[\s-]?in|auth\w*|oauth)\b.*\bgoogle\b|\bsocial\s+(?:login|sign[\s-]?in)\b|\boauth\b/i,
        notes: [
            'In a full-stack starter project it is already written: it turns on when server/.env has GOOGLE_CLIENT_ID. Elsewhere use Google Identity Services: the button from https://accounts.google.com/gsi/client, and on the server check the ID token (google-auth-library verifyIdToken, or https://oauth2.googleapis.com/tokeninfo?id_token=...) for aud equal to the client id and email_verified, then find or create the user.',
            'Only the user can make the client, so tell them the steps: Google Cloud Console, APIs & Services, OAuth consent screen (External; add themselves as a test user while it is in testing), then Credentials, Create credentials, OAuth client ID, Web application, with http://localhost:5173 and the live address under Authorized JavaScript origins (and the callback address under Authorized redirect URIs for Supabase, Firebase or Auth.js). The client ID is not a secret; a client secret is, and goes only in the server\'s .env.',
            'Next.js: Auth.js (`npm install next-auth@beta`) with the Google provider, AUTH_SECRET, AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET, and the redirect URI http://localhost:3000/api/auth/callback/google.',
        ],
    },
    {
        id: 'stripe',
        name: 'Stripe',
        request: /\bstripe\b|\bpayments?\b.*\b(?:checkout|card|subscription)\b/i,
        notes: [
            'Test mode first: the user copies the test keys from the Stripe dashboard (Developers, API keys). The secret key (sk_test_) goes only in the server .env as STRIPE_SECRET_KEY; the client gets nothing but the publishable key.',
            'Payments with Checkout: the server creates the session (`stripe.checkout.sessions.create` with line_items, mode and success and cancel URLs) and the client goes to session.url. Order state comes from the webhook, checked with STRIPE_WEBHOOK_SECRET; locally `stripe listen --forward-to localhost:4000/api/stripe/webhook` (Stripe CLI) prints that secret. Test card 4242 4242 4242 4242.',
        ],
    },
];

/** The platforms a request or the project uses, at most three. */
export function platformsFor(prompt: string, rootFiles: ReadonlySet<string> = new Set()): Platform[] {
    const named = PLATFORMS.filter((p) => p.request.test(prompt));
    // A project already set up for a host gets that host's notes when it is deployed or changed for it.
    const deploying = DEPLOYING.test(prompt);
    const present = deploying ? PLATFORMS.filter((p) => !named.includes(p) && p.files?.some((file) => rootFiles.has(file))) : [];
    // "Put it online" with no host named, in a project set up for none: the host that suits it, so the agent does not
    // try four in turn. A site, plain or built, goes to Vercel: one command after one sign-in. An app with its own
    // server and database goes to Render from GitHub, its database to Atlas.
    if (deploying && !named.length && !present.length) {
        const names = [...rootFiles];
        const server = names.some((n) => /(?:^|\/)server$/.test(n)) && names.some((n) => /(?:^|\/)client$/.test(n));
        return (server ? ['render', 'github', 'atlas'] : ['vercel']).map((id) => PLATFORMS.find((p) => p.id === id)).filter((p): p is Platform => !!p);
    }
    return [...named, ...present].slice(0, 3);
}

/** Once it is live: the address checked and handed over, not just printed by a command. */
const LIVE_RULE = 'Once it is live: fetch_url the address to confirm it answers (a new deployment can take a minute), check_page it, then give the user the link as the first line of your reply, in plain words ("It is online: …").';

/** The notes for the agent, or undefined when no platform is involved. */
export function platformBlock(prompt: string, rootFiles?: ReadonlySet<string>): { block: string; names: string[] } | undefined {
    const platforms = platformsFor(prompt, rootFiles);
    if (!platforms.length) {
        return undefined;
    }
    const deploying = DEPLOYING.test(prompt);
    const lines = ['<platform-notes source="FreeAgentCoder">', 'How to work with the platforms this task uses. Follow them; the user did not type them.', LOGIN_RULE, ...(deploying ? [LIVE_RULE] : [])];
    for (const platform of platforms) {
        lines.push('', `${platform.name}:`, ...platform.notes.map((note) => `- ${note}`));
    }
    lines.push('</platform-notes>');
    return { block: lines.join('\n'), names: platforms.map((p) => p.name) };
}
