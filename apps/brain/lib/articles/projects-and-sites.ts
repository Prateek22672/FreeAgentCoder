/**
 * Guides for people with a project in their hands: from GitHub, Replit or Bolt, or not built yet. Chosen from Google's
 * own suggestions of 25 December 2026, like errors-and-keys.ts, and written by the same rules.
 */
import { MARKETPLACE, OURS, art, h2, ol, p, table, ul } from './blocks';
import type { Article } from './existing';

const READ_ON = '2026-12-25';

const VSC_CLONE = 'https://code.visualstudio.com/docs/sourcecontrol/repos-remotes';
const VSC_TRUST = 'https://code.visualstudio.com/docs/editing/workspaces/workspace-trust';
const REPLIT_FILES = 'https://docs.replit.com/help/projects-and-files';
const BOLT_FILES = 'https://support.bolt.new/managing-projects/projects-files';
const GEMINI_KEYS = 'https://ai.google.dev/gemini-api/docs/api-key';
const GEMINI_AQ_ANSWER = 'https://discuss.ai.google.dev/t/gemini-api-key-start-from-aq/171575';
const GEMINI_AQ_401 = 'https://discuss.ai.google.dev/t/aq-authorization-key-returns-401-access-token-type-unsupported-with-gemini-api/178763';
const GEMINI_AQ_OPEN = 'https://discuss.ai.google.dev/t/gemini-api-returns-401-access-token-type-unsupported-for-newly-created-aq-authorization-keys-two-projects/217142';
const GEMINI_AQ_TWICE = 'https://github.com/NousResearch/hermes-agent/issues/7893';
const NODE = 'https://nodejs.org/en/download';
const GIT = 'https://git-scm.com/downloads';

export const GEMINI_AQ: Article = {
    slug: 'gemini-api-key-starts-with-aq',
    title: 'Gemini API Key Starts With AQ, Not AIza? Here Is Why',
    description:
        'Your new Gemini API key starts with AQ. instead of AIza? Nothing is wrong. Why Google changed it, why some apps answer 401 or 400, and how to fix each one.',
    h1: 'My Gemini API key starts with "AQ." instead of "AIza". Is it broken?',
    dek: 'No. It is the new kind of key, and everyone gets it now. If an app refuses it, the app is old, not your key.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**Your key is fine.** Since 28 May 2026, Google AI Studio makes only the new kind, called an **auth key**, and it starts with \`AQ.\`. That is on [Google’s page about keys](${GEMINI_KEYS}), and a Google employee [says the same on its forum](${GEMINI_AQ_ANSWER}). Your account is not blocked, and making another key gives you another \`AQ.\` one.`,
        ),
        art({
            kind: 'sides',
            sides: [
                { title: 'New: AQ.', tone: 'good', items: ['Every key made since 28 May 2026', 'Works only for Gemini', 'Google switches it off fast if it leaks'] },
                { title: 'Old: AIza…', tone: 'plain', items: ['Cannot be made in AI Studio any more', 'Refused by Gemini if it has no restriction', 'Works on if it is limited to the Gemini API'] },
            ],
        }),
        h2('Why does an app say the key is invalid?'),
        p('The new kind of key is not the reason. One of these is:'),
        table(
            ['What you see', 'Why', 'Fix'],
            [
                ['"A Gemini key starts with AIza"', 'The app checks the first letters, and its list is old', 'Update the app. If it goes on, tell its makers'],
                ['400 "Multiple authentication credentials received"', 'The app sends the key twice, in two places', 'Send it once. See below'],
                ['401 or "Invalid Auth key"', 'The key is cut off, or was deleted', 'Copy it again, with the `AQ.` at the front'],
                ['401 `ACCESS_TOKEN_TYPE_UNSUPPORTED`', 'Google does not accept this key', 'Four steps, further down'],
            ],
        ),
        h2('Test the key yourself'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['$ curl "https://generativelanguage.googleapis.com/v1beta/models" -H "x-goog-api-key: AQ.…"'] }, title: 'Ask Google directly', text: 'Put your own key in, on your own computer.' },
                { screen: { type: 'terminal', lines: ['{ "models": [', '  { "name": "models/gemini-…"'] }, title: 'A list of models?', text: 'The key works. The problem is in the app.' },
                { screen: { type: 'terminal', lines: ['"code": 401,', '"status": "UNAUTHENTICATED"'] }, title: 'An error 401?', text: 'Copy the key again, all of it, or make a new one.' },
            ],
        }),
        h2('401 "ACCESS_TOKEN_TYPE_UNSUPPORTED": what to do'),
        p(
            `The words sound as if the \`AQ.\` kind were not allowed. It is. Google’s staff say [the key is usually invalid, cut off, or not linked to a project](${GEMINI_AQ_401}). Do these in order:`,
        ),
        ol([
            '**Test it alone**, with the command above. If that works, the trouble is in your app.',
            '**Look for a second key on your computer.** If both `GOOGLE_API_KEY` and `GEMINI_API_KEY` are set, Google’s library takes the first. An old one there wins over your new one.',
            '**Make a fresh key in a new project** in AI Studio, and test that one alone.',
            `**Still 401?** Then it is on Google’s side. People reported it [as late as 23 December 2026](${GEMINI_AQ_OPEN}), and Google passed it on to its team. Answer there with your error text, never with your key.`,
        ]),
        p('Until then, a free key from [Groq](/free-groq-api-key) or [OpenRouter](/openrouter-free-models-for-coding) lets you go on working.'),
        h2('Fix it in your own code'),
        ul([
            '**With Google’s library** (`@google/genai` or `google-genai`): nothing to change. Update it if it is old.',
            '**With your own request:** send the key in one place only, the header `x-goog-api-key`.',
            `**Through the OpenAI-style address** (\`/v1beta/openai\`): send it only as \`Authorization: Bearer AQ.…\`, and take out \`?key=\` and \`x-goog-api-key\`. Sending both is [what causes the 400](${GEMINI_AQ_TWICE}).`,
            '**If your code looks for `AIza`:** take that check out. The shape of a key can change again.',
        ]),
        p('We asked that address on 25 December 2026 with a made-up `AQ.` key. It answered "Invalid Auth key", so it does read the new kind.'),
        h2('Do I have to change my old key?'),
        art({
            kind: 'choose',
            ask: 'I still have an AIza key. What now?',
            ways: [
                { when: 'It works', go: 'Leave it, and make a new one when you have a minute' },
                { when: 'It stopped working', go: 'Make a new key. It takes one minute' },
                { when: 'AI Studio shows “Blocked”', go: 'It was unused for long. Make a new key' },
            ],
        }),
        h2('Use the new key in VS Code'),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) works with both kinds. In the version that is out today it does not recognise an \`AQ.\` key by its first letters, so look that **Google Gemini** is chosen in the list before you press Add. [The whole setup in pictures](/free-gemini-api-key-vs-code).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Can I still get a Gemini API key that starts with AIza?', a: 'Not in Google AI Studio. Since 28 May 2026 every new key made there is an auth key that starts with AQ.' },
        { q: 'Is the new Gemini API key still free?', a: 'Yes. Only the kind of key changed. The free limits belong to your project and stay the same.' },
        { q: 'Does an AQ. key mean my account is restricted?', a: 'No. Everyone gets this kind now, also on new accounts and new projects.' },
        { q: 'What does ACCESS_TOKEN_TYPE_UNSUPPORTED mean?', a: 'Google did not accept the key you sent. It does not mean that AQ. keys are unsupported. Test the key alone, check that no older key is set on your computer, then make a fresh one in a new project.' },
        { q: 'Does the dot belong to the key?', a: 'Yes. Copy everything, from the A of AQ to the last letter.' },
    ],
};

export const RUN_GITHUB: Article = {
    slug: 'run-github-project-in-vs-code',
    title: 'How to Run a GitHub Project in VS Code (Any Language)',
    description:
        'Open and run a GitHub project in VS Code in four steps: copy the address, clone it, see what it needs, start it. Then fix the errors that everybody meets first.',
    h1: 'How to run a GitHub project in VS Code',
    dek: 'Somebody else’s project, on your computer, running. Four steps, and the seven errors nearly everyone meets.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**In VS Code press Ctrl + Shift + P, choose "Git: Clone" and paste the address of the project.** Then look which files it has, because they tell you how to start it. A `package.json` means `npm install` and `npm run dev`. A `requirements.txt` means Python.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'button', label: 'Code ▾', beside: ['Fork', 'Star'] }, title: 'Copy the address', text: 'On GitHub press the green Code button, then copy the HTTPS address.' },
                { screen: { type: 'field', label: 'Ctrl + Shift + P', value: '>Git: Clone' }, title: 'Clone it in VS Code', text: 'Paste the address and choose a folder. Then press Open.' },
                { screen: { type: 'files', names: ['the-project', '  README.md', '  package.json', '  .env.example', '  src'], pick: 2 }, title: 'See what it is', text: 'Read the README first. The table below tells you the rest.' },
                { screen: { type: 'terminal', lines: ['> npm install', '> npm run dev', 'Local: http://localhost:5173'] }, title: 'Install and start', text: 'Open the terminal with Ctrl + ` and type the two commands.' },
            ],
        }),
        p(`No Git on your computer? [Install it](${GIT}), or on GitHub press Code → Download ZIP and open the unzipped folder in VS Code. The steps for cloning are in [VS Code’s guide](${VSC_CLONE}).`),
        h2('Which commands do I need?'),
        table(
            ['The project has', 'It is', 'Install', 'Start'],
            [
                ['`package.json`', 'JavaScript', '`npm install`', '`npm run dev` or `npm start`'],
                ['`pnpm-lock.yaml`', 'JavaScript with pnpm', '`pnpm install`', '`pnpm dev`'],
                ['`requirements.txt`', 'Python', '`pip install -r requirements.txt`', '`python app.py` or `main.py`'],
                ['`manage.py`', 'Python with Django', '`pip install -r requirements.txt`', '`python manage.py runserver`'],
                ['`docker-compose.yml`', 'Docker', 'Nothing more', '`docker compose up`'],
                ['`index.html` only', 'A plain web page', 'Nothing', 'Open the file in your browser'],
                ['`go.mod`', 'Go', 'Nothing', '`go run .`'],
            ],
        ),
        p('In a JavaScript project the real names are in `package.json`, under `"scripts"`. Look there if `npm run dev` does not exist.'),
        h2('For Python, do this first'),
        p('Give each project a place of its own for its packages. Otherwise two projects break each other:'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['> python -m venv .venv'] }, title: 'Make the place', text: 'Once for each project.' },
                { screen: { type: 'terminal', lines: ['> .venv\\Scripts\\activate', '(.venv) >'] }, title: 'Switch it on', text: 'On Mac and Linux: source .venv/bin/activate' },
                { screen: { type: 'terminal', lines: ['(.venv) > pip install -r requirements.txt', '(.venv) > python app.py'] }, title: 'Install and start', text: 'You see (.venv) in front while it is on.' },
            ],
        }),
        h2('The errors nearly everyone meets'),
        table(
            ['Error', 'What it means', 'Fix'],
            [
                ['`npm is not recognized`', 'Node.js is not installed', `[Install Node.js](${NODE}), then close and open VS Code`],
                ['`Missing script: "dev"`', 'It has another name', 'Look under `"scripts"` in `package.json`'],
                ['`Cannot find module`', 'The packages are not installed', 'Run `npm install` in the folder with `package.json`'],
                ['`ERESOLVE`', 'Two packages do not fit together', 'Use the Node version from the README, or `npm install --legacy-peer-deps`'],
                ['`EADDRINUSE`', 'The port is taken', 'Close the other program, or start on another port'],
                ['`API key` or `undefined` errors', 'It needs a file with settings', 'Copy `.env.example` to `.env` and fill it in'],
                ['`ModuleNotFoundError`', 'A Python package is missing', 'Switch on `.venv`, then install again'],
            ],
        ),
        h2('Is it safe to run?'),
        p('`npm install` can run code from the project on your computer. For a project you do not know, take two minutes first: [how to check that a GitHub project is safe](/is-github-project-safe).'),
        h2('Or let an agent do it'),
        p(
            `Open the folder and ask [FreeAgentCoder](${MARKETPLACE}): "Set this project up and run it. Tell me what is missing." It reads the files, installs what is needed, starts it, and fixes the errors above. It asks before it runs a risky command. No account needed.`,
        ),
        p('Want to understand it before you run anything? [Paste its address on our home page](/) and see how it is built.'),
        OURS,
    ],
    faq: [
        { q: 'Can I run a GitHub project without downloading it?', a: 'You can read it in the browser: press the full stop key on the GitHub page and an editor opens. To run it online you need a service such as GitHub Codespaces, or for a website project Fyxable, which opens public repositories in the browser.' },
        { q: 'How do I run a Python project from GitHub?', a: 'Clone it, make a .venv, switch it on, run pip install -r requirements.txt, then python and the name of the main file. The README says which file that is.' },
        { q: 'Do I need a GitHub account?', a: 'Not to clone a public project. You need one to change it on GitHub, or to clone a private project.' },
        { q: 'Where do I type the commands?', a: 'In VS Code open Terminal → New Terminal. It starts in the folder you opened, which must be the one with package.json or requirements.txt in it.' },
    ],
};

export const REPLIT_TO_VSCODE: Article = {
    slug: 'download-replit-project-vs-code',
    title: 'Download a Replit Project and Open It in VS Code',
    description:
        'Move a Replit project to VS Code: download it as a zip or through GitHub, bring your secrets and database along, and make it run on your own computer.',
    h1: 'How to download a Replit project and run it in VS Code',
    dek: 'The download takes one press. Making it run takes three small things Replit did for you without saying so.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**In Replit press the three dots at the top of the file list, then "Download as zip".** Unzip it and open the folder in VS Code. Your **secrets are not in the zip**, so copy them before you leave. That is the reason most downloaded projects do not start.`,
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'menu', items: ['New file', 'New folder', 'Download as zip'], pick: 2 }, title: 'Download as zip', text: 'The three dots are at the top of the file list.' },
                { screen: { type: 'files', names: ['Secrets', '  DATABASE_URL', '  OPENAI_API_KEY'], pick: 0 }, title: 'Copy your secrets', text: 'Open the Secrets tool, the one with the lock.' },
                { screen: { type: 'files', names: ['my-app', '  .env', '  .replit', '  package.json'], pick: 1 }, title: 'Put them in .env', text: 'One on each line: NAME=value.' },
                { screen: { type: 'terminal', lines: ['> npm install', '> npm run dev'] }, title: 'Start it', text: 'In VS Code: Terminal → New Terminal.' },
            ],
        }),
        p(`The download is described on [Replit’s help page](${REPLIT_FILES}). If it fails on a big project, open the Shell there, type \`zip -r project.zip .\` and download \`project.zip\` from the file list.`),
        h2('Zip or GitHub?'),
        art({
            kind: 'choose',
            ask: 'What will you do with it?',
            ways: [
                { when: 'Leave Replit for good', go: 'Zip. One press, no account' },
                { when: 'Work in both places', go: 'GitHub: connect it in Replit’s Git tool, then clone it' },
                { when: 'Only keep a copy', go: 'Zip' },
            ],
        }),
        h2('How do I start it on my computer?'),
        p('Open the file `.replit`. The line that begins with `run =` is the command Replit used. Type the same one in the terminal of VS Code.'),
        table(
            ['In .replit', 'On your computer'],
            [
                ['`run = "npm run dev"`', '`npm install`, then `npm run dev`'],
                ['`run = "python main.py"`', '`pip install -r requirements.txt`, then `python main.py`'],
                ['`run = "node index.js"`', '`npm install`, then `node index.js`'],
            ],
        ),
        h2('It worked on Replit but not here'),
        table(
            ['What you see', 'Why', 'Fix'],
            [
                ['Something is `undefined`, or "key missing"', 'The secrets stayed on Replit', 'Put them in `.env`'],
                ['The secrets are in `.env` but nothing reads them', 'Replit gave them to your app by itself', 'Start with `node --env-file=.env index.js`, or add the package `dotenv`'],
                ['Cannot connect to the database', 'The database is on Replit', 'Export it there, and use one of your own'],
                ['`EADDRINUSE` or a strange port', 'The port was chosen for you', 'Set `PORT=3000` in `.env`'],
                ['`No module named …`', 'There is no `requirements.txt`', 'Install what the first lines of your files import'],
            ],
        ),
        h2('Before you delete it on Replit'),
        ol([
            'Start the copy once on your computer and press every button.',
            'Export the database, if there is one.',
            'Write down every secret.',
            'Keep the old one for a week.',
        ]),
        h2('Go on building with AI, free'),
        p(
            `In VS Code you do not have Replit’s agent, but you can have a free one. [FreeAgentCoder](${MARKETPLACE}) reads the project, changes it, and tests what it did. A good first task is: "This came from Replit. Make it run here and tell me which secrets are missing."`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Are my secrets in the zip?', a: 'No. They are kept apart from the files. Copy them from the Secrets tool, and put them in a .env file that is listed in .gitignore.' },
        { q: 'Can I download a Replit project on my phone?', a: 'It is much easier on a computer, and you need one to run it in VS Code.' },
        { q: 'I deleted a project on Replit. Can I get it back?', a: 'For a limited time. Replit’s help page says to open a Shell in any project and run: trash view, then trash restore and the name of the project.' },
        { q: 'Can I move a Replit database too?', a: 'Not with the zip. Export the data on Replit, then import it into a database of your own.' },
    ],
};

export const BOLT_TO_VSCODE: Article = {
    slug: 'open-bolt-project-vs-code',
    title: 'How to Open a Bolt.new Project in VS Code (4 Steps)',
    description:
        'Download your code from Bolt.new, open the project in VS Code and run it locally: four steps in pictures, fixes for a blank page, and how to go on free.',
    h1: 'How to open a Bolt.new project in VS Code and run it',
    dek: 'Your tokens are gone, but the code is yours. Download it, start it with two commands, and carry on building.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**On a computer, press the title of your project at the top left of Bolt, then Download.** Unzip the file, open the folder in VS Code and run \`npm install\`, then \`npm run dev\`. You need [Node.js](${NODE}) on your computer first. Downloading does not work on a phone.`,
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'menu', items: ['Rename', 'Duplicate', 'Download', 'Transfer to'], pick: 2 }, title: 'Download it from Bolt', text: 'The menu opens when you press the project’s title.' },
                { screen: { type: 'files', names: ['project', '  index.html', '  package.json', '  src', '  vite.config.ts'], pick: 2 }, title: 'Unzip and open it', text: 'In VS Code: File → Open Folder. Choose the one with package.json.' },
                { screen: { type: 'terminal', lines: ['> npm install', 'added 312 packages'] }, title: 'Install', text: 'Only the first time. It takes a minute or two.' },
                { screen: { type: 'terminal', lines: ['> npm run dev', 'Local: http://localhost:5173'] }, title: 'Start it', text: 'Hold Ctrl and press the address. Your app opens.' },
            ],
        }),
        p(`These are the steps in [Bolt’s own help](${BOLT_FILES}).`),
        h2('It does not start, or the page is blank'),
        table(
            ['What you see', 'Why', 'Fix'],
            [
                ['`npm is not recognized`', 'Node.js is missing', `[Install it](${NODE}), then open VS Code again`],
                ['`ENOENT … package.json`', 'You opened the wrong folder', 'Zips often hold a folder in a folder. Open the inner one'],
                ['A blank page, and "supabaseUrl is required"', 'The settings of the database are missing', 'Make a `.env` file, as below'],
                ['`Missing script: "dev"`', 'It is not a Vite project', 'Look under `"scripts"` in `package.json`'],
                ['It works, but there is no data', 'The data is in the database, not in the zip', 'Connect to the same database, or make a new one'],
            ],
        ),
        h2('If your app has a login or saved data'),
        p('Bolt projects often keep these in Supabase. Your app finds it with two settings. Make a file called `.env` beside `package.json`:'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['VITE_SUPABASE_URL=https://….supabase.co', 'VITE_SUPABASE_ANON_KEY=…'] }, title: 'Two lines in .env', text: 'The names must be the same as in your code.' },
                { screen: { type: 'browser', url: 'supabase.com/dashboard', text: 'Settings → API' }, title: 'Find the values', text: 'In your Supabase project.' },
                { screen: { type: 'terminal', lines: ['> npm run dev'] }, title: 'Start again', text: 'Settings are read only when the app starts.' },
            ],
        }),
        h2('Go on building without tokens'),
        art({
            kind: 'sides',
            sides: [
                { title: 'In Bolt', tone: 'plain', items: ['Works in the browser', 'Each change uses tokens', 'When they are gone, you wait'] },
                { title: 'In VS Code with a free agent', tone: 'good', items: ['Works on your own files', 'Uses free keys from Gemini, Groq and others', 'When one is used up, the next goes on'] },
            ],
        }),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) is that free agent. A good first task is: "This came from Bolt. Read it, run it and tell me what is not finished." It starts on a small free trial, without an account.`,
        ),
        p('Would you rather stay in the browser? [Fyxable](/fyxable) opens a public GitHub repository, so push your project there first.'),
        OURS,
    ],
    faq: [
        { q: 'Can I export code from Bolt.new for free?', a: 'Yes. Press the project’s title at the top left on a computer, then Download. You get a zip with all the code.' },
        { q: 'Can I download a Bolt project on my phone?', a: 'No. Bolt’s help says downloading works only on a desktop.' },
        { q: 'Can I put my changes back into Bolt?', a: 'Yes, if you connect the project to GitHub. Then both sides use the same repository.' },
    ],
};

export const REPO_SAFE: Article = {
    slug: 'is-github-project-safe',
    title: 'Is This GitHub Project Safe? A 5-Minute Check',
    description:
        'How to know if a GitHub project is safe before you run it: what to look at, which files can run by themselves, the warning signs, and a safe way to try it.',
    h1: 'How to know if a GitHub project is safe to run',
    dek: 'Reading code is safe. Running it is not always. Five minutes, six checks, no special knowledge.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Looking at a project is safe. `npm install`, `pip install` and "Run" are the moments when its code starts on your computer.** So do the check before those. Open it in VS Code, answer **No** when it asks if you trust the authors, and look at the six things below.',
        ),
        art({
            kind: 'sides',
            sides: [
                { title: 'Safe', tone: 'good', items: ['Reading it on GitHub', 'Downloading the zip', 'Opening it in VS Code without trusting it'] },
                { title: 'Its code can run now', tone: 'bad', items: ['npm install or pip install', 'npm run dev, or pressing Run', 'Pressing “Yes, I trust the authors”', 'Opening an .exe, .bat or .ps1 file'] },
            ],
        }),
        h2('The six checks'),
        ol([
            '**Who made it?** Press the name. A real person or company has other projects and a history. An account from last week with one project is a warning.',
            '**Do real people use it?** Look at Issues. Real questions with real answers are a better sign than stars, because stars can be bought.',
            '**Did you find it at the source?** Go there from the official website, not from a video or a message. Copies with nearly the same name are a common trick.',
            '**What starts by itself?** Open `package.json` and look for `preinstall`, `install` and `postinstall`. They run during `npm install`.',
            '**Is something hidden?** Look for one very long line, a wall of random letters, or words like `eval`, `atob` and `powershell`.',
            '**Is there a program inside?** An `.exe`, a zip with a password, or "switch off your antivirus first" means stop.',
        ]),
        h2('Open it without letting it run'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'button', label: 'No, I don’t trust the authors' }, title: 'Say No', text: 'VS Code asks when you open a new folder.' },
                { screen: { type: 'browser', url: 'VS Code', text: 'Restricted Mode' }, title: 'You are in Restricted Mode', text: 'You can read everything. Nothing starts.' },
                { screen: { type: 'files', names: ['the-project', '  package.json', '  .vscode/tasks.json', '  setup.py'], pick: 1 }, title: 'Read these files first', text: 'They are the ones that can run by themselves.' },
            ],
        }),
        p(
            `Restricted Mode switches off AI agents, the terminal, tasks and debugging for that folder. [VS Code’s page](${VSC_TRUST}) gives this advice: when in doubt, leave a folder in Restricted Mode. It cannot stop a bad **extension**, so install only extensions you know.`,
        ),
        h2('How sure are you now?'),
        art({
            kind: 'choose',
            ask: 'What did you find?',
            ways: [
                { when: 'Known maker, real users, nothing strange', go: 'Trust it and run it' },
                { when: 'It looks fine, but nobody knows it', go: 'npm install --ignore-scripts, or run it in Docker or Codespaces' },
                { when: 'One of the warnings above', go: 'Do not run it. Delete it' },
            ],
        }),
        h2('I already ran something bad'),
        ol([
            '**Take the computer off the internet.**',
            '**From another device,** change your passwords, the email one first.',
            '**Switch off every API key** that was on that computer. [How to do it](/api-key-leaked).',
            '**Run a full virus scan** before you use the computer again.',
        ]),
        h2('See what it does, without downloading it'),
        p(
            'Paste the address of a public project on [our home page](/). You see how it is built, which parts it has and which files matter, and nothing from it runs on your computer. This shows what the project is. It is not a virus scan.',
        ),
        OURS,
    ],
    faq: [
        { q: 'Can I get a virus just by opening a GitHub page?', a: 'No. A GitHub page only shows text. The danger begins when you run something from it, or open a program you downloaded.' },
        { q: 'Does GitHub check projects for viruses?', a: 'GitHub removes harmful projects when it finds them or when they are reported. It does not check each one before you see it.' },
        { q: 'Do many stars mean it is safe?', a: 'No. Stars help a little, but they can be bought. Real questions and answers in Issues are a better sign.' },
        { q: 'Is npm install dangerous?', a: 'It can be. Packages may run a script while they install. With npm install --ignore-scripts those scripts do not run, but some packages then do not work.' },
    ],
};

export const SITE_BUILDER: Article = {
    slug: 'free-ai-website-builder-no-sign-up',
    title: 'Free AI Website Builder Without Sign Up or Login',
    description:
        'Build a website with AI without a sign-up or login: describe it, see it, and download the code free. What works, what the limits are, and how to put it online.',
    h1: 'A free AI website builder with no sign-up',
    dek: 'One sentence in, a website out, and the code is yours. Here is how, and where the free part ends.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Open [Fyxable](/fyxable), write one sentence about your site, and it is built in your browser.** No account, no email, no card. You can download the whole project as a zip. A few requests a day work with nothing at all. After that you add a free key, which takes two minutes.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'chat', you: 'A website for my bakery, with prices and opening hours' }, title: 'Say what you want', text: 'What it is for, what must be on it, and which colours.' },
                { screen: { type: 'browser', url: 'your site', text: 'Fresh bread since 1998' }, title: 'See it', text: 'The site and its code stand side by side.' },
                { screen: { type: 'chat', you: 'Make the title larger and add a map' }, title: 'Ask for changes', text: 'One or two at a time works best.' },
                { screen: { type: 'button', label: 'Download', beside: ['Undo', 'Put on GitHub'] }, title: 'Take it with you', text: 'It is a normal project that opens in any editor.' },
            ],
        }),
        h2('What is free, and what is not?'),
        table(
            ['', 'Without anything', 'With a free key'],
            [
                ['Account', 'Not needed', 'Not needed here. The company that gives the key asks for one'],
                ['How much', 'A few requests a day', 'The free limit of your key'],
                ['Our name on your site', 'No', 'No'],
                ['Download the code', 'Yes', 'Yes'],
                ['Finished designs to start from', 'Yes, and they need no AI at all', 'Yes'],
            ],
        ),
        p('Free keys come from [Gemini](/free-gemini-api-key-vs-code), [Groq](/free-groq-api-key) or [OpenRouter](/openrouter-free-models-for-coding).'),
        h2('How to write a sentence that gives a good site'),
        art({
            kind: 'sides',
            sides: [
                { title: 'Too short', tone: 'bad', items: ['“Make a website”', '“A modern site for my shop”', '“Something beautiful”'] },
                { title: 'Good', tone: 'good', items: ['Who it is for: “for parents in my town”', 'What is on it: “prices, photos, opening hours”', 'What people should do: “call or book a table”', 'How it looks: “warm, cream and dark green”'] },
            ],
        }),
        h2('Put it online, free'),
        ol([
            'Download the zip and unzip it.',
            'If the project has a `package.json`, run `npm install` and `npm run build`. The finished site is in the folder `dist`.',
            'Open a free host that takes a folder, such as [Netlify Drop](https://app.netlify.com/drop) or [Cloudflare Pages](https://pages.cloudflare.com/).',
            'Pull the folder onto the page. You get an address in seconds. To keep the site, the host asks you for a free account.',
        ]),
        h2('When a builder in the browser is not enough'),
        art({
            kind: 'choose',
            ask: 'What are you building?',
            ways: [
                { when: 'A page, a portfolio, a small shop window', go: 'Fyxable, in the browser' },
                { when: 'An app with a login and saved data', go: 'An agent in VS Code' },
                { when: 'One block of HTML for a page I have', go: 'An HTML generator' },
            ],
        }),
        ul([
            `For apps, [FreeAgentCoder](${MARKETPLACE}) works in VS Code and [starts without a login](/ai-extension-vs-code-without-login) too.`,
            'For single pieces, read about [the free AI HTML generator](/free-ai-html-code-generator).',
        ]),
        OURS,
    ],
    faq: [
        { q: 'Can I really download the source code free?', a: 'Yes. You get the whole project as a zip, or send it to your own GitHub. There is no watermark and nothing is locked.' },
        { q: 'Do I need to know how to code?', a: 'Not to make a page and change it. Putting it online means a few steps, which are written above.' },
        { q: 'What happens to my site when I close the browser?', a: 'It is saved in that browser on that computer. Download the zip if you want to be sure.' },
        { q: 'Can I use my own domain name?', a: 'Yes. You host the site yourself, so you connect your name at the host you choose.' },
    ],
};

export const HTML_GENERATOR: Article = {
    slug: 'free-ai-html-code-generator',
    title: 'Free AI HTML Code Generator (No Login, With CSS)',
    description:
        'Describe a page and get HTML and CSS code, free and without a login: how to ask so it looks right, ready prompts to copy, and how to use the code you get.',
    h1: 'A free AI HTML and CSS code generator',
    dek: 'Say what you need, see it drawn at once, and take the code. With ten sentences you can copy.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Open [Fyxable](/fyxable), describe the page or the part you need, and it writes the HTML, the CSS and the JavaScript.** You see the result beside the code. It works without a login. Copy the code, or download everything as a zip.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'chat', you: 'A price table with three plans, in plain HTML and CSS, one file' }, title: 'Ask', text: 'Say “plain HTML and CSS, one file” if you want one file.' },
                { screen: { type: 'terminal', lines: ['<section class="plans">', '  <h2>Choose a plan</h2>', '  …'] }, title: 'Get the code', text: 'With the picture of it beside the code.' },
                { screen: { type: 'button', label: 'Copy', beside: ['index.html'] }, title: 'Use it', text: 'Paste it in your page, or save it as index.html.' },
            ],
        }),
        h2('Sentences to copy'),
        table(
            ['You need', 'Write this'],
            [
                ['A landing page', '"A landing page for a yoga studio: a big title, three classes with times, a map, and a button to book. Plain HTML and CSS, one file."'],
                ['A form', '"A contact form with name, email and message. Show an error under a field that is empty. No libraries."'],
                ['A menu', '"A top menu with five links that becomes a button on a phone. HTML, CSS and a few lines of JavaScript."'],
                ['A price table', '"Three plans side by side, the middle one larger. On a phone they stand under each other."'],
                ['A photo gallery', '"A gallery of nine photos in a grid. Pressing one shows it large, and Escape closes it."'],
                ['A table of data', '"A table of orders that I can sort by date and price. It must scroll sideways on a phone."'],
                ['An email', '"An HTML email for an order: use tables and styles inside the tags, so it works in Outlook."'],
                ['A CV', '"A CV on one page that prints well on A4. Black on white, one colour for the headings."'],
                ['A countdown', '"A countdown to 1 January with days, hours, minutes and seconds. One file."'],
                ['A 404 page', '"A friendly page for a wrong address, with a link home and a search field."'],
            ],
        ),
        h2('Four words that make the result better'),
        ul([
            '**"One file"** keeps the CSS inside the page, so it is easy to paste.',
            '**"No libraries"** stops it from loading things you do not need.',
            '**"Works on a phone"** makes the parts stand under each other on a small screen.',
            '**"Use these words: …"** puts your real text in, not made-up text. Always read the text before you publish it.',
        ]),
        h2('How do I use the code?'),
        art({
            kind: 'choose',
            ask: 'Where will it go?',
            ways: [
                { when: 'A new page on my computer', go: 'Save it as index.html and open it in a browser' },
                { when: 'WordPress', go: 'Add a block “Custom HTML” and paste it' },
                { when: 'A page I already have', go: 'HTML into the body, CSS into your style file' },
                { when: 'Online, as a site of its own', go: 'Pull the folder onto a free host' },
            ],
        }),
        h2('If it does not look right'),
        table(
            ['Problem', 'Say this'],
            [
                ['Too wide on a phone', '"It scrolls sideways at 375 pixels. Fix that."'],
                ['The colours do not fit', '"Use only these colours: #14663f, #f4f4f3 and black."'],
                ['It changed something else', '"Change only the menu. Leave everything else as it is."'],
                ['It breaks my old page', '"Put every style under .my-block so it does not touch the rest."'],
            ],
        ),
        p(
            `Working on files you already have? [FreeAgentCoder](${MARKETPLACE}) does the same inside VS Code: it reads your page first, so the new part looks like the old ones. For a whole site, see [the AI website builder without a sign-up](/free-ai-website-builder-no-sign-up).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is the HTML code free to use?', a: 'Yes, also for customers and shops. Photos and fonts have their own licences, so check those you add.' },
        { q: 'Can it turn a picture into HTML?', a: 'In VS Code, yes: give FreeAgentCoder a screenshot and ask for the page. The result is close, not exact, so look at it beside the picture.' },
        { q: 'Does it write Tailwind or React too?', a: 'Yes. Say so in your sentence. Without that you may get React, so write "plain HTML and CSS" when you want only that.' },
    ],
};
