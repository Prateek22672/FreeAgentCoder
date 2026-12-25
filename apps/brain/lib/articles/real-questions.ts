/**
 * Guides written from questions people really asked, in their words: threads on
 * the Google AI, NVIDIA and Cursor forums, Reddit and GitHub, read on
 * 25 December 2026.
 *
 * Why these and not more "X alternative" pages: those searches are full of big
 * sites. A search for an error message or for a product that has just closed is
 * not, and the person making it needs an answer now.
 *
 * The rules are the same as in open-searches.ts, plus two:
 *  - each page links to the thread it answers, so a reader can check it;
 *  - what only users report is called that. It is never written as the
 *    provider's rule.
 */
import type { Article, Block } from './existing';

const p = (text: string): Block => ({ type: 'p', text });
const h2 = (text: string): Block => ({ type: 'h2', text });
const ul = (items: string[]): Block => ({ type: 'ul', items });
const ol = (items: string[]): Block => ({ type: 'ol', items });
const table = (headers: string[], rows: string[][]): Block => ({ type: 'table', headers, rows });
const callout = (text: string): Block => ({ type: 'callout', text });

/** The day every outside fact in this file was read from its source. */
export const READ_ON = '2026-12-25';

const MARKETPLACE = 'https://marketplace.visualstudio.com/items?itemName=PrateekKoratala.freeagentcoder';
const GEMINI_LIMITS = 'https://ai.google.dev/gemini-api/docs/rate-limits';
const GEMINI_ERRORS = 'https://ai.google.dev/gemini-api/docs/api-errors';
const CODE_ASSIST_END = 'https://developers.google.com/gemini-code-assist/docs/deprecations/code-assist-individuals';
const ANTIGRAVITY_VSCODE = 'https://antigravity.google/docs/ide/extensions/vscode';
const ANTIGRAVITY_PLANS = 'https://antigravity.google/docs/plans/';
const NVIDIA_429 = 'https://forums.developer.nvidia.com/t/api-error-429-help/376113';
const NVIDIA_LIMITS_THREAD = 'https://forums.developer.nvidia.com/t/suggestion-lower-rate-limits-but-make-models-actually-work/382540';
const GROQ_LIMITS = 'https://console.groq.com/docs/rate-limits';
const AI_STUDIO_BUILD = 'https://aistudio.google.com/docs/aistudio-build-mode';
const OPENROUTER_TOOLS = 'https://openrouter.ai/blog/tutorials/tool-calling/';
const FIREBASE_END = 'https://firebase.google.com/docs/studio/migrating-project';
const COPILOT_BILLING = 'https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing';
const KIRO_BILLING = 'https://kiro.dev/docs/billing/';
const OPENCODE_FREE = 'https://github.com/anomalyco/opencode/issues/59387';
const KILO_LIMITS = 'https://kilo.ai/docs/gateway/usage-and-billing';
const CONTINUE = 'https://github.com/continuedev/continue';
const CONTINUE_CONFIG = 'https://docs.continue.dev/customize/deep-dives/configuration';
const LLAMA_VSCODE = 'https://marketplace.visualstudio.com/items?itemName=ggml-org.llama-vscode';
const CLINE_LOCAL = 'https://docs.cline.bot/running-models-locally/overview';
const TRAE_PRICING = 'https://www.trae.ai/pricing';
const TRAE_DOCS = 'https://docs.trae.ai/ide/plans-and-billing-faqs';
const CLINE_END = 'https://docs.cline.bot/joining-replit';

const OURS = callout(
    'We make FreeAgentCoder, so read this page knowing that. It is not affiliated with, or endorsed by, any other company named here. Facts about other products were read on their own pages on 25 December 2026 and may change.',
);

export const CODE_ASSIST_ALTERNATIVE: Article = {
    slug: 'gemini-code-assist-alternative-vs-code',
    title: 'Gemini Code Assist Alternative for VS Code, Free',
    description:
        'Gemini Code Assist stopped working for personal accounts on 18 June 2026. Two free ways to keep using Gemini in VS Code, and what error #3501 means.',
    h1: 'Gemini Code Assist stopped working? What to use in VS Code now',
    dek: 'It is not your account and not your settings. Google switched it off for personal accounts. There are two free ways to carry on with Gemini in VS Code.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**Gemini Code Assist no longer answers personal Google accounts.** Google [stopped it on 18 June 2026](${CODE_ASSIST_END}) for the free individual version and for Google AI Pro and Ultra subscribers. Gemini CLI stopped with it. "Login with Google" in the extension cannot be repaired. Either install Google’s new extension, **Antigravity**, or use Gemini through a **free API key**.`,
        ),
        h2('Is it really over, or is it just me?'),
        table(
            ['How you used it', 'Does it still work?'],
            [
                ['Free, with a personal Google account', 'No, since 18 June 2026'],
                ['With Google AI Pro or Ultra', 'No, since 18 June 2026'],
                ['Gemini CLI with "Login with Google"', 'No, since 18 June 2026'],
                ['Standard or Enterprise, through a company', 'On a separate timetable. Ask your administrator'],
                ['The Gemini API with your own key', 'Yes. It is a different service'],
            ],
        ),
        h2('Which replacement should you choose?'),
        table(
            ['', 'Google Antigravity', 'An agent with a free Gemini key'],
            [
                ['What you sign in with', 'Your Google account', 'Nothing. You paste a key'],
                ['Suggestions as you type', 'Yes, unlimited', 'Not in FreeAgentCoder'],
                ['Does whole tasks', 'Yes', 'Yes'],
                ['Free limit', 'A quota that refreshes weekly', 'Daily limits for each model'],
                ['When the limit is reached', 'Wait for the refresh', 'Another provider’s free key can take over'],
                ['Other companies’ models', 'More on paid plans', 'Any provider you add a key for'],
            ],
        ),
        p(
            'If you mostly want grey text that completes your line, take Antigravity. If you want long tasks to keep going after one free limit is used up, take the key.',
        ),
        h2('Option 1: Google’s own replacement'),
        ol([
            'In VS Code, open Extensions with Ctrl+Shift+X (Cmd+Shift+X on a Mac).',
            'Disable or uninstall **Gemini Code Assist**. Google’s support team says to do this first, because the two sign-ins can clash.',
            `Search for \`Google.google-antigravity\` and install it. Here is [Google’s setup page](${ANTIGRAVITY_VSCODE}).`,
            'Open the Antigravity panel and choose **Sign in with Google**.',
        ]),
        p(`The [free plan](${ANTIGRAVITY_PLANS}) gives unlimited Tab completions and an agent quota that is refreshed weekly. Google does not publish the size of that quota.`),
        h2('Option 2: keep Gemini, with a free API key'),
        ol([
            'Create a key in [Google AI Studio](/go/gemini). It needs a Google account and no card. The [Gemini key guide](/free-gemini-api-key-vs-code) shows each step.',
            `Install an extension that takes a key. [FreeAgentCoder](${MARKETPLACE}) is ours; it is free and open source.`,
            'Open Settings → API Keys, paste the key, and ask for something small first.',
            'Add a second free key from another provider, such as [Groq](/groq-vs-code) or [NVIDIA](/nvidia-nim-vs-code), so that one daily limit does not end your day.',
        ]),
        h2('Error #3501: "enterprise license", on a personal account'),
        p(
            'This is the same shutdown with a confusing message. The old extension now accepts only paid company licences, so an ordinary Gmail account gets **#3501**. Google’s team [says it is expected](https://discuss.ai.google.dev/t/error-3501-personal-account-wrongly-blocked-by-enterprise-license/185855/2) and that nothing is wrong with your account. If signing in to Antigravity then gets stuck, press Ctrl+Shift+P, run **Reset Onboarding**, and sign in again.',
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Gemini Code Assist discontinued?', a: 'For personal accounts, yes. Google stopped serving the individual, AI Pro and AI Ultra versions on 18 June 2026. Company subscriptions follow a separate timetable.' },
        { q: 'Can I still use Gemini in VS Code for free?', a: 'Yes. Use Google’s Antigravity extension with your Google account, or a free Gemini API key in an extension that accepts keys.' },
        { q: 'Does my Gemini API key still work after the shutdown?', a: 'Yes. The API is a separate service and was not part of the shutdown. Only signing in to Code Assist and Gemini CLI with Google ended.' },
        { q: 'What is error #3501 in Gemini Code Assist?', a: 'It means the extension now accepts only paid Standard or Enterprise licences. Personal accounts get it since 18 June 2026, and nothing is wrong with the account.' },
        { q: 'What replaced Gemini CLI?', a: 'Google points Gemini CLI users to Antigravity CLI and has a migration guide for it.' },
    ],
};

export const NVIDIA_429_SLOW: Article = {
    slug: 'nvidia-nim-429-slow',
    title: 'NVIDIA NIM 429 or Slow? What the Free Limits Really Are',
    description:
        'NVIDIA NIM returns 429 after a few requests, or hangs for minutes? What NVIDIA says about free limits, what users measure, and five things that help today.',
    h1: 'NVIDIA NIM keeps returning 429, or never answers',
    dek: 'You sent four requests, not forty, and you are still blocked. That is normal on the free service, and your key is fine. Here is why, and what helps.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**The "40 requests a minute" is a ceiling, not a promise.** NVIDIA’s own FAQ says the free catalogue is a trial, that the limit differs for each model, and that it can change with the number of people using it. A popular model can refuse you after a handful of requests. The quickest fix is to **change the model**, not the key.',
        ),
        h2('What NVIDIA says, and what people see'),
        table(
            ['', 'NVIDIA’s own words, as quoted on its forum', 'Reports from users'],
            [
                ['Requests a minute', 'Up to 40, different for each model', 'As few as 3 or 4 on popular models'],
                ['Requests a day', 'No number given', 'Some models seem to have a daily cap'],
                ['How long a block lasts', 'Not stated', 'From 15 minutes to 24 hours'],
                ['A busy model', 'The limit may vary with the number of users', 'Requests hang for minutes with no answer'],
            ],
        ),
        p(
            `The right-hand column comes from people on NVIDIA’s forum, in [this thread about 429](${NVIDIA_429}) and [this one about the limits](${NVIDIA_LIMITS_THREAD}). They are honest measurements by users, not NVIDIA’s rules, and they change from week to week.`,
        ),
        h2('Five things that help'),
        ol([
            '**Switch to a smaller or less popular model.** Limits belong to the model. When a famous one refuses you, a plainer one on the same key can still answer.',
            '**Send less text.** Users report that a one-line message returns quickly while a long prompt ends in a 502 or 504. Start a new chat instead of continuing a very long one.',
            '**Stop the automatic retries.** Three fast retries use three more requests. Wait a minute, then try once.',
            '**Set a time limit.** If nothing has arrived after 60 seconds, cancel. People report waiting five minutes for nothing.',
            '**Have a second provider ready.** A free [Groq](/groq-vs-code) or [Gemini](/free-gemini-api-key-vs-code) key has its own separate limit.',
        ]),
        h2('Which error do you have?'),
        table(
            ['What you see', 'What it means', 'What to do'],
            [
                ['429 Too Many Requests', 'You reached this model’s limit for now', 'Change the model, or wait'],
                ['No answer for minutes', 'The model is overloaded', 'Cancel and use a smaller model'],
                ['502 or 504', 'Usually a long prompt on a busy model', 'Shorten the prompt'],
                ['404, function not found', 'The model was removed or paused', 'Pick one from the current [model list](https://build.nvidia.com/models)'],
                ['401 or 403', 'The key is wrong', 'Make a new key; it starts with `nvapi-`'],
            ],
        ),
        h2('Will a second NVIDIA account fix it?'),
        p(
            'People in the thread tried. One wrote that a backup account worked for about ten requests and then gave the same error. It also goes against the point of a trial. A key from a different company gives you a limit that really is separate.',
        ),
        h2('Letting the editor handle it'),
        p(
            `In [FreeAgentCoder](${MARKETPLACE}) you can add an NVIDIA key next to a Gemini or Groq one. When a model is busy or refuses, the task moves to another model or key and carries on, so a 429 becomes a line in the log and not the end of the job. To connect NVIDIA to Cline or VS Code’s own chat, see [NVIDIA NIM in VS Code](/nvidia-nim-vs-code).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Why do I get 429 when I sent only a few requests?', a: 'Because the free limit is set for each model and moves with demand. On a busy model it can be a few requests, far below the 40 a minute that is often quoted.' },
        { q: 'How long does an NVIDIA NIM 429 last?', a: 'NVIDIA does not say. Users report anything from 15 minutes to 24 hours, depending on the model.' },
        { q: 'Can NVIDIA charge me when I pass the free limit?', a: 'The error is a refusal, not a bill: the request is rejected with a 429. We have not found a page where NVIDIA promises this in writing, and users have asked for one.' },
        { q: 'Is NVIDIA NIM good enough for a coding agent?', a: 'As one key among several, yes. As the only key it is hard, because an agent sends many requests in a row and the busy models refuse them.' },
    ],
};

export const GROQ_VSCODE: Article = {
    slug: 'groq-vs-code',
    title: 'How to Use Groq in VS Code Free (and Fix Error 413)',
    description:
        'Add a free Groq API key to VS Code in a few minutes, and fix "413 Request too large": why coding agents trigger it, and the settings that stop it.',
    h1: 'How to use Groq in VS Code, and fix "413 Request too large"',
    dek: 'Groq is the fastest free key you can get. It also refuses big requests, and coding agents make big requests. Here is how to set it up so that both facts work for you.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Setup takes three minutes:** create a key at console.groq.com, then paste it into an extension that accepts keys. **Error 413 means one request was too big** for the number of tokens you may send in a minute. Waiting does not fix it. Send less, or give large jobs to another provider.',
        ),
        h2('Set it up'),
        ol([
            'Create a key on the [Groq keys page](/go/groq). It starts with `gsk_`, and no card is needed.',
            `**In FreeAgentCoder:** install it from [the Marketplace](${MARKETPLACE}), open Settings → API Keys and paste the key. It is recognised by its first letters.`,
            '**In Cline or any "OpenAI compatible" tool:** use the address `https://api.groq.com/openai/v1`, your key, and the model `openai/gpt-oss-120b`.',
            'Ask a short question first, such as "what does this file do?"',
        ]),
        h2('Why "413 Request too large" happens'),
        p(
            `Groq limits **tokens per minute**, and its [limits page](${GROQ_LIMITS}) lists 8,000 for the main coding models. A token is about four letters of English. A coding agent sends its instructions, its list of tools, your files and the whole conversation every time, so one request can be larger than the entire minute allows. Groq then refuses it straight away.`,
        ),
        p('The message tells you both numbers. This is a real one, [from a user of another extension](https://github.com/continuedev/continue/issues/10218): "Limit 12000, Requested 14137, please reduce your message size and try again."'),
        h2('413 or 429? They need different fixes'),
        table(
            ['Error', 'Meaning', 'Does waiting help?', 'Fix'],
            [
                ['413 Request too large', 'This one request is over the minute’s limit', 'No', 'Send fewer files, or start a new chat'],
                ['429, per minute', 'Several requests together passed the limit', 'Yes, up to a minute', 'Wait. The `retry-after` header says how long'],
                ['429, per day', 'The day’s allowance is used', 'Until it resets', 'Use another provider’s key'],
            ],
        ),
        h2('Four ways to stop the 413'),
        ol([
            '**Start a new chat for each task.** Old messages are sent again every time.',
            '**Attach the one file that matters**, not the whole folder.',
            '**Switch off tools you do not use**, such as extra MCP servers. Their descriptions are sent with every request.',
            '**Use Groq for small questions only,** and a provider with a larger limit for changes across many files. [Gemini](/free-gemini-api-key-vs-code) accepts very long requests.',
        ]),
        p(
            'FreeAgentCoder does the last one for you. In Auto mode, a request that is too big for Groq is not sent there. Groq gets quick questions, and larger work goes to your Gemini or NVIDIA key.',
        ),
        h2('What are Groq’s free limits right now?'),
        p(
            `Trust your own account over any article, ours included. Groq says its [public table](${GROQ_LIMITS}) is a summary with exceptions, and the number of requests in it has changed since we first read it. Open **Limits** in your Groq settings for your real numbers. Two facts hold for everyone: limits belong to the **organisation**, so a second key in the same one adds nothing, and cached tokens do not count.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Groq free to use in VS Code?', a: 'Yes. The key is free and needs no card. It is limited per minute and per day, and your account’s Limits page shows the numbers.' },
        { q: 'How do I fix "Request too large for model" on Groq?', a: 'Make the request smaller: start a new chat, attach fewer files and switch off tools you do not need. If the job really is large, use a provider with a higher tokens-per-minute limit.' },
        { q: 'Can I use Groq as the only key for a coding agent?', a: 'For small edits and questions, yes. For work across many files it is a struggle, because the tokens-per-minute limit is smaller than many agent requests.' },
        { q: 'Is Groq the same as Grok?', a: 'No. Groq is a company that runs open models very fast. Grok is a family of models from another company.' },
    ],
};

export const MULTIPLE_GEMINI_KEYS: Article = {
    slug: 'multiple-gemini-api-keys',
    title: 'Can You Use Multiple Gemini API Keys? What Really Helps',
    description:
        'More Gemini keys in one project do not give you more free requests. What the limits are tied to, what Google’s terms say, and what gives you more free use.',
    h1: 'Can you use multiple Gemini API keys to get more free requests?',
    dek: 'Short answer: a second key in the same project gives you nothing, and collecting projects to get around the limit is against the terms. Something else works better.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**No. Google counts requests per project, not per key.** Its documentation says so in one line: [rate limits are applied per project, not per API key](${GEMINI_LIMITS}). Ten keys in one project share one allowance. What does add free capacity is a key from a **different provider**, because its limit is separate.`,
        ),
        h2('What each idea really gives you'),
        table(
            ['Idea', 'More free requests?', 'Our advice'],
            [
                ['A second key in the same project', 'No', 'Useful only to tell two apps apart'],
                ['More projects or accounts, rotated', 'Perhaps, for a while', 'Do not. See the terms below'],
                ['A different Gemini model', 'Yes, limits are set per model', 'Good first step'],
                ['A key from another provider', 'Yes, a separate limit', 'The best fix'],
                ['Smaller requests', 'Yes, in practice', 'Free, and it works today'],
            ],
        ),
        h2('Is rotating several free projects allowed?'),
        p(
            'A developer [asked exactly this on Google’s forum](https://discuss.ai.google.dev/t/subject-question-about-multiple-projects-and-fallback-keys-in-a-gemini-powered-app/203894) in November 2026: may one person hold several free projects and move between them when one runs out? Google’s staff did not say yes. They said they cannot give legal guidance and pointed to the terms. Google’s [API terms](https://developers.google.com/terms), section 2(d), say you "will not attempt to circumvent" the limits it documents, and that Google may suspend access without notice if it believes the terms are broken.',
        ),
        p('So the safe reading is no. It is not worth risking your access to save a few requests.'),
        h2('When does the Gemini limit reset?'),
        ul([
            '**Requests per minute:** within a minute.',
            `**Requests per day:** at [midnight Pacific time](${GEMINI_LIMITS}). That is early afternoon in India and morning in most of Europe.`,
            '**Your own numbers:** only in AI Studio, on the rate limit page of your project. Google no longer prints a free table, and says the limits it shows are not guaranteed.',
        ]),
        h2('What to do instead'),
        ol([
            'Keep **one** Gemini key for the work it does best: long files, screenshots, big changes.',
            'Add a [Groq key](/groq-vs-code) for quick questions. It answers in a second or two.',
            'Add an [NVIDIA](/nvidia-nim-vs-code) or [OpenRouter](/openrouter-free-models-for-coding) key as a reserve.',
            'Use a tool that changes provider by itself when one is used up.',
        ]),
        p(
            `That last step is what [FreeAgentCoder](${MARKETPLACE}) was built for. When your Gemini key reaches its daily limit in the middle of a task, the next provider’s key takes over and the task continues. [All the free limits in one table](/free-ai-api-limits) helps you choose the set.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'How many Gemini API keys can I create?', a: 'You can make several in AI Studio, but keys in the same project share one free allowance. More keys do not mean more requests.' },
        { q: 'Does each Google account get its own Gemini free limit?', a: 'The limit is tied to the project. Making extra accounts or projects to get past it is the kind of workaround Google’s API terms do not allow.' },
        { q: 'Why does my limit not reset?', a: 'The daily limit resets at midnight Pacific time, not at midnight where you live. If it still fails after that, check in AI Studio which limit you reached, and for which model.' },
        { q: 'What is the best second key to add?', a: 'For coding, a Groq key for speed or an NVIDIA key for larger open models. Both are free, need no card, and have limits separate from Google’s.' },
    ],
};

export const AI_STUDIO_LOCALLY: Article = {
    slug: 'run-google-ai-studio-app-locally',
    title: 'Run a Google AI Studio App Locally in VS Code',
    description:
        'Export your Google AI Studio app, run it on your own computer, and fix the blank page. The four commands, where the API key goes, and what changes when you host it.',
    h1: 'How to run a Google AI Studio app on your own computer',
    dek: 'You downloaded the ZIP, opened index.html, and got a white page. Nothing is broken. The app needs one tool and two commands first.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**An AI Studio app is a project, not a page.** Double-clicking `index.html` shows nothing, because the browser cannot read the source files as they are. Install Node.js, run `npm install`, then `npm run dev`, and open the address it prints.',
        ),
        h2('Step 1: get your code out'),
        p(`In AI Studio’s Build mode there are [two ways](${AI_STUDIO_BUILD}):`),
        ul([
            '**Download a ZIP.** Best for one copy. Extract the whole folder first; do not open files from inside the ZIP.',
            '**Sync with GitHub.** Best if you will keep working in both places. Changes go both ways: AI Studio to GitHub, and your own edits back again.',
        ]),
        h2('Step 2: run it'),
        ol([
            'Install [Node.js](https://nodejs.org), the version marked LTS.',
            'In [VS Code](https://code.visualstudio.com), choose File → Open Folder and pick the folder that has `package.json` in it.',
            'Open Terminal → New Terminal and run `npm install`. It takes a minute or two.',
            'If your app uses Gemini, open the file `.env.local` (create it if it is missing) and write `GEMINI_API_KEY=` followed by your key. You can [make a free key](/go/gemini).',
            'Run `npm run dev` and open the `http://localhost` address it shows.',
        ]),
        callout('Never upload `.env.local` to GitHub. Check that your `.gitignore` has a line with `.env*` or `*.local` before the first commit.'),
        h2('Still a blank page?'),
        table(
            ['What you see', 'Why', 'Fix'],
            [
                ['White page, the address starts with `file://`', 'You opened the file directly', 'Use `npm run dev`'],
                ['White page on localhost', 'An error in the code', 'Press F12, open Console and read the first red line'],
                ['"API key not valid", or no answers', 'The key is missing', 'Fill in `.env.local`, then stop and start `npm run dev`'],
                ['`npm` is not recognised', 'Node.js is not installed, or the terminal is older than the install', 'Install it and open a new terminal'],
                ['"Could not read package.json"', 'The terminal is in the wrong folder', 'Open the folder that contains `package.json`'],
            ],
        ),
        h2('Putting it online'),
        p(
            'Run `npm run build` to make the finished version. Then check one thing before you choose a host. **AI Studio now keeps the Gemini key on the server side of the app.** That is safer, but a host that only serves files cannot run that part. If your app calls Gemini, choose a host that runs Node.js and set `GEMINI_API_KEY` in its settings. If it does not call Gemini, any static host will do.',
        ),
        h2('Keep building it, on your computer'),
        p(
            `Once it runs in VS Code you can keep going without the AI Studio chat. [FreeAgentCoder](${MARKETPLACE}) is a free agent that reads the project, makes the change you describe, runs it and shows you what it edited. The same Gemini key works in it. If you would rather start something new in the browser, [Fyxable](/fyxable) builds and runs web projects there.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Can I export a Google AI Studio app?', a: 'Yes. In Build mode you can download the code as a ZIP or connect the app to a GitHub repository, which syncs both ways.' },
        { q: 'Why is index.html empty when I open it?', a: 'It is only the frame of the page. The content is built by the project’s code when you run npm run dev, or when you build it for hosting.' },
        { q: 'Do I need to pay to run it on my computer?', a: 'No. Node.js and VS Code are free, and a Gemini key has a free allowance. You pay only if you choose a paid host or paid models.' },
        { q: 'Is my API key safe in an AI Studio app?', a: 'Google keeps it on the server side, not in the page. For apps made before 14 May 2026, Google says the agent moves the key to the server the next time you change the app’s Gemini features.' },
    ],
};

export const GEMINI_503: Article = {
    slug: 'gemini-api-503-overloaded',
    title: 'Gemini API 503, Model Is Overloaded: What to Do',
    description:
        'Gemini says "503 the model is overloaded"? It is Google’s side, not your key. How long to wait, how to retry properly, and what to do when it keeps happening.',
    h1: 'Gemini API error 503: "the model is overloaded"',
    dek: 'Your key is fine, and you have not reached a limit. The model is busy. Here is what to do in the next minute, and how to stop it from ruining a long task.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**A 503 means Google’s servers are too busy for that model right now.** Google’s error list describes it as [temporarily overloaded or down](${GEMINI_ERRORS}). A new key or a new project will not help. **Try a different Gemini model first**; that is usually quicker than waiting.`,
        ),
        h2('Do this now'),
        ol([
            'Wait 10 seconds and try once more. Short peaks pass quickly.',
            'Still failing? Change the model. If Flash is overloaded, try Flash-Lite, or an older Flash.',
            'Still failing? Use another provider for this task. [Groq](/groq-vs-code) and [NVIDIA](/nvidia-nim-vs-code) are free too.',
            'Come back to your usual model in an hour.',
        ]),
        h2('503, 429 and 500 are three different problems'),
        table(
            ['Code', 'Whose side', 'Meaning', 'Fix'],
            [
                ['503', 'Google’s', 'The model is overloaded', 'Another model, or wait'],
                ['429', 'Yours', 'You reached a limit per minute or per day', 'Wait for the reset, or use another provider'],
                ['500', 'Google’s', 'Something failed inside', 'Try again; shorten the prompt if it repeats'],
                ['504', 'Both', 'The answer took too long', 'Shorter prompt, or a longer time limit'],
            ],
        ),
        h2('How to retry in your own code'),
        p('Google recommends exponential backoff: wait a little, then twice as long each time. Add a small random part, so that all your requests do not come back at the same moment, and stop after a few tries.'),
        ul([
            'Try at about 1, 2, 4 and 8 seconds, then give up on that model.',
            'After the last try, move to a second model instead of showing an error.',
            'Do not retry a 400 or 403. The answer will be the same.',
            'Google’s own libraries already retry 429 and 5xx errors for you. If you add your own loop on top, you multiply the requests.',
        ]),
        h2('It has failed for hours. Is it me?'),
        p(
            'Probably not. One developer [waited 5, 10, 30 and 60 minutes, then slept for eight hours](https://discuss.ai.google.dev/t/constant-503-model-overloaded/106179), and it still failed. The reply on Google’s forum was that requests from paid tiers are given priority at busy times. So on a free key you are last in the queue when demand is high, and having a second provider matters more than a clever retry.',
        ),
        h2('Do failed requests use up my free limit?'),
        p('Some developers say 503 errors count against the daily allowance. We could not find Google confirming or denying it. Until it does, do not let a script retry hundreds of times.'),
        h2('In the middle of a coding task'),
        p(
            `An overload at step 12 of 20 should not cost you the first 11. In [FreeAgentCoder](${MARKETPLACE}), a busy model is set aside for a while and the task goes on with the next model, or with your next provider’s key.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'How long does "model is overloaded" last?', a: 'Often seconds or minutes. At busy times users have reported hours. Changing the model is faster than waiting.' },
        { q: 'Will a new API key fix error 503?', a: 'No. The error is about the model’s capacity, not your key or your project.' },
        { q: 'Is 503 the same as reaching my limit?', a: 'No. Reaching a limit gives 429. A 503 can happen on your first request of the day.' },
        { q: 'Which Gemini model is overloaded least?', a: 'It changes, and Google does not publish it. New and popular models are usually the busiest, so an older or lighter one is a good second choice.' },
    ],
};

export const CURSOR_RESET: Article = {
    slug: 'cursor-free-plan-limit-reset',
    title: 'When Does the Cursor (Grok Build) Free Limit Reset?',
    description:
        'Cursor (now Grok Build) free limits reset weekly on new accounts and monthly on older ones. How to tell which you have, and what to do until it comes back.',
    h1: 'When does the Cursor free plan limit reset?',
    dek: 'It depends on when you joined. Newer accounts reset every week, older ones once a month. Here is how to see which one is yours.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Weekly, if your account is on The X Subscription. Monthly, if it is still on the original Cursor Free plan**, counted from the day you signed up. Both come back on their own. Cursor was renamed **Grok Build** on 30 November 2026, so you may see either name.',
        ),
        h2('Which one do you have?'),
        table(
            ['', 'Newer account', 'Older account'],
            [
                ['Plan name', 'The X Subscription, Free', 'Hobby, or the original Free plan'],
                ['Resets', 'Every week', 'Every month, from your sign-up day'],
                ['Where to look', '**Usage** in the Grok dashboard, which shows the next reset date', '**Billing** in the dashboard, which shows the reset date'],
                ['Unused allowance', 'Does not carry over', 'Does not carry over'],
            ],
        ),
        p(
            'The confusion is understandable. In [this forum thread](https://forum.cursor.com/t/free-tier-usage-limit/177750) someone waited 12 days for a weekly reset that never came. Staff first said weekly, then saw that the account was an older one: "the free allowance resets once a month, counted from the day you signed up". The [official page on limits](https://docs.grok.com/build/agents-window/help/models-and-usage/usage-limits) describes both kinds.',
        ),
        h2('How to make the allowance last'),
        ul([
            '**Pick the built-in models.** Your model choice decides how quickly the allowance goes.',
            '**Start a new chat for each task.** A long chat sends its whole history every time.',
            '**Name the file.** "Fix the total in cart.ts" costs far less than "fix my app".',
            '**Make tiny edits by hand.** Save the agent for work that takes you ten minutes or more.',
        ]),
        h2('What to use until it resets'),
        p('You do not have to stop for a week. These are free and work in VS Code, which opens the same projects:'),
        table(
            ['Tool', 'What is free', 'Good for'],
            [
                ['GitHub Copilot Free', '2,000 completions a month and a small chat allowance', 'Suggestions as you type'],
                ['Google Antigravity extension', 'Unlimited completions and a weekly agent quota', 'People who use Google’s models'],
                ['FreeAgentCoder', 'The agent is free and runs on your own free API keys', 'Whole tasks, with several limits instead of one'],
            ],
        ),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) is ours. It has no plan of its own to run out: you add free keys from Gemini, Groq, NVIDIA or OpenRouter, and it moves to the next when one reaches its limit. It does not complete lines as you type, so many people use it next to one of the others. Here is a [longer comparison](/free-cursor-alternative).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Does the Cursor free plan reset every month?', a: 'On older accounts, yes, counted from the day you signed up. Accounts on The X Subscription reset weekly.' },
        { q: 'Is Cursor the same as Grok Build?', a: 'Yes. Cursor was renamed Grok Build on 30 November 2026. The editor and your sessions carried over.' },
        { q: 'Where can I see my reset date?', a: 'In the Grok dashboard: under Usage for newer accounts, and on the Billing page for older ones.' },
        { q: 'Will my projects open in VS Code?', a: 'Yes. A project is an ordinary folder. Open it in VS Code and carry on; only the chat history stays behind.' },
    ],
};

export const OPENROUTER_TOOL_USE: Article = {
    slug: 'openrouter-no-endpoints-tool-use',
    title: 'OpenRouter: No Endpoints Found That Support Tool Use',
    description:
        'What OpenRouter’s 404 "No endpoints found that support tool use" means, how to pick a free model that works with coding agents, and two causes people miss.',
    h1: 'OpenRouter says "No endpoints found that support tool use"',
    dek: 'Your key works. The model you picked cannot use tools, and a coding agent is nothing but tools. Choose another model and it goes away.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**The fix is to change the model.** Coding agents ask a model to read files and run commands through "tools". When none of the servers behind a model accept tools, OpenRouter [answers with a 404](${OPENROUTER_TOOLS}) saying that no endpoints support tool use. Nothing is wrong with your key or your account.`,
        ),
        h2('Free models that do support tools'),
        p('This list is read from OpenRouter itself and holds only free models that accept tools:'),
        { type: 'free-models' },
        p('**The quickest fix of all:** set the model to `openrouter/free`. That is [OpenRouter’s own chooser](https://openrouter.ai/docs/guides/routing/routers/free-router). It picks a free model for each request, and only from those that support what the request needs, tools included. The price is that you do not know which model will answer.'),
        h2('How to check any model yourself'),
        ol([
            'Open the model’s page on OpenRouter.',
            'Look for **tools** in its supported parameters. If it is not there, an agent cannot use the model.',
            'Copy the full ID, with `:free` at the end if you want the free version. The free and the paid version of a model can differ.',
        ]),
        h2('The message says: Try disabling "browser_back"'),
        p(
            'This sends people the wrong way. The name in quotes is just one of the tools your program sent. In [this report](https://github.com/NousResearch/hermes-agent/issues/8270) it was `browser_back`; in yours it may be something else. Removing that one tool changes nothing, because the model accepts none of them.',
        ),
        h2('Two causes people miss'),
        ul([
            '**Your own settings hide the servers that would work.** If you block providers, or allow only some, in your OpenRouter settings, a model that supports tools can still have no server left for you. Clear those lists and try again.',
            '**The model changed.** Free versions come and go. One that worked last week may have lost its only server with tools.',
        ]),
        h2('Similar errors, different meaning'),
        table(
            ['Message', 'Meaning', 'Fix'],
            [
                ['No endpoints found that support tool use', 'The model cannot use tools', 'Choose a model from the list above'],
                ['No endpoints found matching your data policy', 'Your privacy settings rule out every server', 'Review the privacy settings on OpenRouter'],
                ['429', 'You reached the free limit', '[See the free limits](/free-ai-api-limits), or use another key'],
                ['The agent replies but never edits a file', 'The model ignored the tools without an error', 'Choose a model from the list above'],
            ],
        ),
        h2('Not having to think about it'),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) starts with that chooser when you add an OpenRouter key, and moves to another model or key if one stops working. You can also start from [free OpenRouter models for coding](/openrouter-free-models-for-coding), which has the setup for other tools.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is something wrong with my OpenRouter key?', a: 'No. A wrong key gives a 401. This 404 is about the model, not about you.' },
        { q: 'Which free OpenRouter models support tool use?', a: 'The list on this page is read from OpenRouter and shows only free models that accept tools. It changes often, so use it instead of an old article.' },
        { q: 'Can I switch tools off instead?', a: 'In a plain chat, yes. In a coding agent, no: without tools it cannot read or change your files.' },
        { q: 'Does it happen in n8n too?', a: 'Yes, for the same reason. An n8n AI Agent step sends tools, so it needs a model that supports them.' },
    ],
};

export const UNDERSTAND_REPO: Article = {
    slug: 'understand-any-github-repo',
    title: 'How to Understand Any GitHub Repo, Step by Step',
    description:
        'A six-step way to understand someone else’s GitHub repository, worked through on a real 188-file project: what to open first, what to skip, and when to stop.',
    h1: 'How to understand a GitHub repository you did not write',
    dek: 'You do not read a codebase from the top. You ask it six questions. Here they are, with the real answers from a real 188-file project.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Do not start by reading code. Start by following one action from beginning to end.** Pick something a user does, such as "create a post", find where it starts, and follow it to the database. One complete path teaches you more than twenty files read in order. It takes about half an hour.',
        ),
        p('To keep this honest we did every step on [shadcn-ui/taxonomy](https://github.com/shadcn-ui/taxonomy), a public Next.js app with 188 files that we did not write. The answers below are what we found.'),
        h2('1. What is it for?'),
        p('Read the first screen of the README, then stop. Open the live site if there is one and click around for two minutes. You are looking for the **nouns**: the things the app is about.'),
        p('In our example: users, posts, a dashboard, an editor and billing. All five turn up again as folder names.'),
        h2('2. What is it made of?'),
        p('Open the file that lists the dependencies: `package.json`, `requirements.txt`, `go.mod` or `pom.xml`. Look at two things only.'),
        ul([
            '**The scripts** tell you how it runs. Here, `dev` starts two things at once: the website and a tool that turns written articles into pages.',
            '**The big names** tell you the design. Here `next`, `@prisma/client`, `next-auth` and `postmark` mean a website, a database, sign-in and email.',
        ]),
        h2('3. Which folders matter?'),
        p('Count the files in each folder. Large does not mean important.'),
        table(
            ['Folder', 'Files', 'What it holds', 'Read now?'],
            [
                ['`components`', '67', 'Buttons, forms and menus', 'No. Look things up when you need them'],
                ['`app`', '36', 'Pages and server routes', '**Yes**, the names'],
                ['`content`', '15', 'Written articles', 'No'],
                ['`lib`', '12', 'Sign-in, database, payments', '**Yes**, all of it'],
                ['`prisma`', '4', 'The shape of the data', '**Yes**, first'],
            ],
        ),
        p('Twelve files in `lib` explain more than 67 in `components`. In most projects the small folder with the plain name is the heart.'),
        h2('4. Follow one action from start to end'),
        p('We chose "create a post". Search the project for the word and look for a server route. It is `app/api/posts/route.ts`, about 90 lines, and it reads like a story:'),
        ol([
            'Is the person signed in? If not, stop.',
            'Which plan are they on?',
            'On the free plan with 3 posts already? Stop, with the message "Requires Pro Plan".',
            'Is the title valid?',
            'Save the post and send back its ID.',
        ]),
        p('In one file we met sign-in, billing, a business rule and the database. The README does not mention the rule of three posts. This is why you follow an action.'),
        h2('5. What does everything lean on?'),
        p('Find the files that many others import. If you change one of these, a lot moves. Search for the import path and count the results. In this project 66 files use `lib/utils`, 11 use `lib/auth` and 8 use `lib/db`. The first is only small helpers. The other two are sign-in and the database, so treat those with care.'),
        h2('6. What changes most?'),
        p('Git knows where the work happens. This prints the files changed most often:'),
        p('`git log --name-only --format= | sort | uniq -c | sort -rn | head`'),
        p('Here, after the package list and the README, it is the home page, the dashboard page and the editor page. Those are the places where someone will next ask you for a change.'),
        h2('When you get stuck'),
        ul([
            '**Run it and break it.** Change one word on a page and see where it appears. Git will undo it.',
            '**Read a test.** A test is a small example of how the code is meant to be used.',
            '**Ask small questions.** "What calls this function?" has an answer. "Explain this repo" gives you a brochure.',
            '**Look up the pattern.** If the folders are called domain, application and infrastructure, or models, views and controllers, search for that name. The pattern has a manual, even if the project does not.',
        ]),
        h2('Do steps 2, 3 and 5 in a few seconds'),
        p(
            'Paste a public repository into the box on [our home page](/). It is free and needs no account. It reads the project without running it, and shows the stack, the layers, and which files a change would reach. More about it: [chat with any GitHub repo](/chat-with-github-repo). Step 4 is still worth doing yourself. That is where the understanding happens.',
        ),
    ],
    faq: [
        { q: 'Where do I start reading a large codebase?', a: 'With one user action, not one file. Find where it starts, follow it to where the data is saved, and note each file you pass through.' },
        { q: 'How long does it take to understand a repository?', a: 'With this method, about half an hour to know your way around a small app. Knowing it well takes weeks of making changes, and that is normal.' },
        { q: 'What if there is no README?', a: 'Use the dependency file and the folder names. They cannot be out of date in the way a README can, because the project would not run.' },
        { q: 'Can AI explain a GitHub repo to me?', a: 'Yes, if you ask narrow questions and check the files it names. Prefer tools that show the file and line for each answer.' },
    ],
};

export const FIREBASE_STUDIO_END: Article = {
    slug: 'firebase-studio-shutdown-vs-code',
    title: 'Firebase Studio Is Closing: Move Your App to VS Code',
    description:
        'Firebase Studio shuts down on 22 March 2027 and deletes what is left. What to save now, where Google wants you to go, and how to move your app to VS Code.',
    h1: 'Firebase Studio is closing. How to save your app',
    dek: 'On 22 March 2027 every workspace still there is deleted for good. Your database is safe. Your code is not, until you take it out.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**Take your code out before 22 March 2027.** On that day [Google shuts Firebase Studio down](${FIREBASE_END}) and permanently deletes everything left in it. Firestore, Authentication and App Hosting keep working; only the place where you edited the code is closing.`,
        ),
        h2('The dates'),
        table(
            ['Date', 'What happens'],
            [
                ['19 March 2026', 'Google announces the end'],
                ['22 June 2026', 'No new workspaces and no new sign-ups'],
                ['**22 March 2027**', 'Closed. Remaining workspaces are deleted and cannot be recovered'],
            ],
        ),
        h2('What is safe, and what is not'),
        table(
            ['', 'After 22 March 2027'],
            [
                ['Your data in Firestore', 'Safe'],
                ['Your users in Firebase Authentication', 'Safe'],
                ['A live site on App Hosting', 'Keeps running'],
                ['Code that exists only in the workspace', '**Deleted**'],
                ['Values in the workspace’s `.env` file', '**Deleted**'],
            ],
        ),
        h2('Where should you go?'),
        table(
            ['You', 'Go to'],
            [
                ['Built the app by chatting and want to stay in the browser', 'Google AI Studio. The workspace has a **Move now** button'],
                ['Mostly edited code', 'Google Antigravity, which Google suggests, or VS Code'],
                ['Want an ordinary project that depends on no single tool', 'VS Code. The steps are below'],
            ],
        ),
        h2('Move it to VS Code'),
        ol([
            'In Firebase Studio, open your workspace, click **Move now** at the top and choose **Zip and Download**. Extract the ZIP on your computer.',
            'Check that your `.env` file came with it. If not, copy its contents from the workspace. The app does not work without those values.',
            'Install [Node.js](https://nodejs.org) and [VS Code](https://code.visualstudio.com), then open the extracted folder in VS Code.',
            'Put the project on GitHub, without the `.env` file, so that you have a second copy.',
            'For a web app, run `npm install`, then `npm run dev`, and open the address it prints.',
            'Test signing in. If Google sign-in is refused, add your new address under Authentication → Settings → Authorized domains in the Firebase console.',
        ]),
        callout('Do steps 1 and 2 today, even if you decide nothing else. They take a few minutes, and they are the only part with a deadline.'),
        p(`**Two things the ZIP does not do.** It leaves out your chat history with the assistant; Google’s [migration page](${FIREBASE_END}) shows how to save that separately. And it does not move your web address. To keep the same address, link the project to the App Hosting backend you already have, which the same page explains.`),
        h2('Keep the AI help'),
        p(
            `What you lose is the assistant. In VS Code you can add one back for free. [FreeAgentCoder](${MARKETPLACE}) reads the project, plans a change, edits the files and runs your tests, using a [free Gemini key](/free-gemini-api-key-vs-code) or another provider’s. For the other options see [how to use AI in VS Code for free](/how-to-use-ai-in-vs-code-free).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Firebase itself shutting down?', a: 'No. Only Firebase Studio, the online editor, is closing. Firestore, Authentication and App Hosting continue.' },
        { q: 'Can I still create a Firebase Studio workspace?', a: 'No. New workspaces and sign-ups ended on 22 June 2026. You can open and move the ones you already have.' },
        { q: 'What if I miss the date?', a: 'Google says the remaining data is permanently deleted and cannot be recovered. Your own copy is the only protection.' },
        { q: 'Is there a free alternative to Firebase Studio?', a: 'Google AI Studio is the closest in the browser. VS Code with a free agent extension is the closest for people who edit code.' },
    ],
};

export const FREE_LIMITS_RESET: Article = {
    slug: 'ai-coding-tools-free-limits-reset',
    title: 'AI Coding Tools: Free Limits and When They Reset',
    description:
        'Copilot, Cursor, Antigravity, Kiro, OpenCode, Kilo, Trae and Cline: what each gives you free, the day it comes back, and where to see it. Read at the source.',
    h1: 'Free limits of AI coding tools, and when they reset',
    dek: 'You ran out in the middle of something. Find your tool, see when the free allowance comes back, and what you can use until then.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        table(
            ['Tool', 'Free allowance', 'Comes back'],
            [
                ['**GitHub Copilot Free**', '2,000 completions and a small chat allowance', '1st of the month, 00:00 UTC'],
                ['**Cursor, now Grok Build**', 'Size not published', 'Weekly on new accounts, monthly on old ones'],
                ['**Google Antigravity**', 'Unlimited completions. Agent quota: size not published', 'Every week'],
                ['**Kiro**', '50 credits a month', 'Start of the month'],
                ['**OpenCode**', 'A daily number of requests, not published', 'Daily. The message shows the time'],
                ['**Kilo Code**', 'Free models that share one allowance, size not published', 'Not published. Signing in gives you your own'],
                ['**Trae**', 'Small, size not published', 'Its own pages disagree, see below'],
                ['**Cline**', 'No limit of its own with your key or a local model', 'Your provider’s limit counts'],
                ['**FreeAgentCoder** (ours)', 'No limit of its own with your free keys', 'Your providers’ limits count'],
            ],
        ),
        p('"Not published" means exactly that: the company does not say. If another site gives you a number for one of these, ask where it comes from.'),
        h2('GitHub Copilot Free'),
        p(
            `Copilot’s reset is the easiest to plan around. It is [the first day of each calendar month at 00:00 UTC](${COPILOT_BILLING}), whatever day you joined. That is 5:30 in the morning in India and the evening before in New York. What you did not use is gone. The free plan also picks the model for you.`,
        ),
        h2('Cursor, now called Grok Build'),
        p('This one depends on the age of your account, and it confuses many people. New accounts reset every week. Older ones reset once a month, counted from the day you signed up. [How to tell which one you have](/cursor-free-plan-limit-reset).'),
        h2('Google Antigravity'),
        p(
            `Free users get [a quota "refreshed weekly"](${ANTIGRAVITY_PLANS}). Google measures it by the work the agent does, not by messages, so ten small questions can cost less than one big task. To see what is left, open the model selector and choose **View Usage**. It shows a countdown to the reset.`,
        ),
        h2('Kiro'),
        p(
            `The free plan has [50 credits, renewed with each billing cycle](${KIRO_BILLING}). A simple request can cost less than one credit, a long one more than one. Unused credits do not carry over, and the free plan cannot buy extra ones.`,
        ),
        h2('OpenCode: "Free usage exceeded"'),
        p(
            `Check your version before you wait. [OpenCode’s own page about free-tier problems](${OPENCODE_FREE}) says that version 1 no longer supports the free models at all, so there the message never goes away.`,
        ),
        p('Type `opencode --version` in a terminal. If the number starts with 0 or 1, install version 2. If you already have version 2, you met the real daily limit. Wait for the time in the message, or connect a provider of your own with `/connect`.'),
        h2('Kilo Code'),
        p(
            `Kilo’s free models [share one allowance](${KILO_LIMITS}), so changing from one free model to another does not always help. Kilo does not say how big it is; many sites still quote 200 requests an hour, a number that is no longer on that page. If you are not signed in, the allowance belongs to your internet address, and you may be sharing it with everyone in your office or college. Sign in and it is counted for your account alone. Kilo also notes that some free models keep what you send, so leave private code out.`,
        ),
        h2('Trae'),
        p(
            `We could not settle this one. The [pricing page](${TRAE_PRICING}) says that for free users it is a one-time allowance that does not reset monthly. The [help pages](${TRAE_DOCS}) speak of an allowance each month. Look at the usage page in your own account before you plan around either.`,
        ),
        h2('Cline'),
        p(
            `Cline has no limit of its own when you use your own key or a local model. What is ending is the Cline account: [sign-in, credits and the free models that came with it stop on 15 January 2027](${CLINE_END}). [What to do before then](/cline-alternative-vs-code).`,
        ),
        h2('What to do until it comes back'),
        ol([
            '**Look at the exact message.** "Rate limit" often means a minute, not a month. Wait 60 seconds and try once more.',
            '**Start a new chat.** A long chat sends its whole history with every message, so it empties any allowance faster.',
            '**Keep a second tool ready.** Your project is a normal folder. Any of these tools can open it, and two free allowances last longer than one.',
            '**Get a free API key of your own.** Then the limit is the provider’s, and most of those come back every day. [Compare the free API limits](/free-ai-api-limits).',
        ]),
        p(
            `The last step is what [FreeAgentCoder](${MARKETPLACE}), our own extension, is built on. You add free keys from Gemini, Groq, NVIDIA or OpenRouter, and when one reaches its limit in the middle of a task, the next one carries on. It does not complete lines as you type, so it goes well with Copilot Free.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Which AI coding tool resets its free limit every day?', a: 'OpenCode resets its free models daily. The free API keys behind tools such as Cline and FreeAgentCoder mostly reset daily too.' },
        { q: 'When does GitHub Copilot Free reset?', a: 'On the first day of each calendar month at 00:00 UTC. The day you signed up makes no difference.' },
        { q: 'Do unused free credits carry over?', a: 'Not in Copilot, Kiro or Cursor. What you did not use is gone when the new period starts.' },
        { q: 'Why does one task use up my whole free allowance?', a: 'An agent sends a request for every step, and each one carries the conversation so far. So a big task in a long chat costs many times what one question does.' },
        { q: 'Can I open a second account to get more?', a: 'Read the terms first. Many companies do not allow it and can close both accounts. Two different tools, each with its own free plan, give you the same without that risk.' },
    ],
};

export const CONTINUE_ALTERNATIVE: Article = {
    slug: 'continue-dev-alternative-vs-code',
    title: 'Continue.dev Is Discontinued: Free VS Code Alternatives',
    description:
        'Cursor bought Continue in June 2026 and the extension gets no more fixes. What still works, and the free replacement for each thing you used it for.',
    h1: 'Continue.dev alternatives, now that it is discontinued',
    dek: 'The extension still installs and may still run. Nobody is fixing it. What to use instead depends on what you used it for: suggestions, chat, local models or whole tasks.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**No single tool replaces all of Continue, but each part has a free replacement.** For local models, use **Cline**. For suggestions as you type, use **llama.vscode** or **GitHub Copilot Free**. For whole tasks on free API keys, use **FreeAgentCoder**, which we make.`,
        ),
        h2('What happened to Continue'),
        p(
            `[Continue’s own page](https://continue.dev) says it was acquired by Cursor. Its [GitHub page](${CONTINUE}) says the project "is no longer actively maintained and is read-only for all users", and calls version 2.0.0 the final release. One of its makers [confirmed it in June 2026](https://github.com/continuedev/continue/issues/12629), when a user asked if the project was over.`,
        ),
        p('Cursor itself was renamed Grok Build in November 2026, so you may see that name too.'),
        h2('Can you keep using it?'),
        p('Yes, for now. It is still in the VS Code Marketplace, and the code is open for anyone to copy and carry on. These are the things to expect:'),
        ul([
            '**With a local model or your own key,** it can go on working, because it talks to the model directly.',
            '**When a provider changes something,** there is no update to follow it. A model that is new next month may not work.',
            '**If a security problem is found,** the original team has said it is no longer maintaining the project.',
            '**Signing in is gone.** The final version removed it, so use the settings file on your own computer.',
        ]),
        h2('Choose by what you used Continue for'),
        table(
            ['You used it for', 'Free replacement', 'What to know'],
            [
                ['Local models (Ollama, LM Studio)', `[Cline](${CLINE_LOCAL})`, 'It is made for whole tasks. Its guide asks for 16 GB of memory or more'],
                ['Suggestions as you type, on your own computer', `[llama.vscode](${LLAMA_VSCODE})`, 'From the makers of llama.cpp. Has settings for small graphics cards too'],
                ['Suggestions as you type, nothing to set up', 'GitHub Copilot Free', '2,000 a month, and your code goes to GitHub’s service'],
                ['Chat and whole tasks with your own API key', 'FreeAgentCoder or Cline', 'FreeAgentCoder moves to your next key when one runs out. It does not run local models'],
            ],
        ),
        p('Two of these can live side by side: one for suggestions as you type, one for whole tasks. Two agents working on the same project at once is not a good idea.'),
        h2('Take your settings with you'),
        ol([
            `**Find your settings file.** It is called [config.yaml](${CONTINUE_CONFIG}), in the \`.continue\` folder of your home folder. On Windows that is \`%USERPROFILE%\\.continue\`. Older versions have a \`config.json\` there.`,
            '**Note the models and addresses.** Another tool cannot read the file, but it asks for the same three things: the provider, the model’s name and the key.',
            '**Copy your rules.** They are plain text files in \`.continue/rules\` inside each project. Paste the ones you still want into the new tool’s own rules file.',
            '**Keep the keys private.** The file may hold them in plain text. Do not put it in a public project or paste it into a chat.',
            '**Remove Continue last,** after the new tool has done one small job you know the answer to.',
        ]),
        h2('Moving to FreeAgentCoder'),
        p(
            `It fits if you liked that Continue was open and used your own keys, and you want it to finish whole tasks: plan, edit several files, run the checks, and show you each change. Install it from the [VS Code Marketplace](${MARKETPLACE}) and try it before you add a key. After that, use [free keys](/free-ai-api-keys-for-coding) from Gemini, Groq, NVIDIA or OpenRouter. It has no suggestions as you type and no local models, so if those were the reason you chose Continue, pick another row of the table.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Continue.dev shut down?', a: 'The project has ended. Cursor acquired it, and its GitHub page says it is no longer maintained and read-only. The last version can still be installed.' },
        { q: 'Is Continue.dev still free?', a: 'The extension is, and its code is open source under Apache 2.0. It gets no updates from its makers.' },
        { q: 'What is the best Continue alternative for Ollama?', a: 'Cline works with Ollama and LM Studio for whole tasks. For suggestions as you type from a local model, look at llama.vscode.' },
        { q: 'Why does Continue’s autocomplete no longer work?', a: 'Check that the model’s name and address in config.yaml are still right, and that the key still works. If the provider has changed how its service is called, no update to Continue will follow.' },
        { q: 'Did my Continue settings go to Cursor?', a: 'The settings file is on your own computer, in the .continue folder. We found nothing on Continue’s pages about moving settings to another tool.' },
    ],
};

export const REAL_QUESTION_ARTICLES: Article[] = [
    FREE_LIMITS_RESET,
    CODE_ASSIST_ALTERNATIVE,
    NVIDIA_429_SLOW,
    GROQ_VSCODE,
    MULTIPLE_GEMINI_KEYS,
    AI_STUDIO_LOCALLY,
    GEMINI_503,
    CURSOR_RESET,
    OPENROUTER_TOOL_USE,
    UNDERSTAND_REPO,
    FIREBASE_STUDIO_END,
    CONTINUE_ALTERNATIVE,
];
