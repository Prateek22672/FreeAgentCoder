/**
 * Guides for the exact words of an error, and for two questions people type before they start (25 December 2026, evening).
 * A small site can be found for the exact words of a message long before it is found for a broad word, so each of these
 * opens with the message itself. The rules of errors-and-keys.ts apply: the answer first, then pictures, then the detail,
 * and every outside fact is linked to the page it was read on.
 */
import { MARKETPLACE, OURS, art, h2, ol, p, table, ul } from './blocks';
import type { Article } from './existing';

const READ_ON = '2026-12-25';

const ROUTER_ERRORS = 'https://openrouter.ai/docs/api/reference/errors-and-debugging';
const ROUTER_PRIVACY = 'https://openrouter.ai/settings/privacy';
const ROUTER_FAQ = 'https://openrouter.ai/docs/faq';
const ROUTER_KEYS = 'https://openrouter.ai/settings/keys';
const POLICY_CHECKED = 'https://useagent.org/blog/openrouter-no-endpoints-found-data-policy';
const GEMINI_TROUBLE = 'https://ai.google.dev/gemini-api/docs/troubleshooting';
const GEMINI_ERRORS = 'https://ai.google.dev/gemini-api/docs/api-errors';
const GEMINI_KEYS = 'https://aistudio.google.com/api-keys';
const OLLAMA_CONTEXT = 'https://docs.ollama.com/context-length';
const PS_POLICIES = 'https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.core/about/about_execution_policies';
const NODE_ERRORS = 'https://nodejs.org/api/errors.html#common-system-errors';
const VITE_SERVER = 'https://vite.dev/config/server-options';
const KILO_FREE_USE = 'https://kilo.ai/docs/getting-started/using-kilo-for-free';
const KILO_LIMITS = 'https://kilo.ai/docs/gateway/usage-and-billing';
const KILO_PRICES = 'https://kilo.ai/pricing';
const model = (name: string) => `https://ollama.com/library/${name}`;

export const ROUTER_POLICY: Article = {
    slug: 'openrouter-no-endpoints-matching-data-policy',
    title: 'OpenRouter "No endpoints found matching your data policy"',
    description:
        'OpenRouter 404 "No endpoints found matching your data policy" means a privacy setting blocks every provider of that model. The switch to change, and what it means.',
    h1: 'OpenRouter: "No endpoints found matching your data policy"',
    dek: 'The model is there and your key works. One privacy switch is off, and it rules out every company that runs this model.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**Open [your OpenRouter privacy settings](${ROUTER_PRIVACY}) and allow the free endpoints that may use your prompts.** Then send the same message again. If you do not want to allow that, choose another model. Trying again without a change gives the same error every time.`,
        ),
        art({
            kind: 'message',
            from: 'OpenRouter · error 404',
            lines: [
                { text: 'No endpoints found', note: 'Nobody is left who may run this model for you. It does not mean the model is gone.' },
                { text: 'matching your data policy', note: 'Your own privacy settings ruled them out, not your key and not your limit.' },
                { text: '(Free model publication)', note: 'Which switch it is. This one is about free models.' },
            ],
        }),
        h2('How to fix it in one minute'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'browser', url: 'openrouter.ai/settings/privacy', text: 'Privacy settings' }, title: 'Open the privacy page', text: 'Sign in with the account that made the key.' },
                { screen: { type: 'menu', items: ['Paid endpoints that may train', 'Free endpoints that may train', 'Free endpoints that may publish'], pick: 1 }, title: 'Allow the free endpoints', text: 'Paid and free models have separate switches.' },
                { screen: { type: 'chat', you: 'Send the same message again', it: 'It answers now' }, title: 'Try again', text: 'You do not need a new key.' },
            ],
        }),
        p('The exact names of the switches change from time to time. Look for the words **free** and **train** or **publish**.'),
        h2('What do I agree to?'),
        p(
            'Many free models are free because the company behind them may keep your prompts and learn from them. That is a fair trade for a practice project. It is not fine for passwords, client work, or anything you signed a contract about.',
        ),
        art({
            kind: 'choose',
            ask: 'What are you sending?',
            ways: [
                { when: 'A practice or public project', go: 'Allow the free endpoints' },
                { when: 'Work that is private', go: 'Leave it off, and use another provider' },
                { when: 'Nothing may leave my computer', go: 'Use a local model with Ollama' },
            ],
        }),
        h2('I allowed it and still get the error'),
        ul([
            '**Zero data retention is on.** With "ZDR" switched on, almost every free model is ruled out. On 5 December 2026 [one developer counted](' + POLICY_CHECKED + ') that only 1 of 12 free models was left.',
            '**It is another account.** The setting belongs to the account that made the key. Check which one you are signed in to.',
            '**A team rule blocks it.** If the message says "guardrail", the owner of the team has to change it.',
            '**Your tool asks for it.** Some tools send `data_collection: "deny"` or `zdr: true` with each request. Remove that for this model.',
        ]),
        h2('It says "tool use" instead'),
        p('Then it is a different problem with the same beginning: the model cannot use tools, and no setting changes that. [Pick a model that can](/openrouter-no-endpoints-tool-use).'),
        h2('In VS Code'),
        p(
            `The fix is the same in Cline, Kilo Code, OpenCode or [FreeAgentCoder](${MARKETPLACE}), because the setting lives at OpenRouter and not in the tool. If you would rather not allow it, add a free [Groq](/free-groq-api-key) or [Gemini](/free-gemini-api-key-vs-code) key and use that one. Read their terms too: free plans often come with the same trade.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is my OpenRouter key broken?', a: 'No. A broken key gives error 401. This is error 404 with a reason in it: your privacy settings leave no provider for that model.' },
        { q: 'Do I have to let them train on my prompts?', a: 'Only if you want that free model. You can leave the switch off and choose a model or a provider that does not ask for it, or run a model on your own computer with Ollama.' },
        { q: 'Why did it work yesterday?', a: 'The company that runs the model may have changed its own rules, or you may be signed in to another account. OpenRouter applies the new rules at once.' },
        { q: 'Does waiting help?', a: 'No. It is a setting, not a limit. The answer stays the same until the setting or the model changes.' },
    ],
};

export const ROUTER_CODES: Article = {
    slug: 'openrouter-error-codes',
    title: 'OpenRouter Error Codes: 401, 402, 404, 429, 502 Fixed',
    description:
        'Every OpenRouter error code in plain words: 401 User not found, 402 insufficient credits, 403, 404, 408, 429, 502 and 503. What each one means and the quick fix.',
    h1: 'OpenRouter error codes, and what to do about each one',
    dek: 'Find your number. Half of them are about your key or your settings. The other half are about the model, and changing it takes ten seconds.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Numbers that start with 4 are usually yours to fix: the key, the settings or a limit. Numbers that start with 5 are theirs: change the model or try again.** Here is each one.',
        ),
        table(
            ['Code', 'What it means', 'What to do now'],
            [
                ['**400**', 'Something in the request is wrong', 'Check the model name. Start a new chat'],
                ['**401**', 'The key is wrong, deleted or switched off', 'Make a new key and paste it again'],
                ['**402**', 'This model needs credits', 'Choose a model that ends in `:free`'],
                ['**403**', 'Not allowed: a rule or a filter stopped it', 'Read the message. It names the rule'],
                ['**404**', 'Nobody can run this model for you', 'See the two kinds below'],
                ['**408**', 'It took too long', 'Send less, or try again'],
                ['**429**', 'Too many requests', 'See the two kinds below'],
                ['**502**', 'The model is down', 'Choose another model'],
                ['**503**', 'No provider is free right now', 'Choose another model, or wait'],
            ],
        ),
        p(`The meanings are from OpenRouter’s own [list of errors](${ROUTER_ERRORS}).`),
        h2('401 "User not found" or "No auth credentials found"'),
        art({
            kind: 'message',
            from: 'OpenRouter · error 401',
            lines: [
                { text: 'User not found.', note: 'A key was sent, but it belongs to no account. It was deleted, or a part is missing.' },
                { text: 'No auth credentials found', note: 'No key was sent at all. The tool has not saved it.' },
            ],
        }),
        ol([
            `Open [your keys](${ROUTER_KEYS}) and make a new one. OpenRouter shows a key only once.`,
            'Copy all of it. It starts with `sk-or-v1-`. A space at the end is enough to break it.',
            'Paste it in the place for **OpenRouter**, not the one for OpenAI. Both start with `sk-`.',
        ]),
        h2('402: do I have to pay?'),
        p(
            `No. It means the model you chose is not one of the free ones. Pick a model whose name ends in \`:free\`. Without credits you get [50 free requests a day](${ROUTER_FAQ}) in total, for all free models together. [These free models can code](/openrouter-free-models-for-coding).`,
        ),
        h2('404: which of the two do you have?'),
        art({
            kind: 'choose',
            ask: 'What comes after "No endpoints found"?',
            ways: [
                { when: '"…that support tool use"', go: 'The model cannot work as an agent. Choose another' },
                { when: '"…matching your data policy"', go: 'A privacy switch is off. Change it, or the model' },
            ],
        }),
        p('Each has a page of its own: [tool use](/openrouter-no-endpoints-tool-use) and [data policy](/openrouter-no-endpoints-matching-data-policy).'),
        h2('429: is it you or them?'),
        p(
            '"Provider returned error" means the company behind the model is busy, so change the model. "free-models-per-day" means your own 50 are used up, and they start again at midnight UTC. [How to tell, with pictures](/openrouter-429-provider-returned-error).',
        ),
        h2('It says 200, but there is an error'),
        p(
            'That can happen. OpenRouter answers 200 as soon as a model accepts the request. If the model then breaks off, the error comes inside the answer. If you write your own code, look for an `error` field even when the status is 200.',
        ),
        h2('When it stops in the middle of a task'),
        art({
            kind: 'chain',
            nodes: [
                { name: 'OpenRouter', state: 'busy', note: '429, 502 or 503' },
                { name: 'Gemini', state: 'ok', note: 'Takes the next step' },
                { name: 'Groq', state: 'ok', note: 'Waits as the next one' },
            ],
        }),
        p(`[FreeAgentCoder](${MARKETPLACE}) does this in VS Code when you add more than one free key: the task moves on and carries on from the same step.`),
        OURS,
    ],
    faq: [
        { q: 'What does "User not found" mean on OpenRouter?', a: 'It is error 401. The key you sent belongs to no account, because it was deleted or not copied whole. Make a new key and paste all of it.' },
        { q: 'Why do I get 402 on a free account?', a: 'The model you chose is a paid one. Choose a model that ends in :free. If your balance is below zero, free models can answer 402 too.' },
        { q: 'Which OpenRouter errors should my code try again?', a: '408, 429, 502 and 503, with a longer wait each time. If the answer has a Retry-After header, wait that many seconds. Do not repeat 400, 401, 403 or 404: the answer will be the same.' },
        { q: 'How many free requests does OpenRouter give?', a: '50 a day for all free models together on an account without credits, by its own FAQ, read on 25 December 2026.' },
    ],
};

export const GEMINI_403: Article = {
    slug: 'gemini-api-403-permission-denied',
    title: 'Gemini API 403 PERMISSION_DENIED: 4 Causes and Fixes',
    description:
        'Gemini API error 403 PERMISSION_DENIED: "Your project has been denied access", a leaked key, or no free tier. How to tell which one you have and what works.',
    h1: 'Gemini API error 403 PERMISSION_DENIED: which of the four is it?',
    dek: 'Trying again never helps with a 403. The words after the number tell you if you need a new key, a new project, or another provider.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**403 means Google knows who you are and says no.** If the message says your key was **reported as leaked**, make a new key. If it says your **project has been denied access**, a new key in the same project will not help, because Google decides this for the whole project.',
        ),
        art({
            kind: 'message',
            from: 'Gemini API · error 403',
            lines: [
                { text: 'PERMISSION_DENIED', note: 'The same word for all four causes. Read on.' },
                { text: 'Your API key was reported as leaked. Please use another API key.', note: 'Somebody could see the key in public. Google switched it off.' },
                { text: 'Your project has been denied access.', note: 'The project, not the key. A new key in it is refused as well.' },
            ],
        }),
        h2('Which one do I have?'),
        table(
            ['What you see', 'The cause', 'What works'],
            [
                ['"reported as leaked"', 'The key was public', 'A new key, kept out of your code'],
                ['"denied access", and AI Studio says **Restricted**', 'The project was stopped', 'Check your email and the project page'],
                ['AI Studio says **Free tier unavailable**', 'This project gets no free use', 'Another free provider'],
                ['AI Studio says **Payment needed**', 'An old bill is open on the project', 'Settle it, or use a project without billing'],
            ],
        ),
        p(`These are the states Google lists in its [troubleshooting guide](${GEMINI_TROUBLE}). You see yours beside the project in [AI Studio](${GEMINI_KEYS}).`),
        h2('The key was leaked: a new one in two minutes'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'browser', url: 'aistudio.google.com/api-keys', text: 'API keys' }, title: 'Open your keys', text: 'The blocked key is marked there.' },
                { screen: { type: 'button', label: 'Create API key' }, title: 'Make a new key', text: 'Then delete the old one.' },
                { screen: { type: 'files', names: ['.env', '.gitignore', 'index.js'], pick: 0 }, title: 'Keep it in .env', text: 'And write .env into .gitignore, so it never goes to GitHub.' },
            ],
        }),
        p('Do you want to know how it got out? [What to do when an API key leaks](/api-key-leaked).'),
        h2('My project has no free tier'),
        p(
            `Google says that not every project or account may use the free tier, and that a new key in the same project does not change it. Do not open a second account to get around it, because that can cost you both. Use a free key from another company: [Groq](/free-groq-api-key), [OpenRouter](/openrouter-free-models-for-coding) or [NVIDIA](/nvidia-nim-vs-code).`,
        ),
        h2('403, 401, 400 and 429 are not the same'),
        table(
            ['Code', 'In one line'],
            [
                ['400', 'The request or the key is written wrong'],
                ['401', 'The key is missing, wrong or too old'],
                ['403', 'The key is real, but not allowed'],
                ['429', 'Allowed, but too many. [How to fix 429](/gemini-api-429-resource-exhausted)'],
                ['503', 'Google is overloaded. [What to do about 503](/gemini-api-503-overloaded)'],
            ],
        ),
        p(`From Google’s [list of API errors](${GEMINI_ERRORS}).`),
        p(
            `If you code in VS Code, [FreeAgentCoder](${MARKETPLACE}) keeps your keys in VS Code’s own secret storage, not in your project, so they cannot be pushed to GitHub with your files.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Will a new API key fix error 403?', a: 'Only when the message says the key was reported as leaked, or the key was limited to something else. When the project itself is restricted, every key in it is refused.' },
        { q: 'Is 403 a limit that comes back tomorrow?', a: 'No. That is 429. A 403 stays until the key, the project or its settings change.' },
        { q: 'Why was my key reported as leaked? I never shared it.', a: 'The usual ways are a commit to a public GitHub repository, a key inside the code of a web page, or a pasted log. Google looks for keys in public places and switches them off.' },
        { q: 'Does Google charge me for a leaked key?', a: 'Without billing on the project there is nothing to charge. With billing on, check the usage page at once and contact Google’s billing support.' },
    ],
};

export const OLLAMA_PICK: Article = {
    slug: 'best-ollama-model-for-coding',
    title: 'Best Ollama Model for Coding on 8 GB, 16 GB and 24 GB',
    description:
        'Which Ollama model to download for coding on 8 GB, 16 GB or 24 GB: real download sizes, which ones can work as an agent, and the setting most people miss.',
    h1: 'The best Ollama model for coding, by how much memory you have',
    dek: 'The model has to fit in your memory with room to spare. Find your row, copy one command, and change one setting.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**With 8 GB, take `qwen3.5:9b`. With 16 GB, take `gpt-oss:20b`. With 24 GB or more, take `qwen3-coder:30b` or `devstral-small-2`.** The number that counts is the memory of your graphics card. On a Mac with an M chip, it is the memory of the whole computer.',
        ),
        art({
            kind: 'bars',
            title: 'What you download, in gigabytes',
            bars: [
                { name: 'qwen2.5-coder:7b', share: 24, value: '4.7 GB' },
                { name: 'qwen3.5:9b', share: 34, value: '6.6 GB' },
                { name: 'gpt-oss:20b', share: 72, value: '14 GB' },
                { name: 'devstral-small-2', share: 77, value: '15 GB' },
                { name: 'qwen3-coder:30b', share: 97, value: '19 GB' },
            ],
        }),
        h2('Which one is mine?'),
        table(
            ['Your memory', 'Model', 'Command', 'Good for'],
            [
                ['8 GB', `[Qwen 3.5](${model('qwen3.5')})`, '`ollama run qwen3.5:9b`', 'Questions, small changes'],
                ['8 GB, for speed', `[Qwen 2.5 Coder](${model('qwen2.5-coder')})`, '`ollama run qwen2.5-coder:7b`', 'Finishing a line, short code'],
                ['16 GB', `[gpt-oss](${model('gpt-oss')})`, '`ollama run gpt-oss:20b`', 'Quick, and it can work as an agent'],
                ['24 GB', `[Devstral Small 2](${model('devstral-small-2')})`, '`ollama run devstral-small-2`', 'Agents that edit several files'],
                ['24 GB or more', `[Qwen3 Coder](${model('qwen3-coder')})`, '`ollama run qwen3-coder:30b`', 'Longer coding tasks'],
            ],
        ),
        p('The sizes are from each model’s own page at Ollama on 25 December 2026. We have not measured these models against each other ourselves. The advice is by size and by what each one says it can do.'),
        h2('The setting most people miss'),
        p(
            `Ollama gives a model very little room to remember when the graphics card is small. Its [own page](${OLLAMA_CONTEXT}) says **4k** below 24 GB, and also says that coding tools need **at least 64,000**. With 4k the model forgets your question while it reads your first file.`,
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'field', label: 'Context length', value: '64k' }, title: 'Open Ollama’s settings', text: 'Move the slider for context length up.' },
                { screen: { type: 'terminal', lines: ['ollama run gpt-oss:20b'] }, title: 'Start the model', text: 'The first time, it downloads.' },
                { screen: { type: 'terminal', lines: ['ollama ps', '100% GPU'] }, title: 'Check that it fits', text: 'If you see CPU here too, it is too big. Go down a little.' },
            ],
        }),
        p('More room needs more memory. If 64k does not fit, try 32k and give the model one small task at a time.'),
        h2('Can it work as an agent?'),
        p(
            'An agent needs a model that can use tools: read a file, change it, run a test. On Ollama such models carry the label **tools**. All five above have it. Small ones still lose their way in a long task, so ask for one change at a time.',
        ),
        art({
            kind: 'sides',
            sides: [
                { title: 'A local model is good for', tone: 'good', items: ['Code that must stay on your computer', 'Working without internet', 'No daily limit'] },
                { title: 'A free online model is better for', tone: 'plain', items: ['Building a whole app', 'A laptop without a graphics card', 'Long tasks over many files'] },
            ],
        }),
        h2('Use it inside VS Code'),
        p(
            `[Set up an Ollama agent in VS Code](/ollama-vs-code-agent) shows each step. [FreeAgentCoder](${MARKETPLACE}) can use a model from Ollama, and also free online ones when a task is too big for your computer.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Can I run a coding model with 8 GB of RAM and no graphics card?', a: 'Yes, but slowly. Take a small one such as qwen3.5:4b or qwen2.5-coder:3b and use it for questions and short code. For building something, a free online model is much faster.' },
        { q: 'Which Ollama model is best for 16 GB?', a: 'gpt-oss:20b is a 14 GB download, so it fits on a 16 GB card, but with little room left. Raise the context length step by step and watch ollama ps.' },
        { q: 'Why does the model forget what I asked?', a: 'The context length is too small. Ollama starts at 4k when the graphics card has less than 24 GB. Raise it in the settings of the Ollama app.' },
        { q: 'Is Ollama free?', a: 'Running a model on your own computer is free and has no daily limit. Ollama also offers models in its cloud, and those have limits of their own.' },
    ],
};

export const NPM_SCRIPTS: Article = {
    slug: 'npm-ps1-cannot-be-loaded-running-scripts-disabled',
    title: 'npm.ps1 Cannot Be Loaded in VS Code: The One-Line Fix',
    description:
        'npm.ps1 cannot be loaded because running scripts is disabled on this system: one line fixes it in VS Code on Windows, without administrator rights. Is it safe?',
    h1: '"npm.ps1 cannot be loaded because running scripts is disabled on this system"',
    dek: 'Node and npm are installed and fine. Windows PowerShell refuses to run any script until you allow it once.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p('**Type this in the VS Code terminal and press Enter.** Then run your npm command again. You do not need to be an administrator.'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['Set-ExecutionPolicy', '-Scope CurrentUser', 'RemoteSigned'] }, title: 'Allow it once', text: 'All on one line. It is written out below to copy.' },
                { screen: { type: 'terminal', lines: ['Y'] }, title: 'Say yes if it asks', text: 'Type Y and press Enter.' },
                { screen: { type: 'terminal', lines: ['npm -v', '11.6.0'] }, title: 'Try npm', text: 'A number means it works.' },
            ],
        }),
        p('To copy: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`'),
        h2('What the message says'),
        art({
            kind: 'message',
            from: 'PowerShell in the VS Code terminal',
            lines: [
                { text: 'npm : File C:\\Program Files\\nodejs\\npm.ps1 cannot be loaded', note: 'npm was found, so it is installed. PowerShell will not open its script.' },
                { text: 'because running scripts is disabled on this system.', note: 'A Windows setting. It is the same for npx, yarn, pnpm and tsc.' },
                { text: 'PSSecurityException, UnauthorizedAccess', note: 'It sounds serious. It is only that setting.' },
            ],
        }),
        h2('Is it safe to change?'),
        p(
            `Yes, for you alone and in this way. \`RemoteSigned\` lets scripts on your own computer run, and still asks for a signature on scripts that came from the internet. \`CurrentUser\` changes it for your account only. Microsoft explains both [here](${PS_POLICIES}), and also says that this setting is not a security wall. Do not use \`Unrestricted\` or \`Bypass\` for everything, as some answers suggest.`,
        ),
        h2('I do not want to change it, or I may not'),
        p('On a school or work computer the setting can be locked. Then go around PowerShell:'),
        art({
            kind: 'choose',
            ask: 'Which is easiest for you?',
            ways: [
                { when: 'Just this once', go: 'Type npm.cmd instead of npm' },
                { when: 'Always, in VS Code', go: 'Use Command Prompt as your terminal' },
                { when: 'You have Git installed', go: 'Use Git Bash as your terminal' },
            ],
        }),
        ol([
            'Press `Ctrl+Shift+P` in VS Code.',
            'Type **Terminal: Select Default Profile** and press Enter.',
            'Choose **Command Prompt** or **Git Bash**.',
            'Close the old terminal with the bin icon and open a new one.',
        ]),
        h2('It says something else'),
        table(
            ['The message', 'What it means', 'What to do'],
            [
                ['"npm is not recognized"', 'Node is not installed, or VS Code was open while you installed it', 'Install Node.js, then close VS Code fully and open it again'],
                ['"Missing script: start"', 'This project has no `start`', 'Look under "scripts" in `package.json`. It is often `npm run dev`'],
                ['"Could not read package.json"', 'You are in the wrong folder', 'Open the folder that has `package.json` in it'],
                ['"EADDRINUSE"', 'The port is taken', '[Free the port](/port-3000-already-in-use)'],
            ],
        ),
        p(
            `Do you have a whole project that will not start? [How to run a GitHub project in VS Code](/run-github-project-in-vs-code) goes through it step by step. Or paste the message into [FreeAgentCoder](${MARKETPLACE}), a free agent inside VS Code, and let it find the cause.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Do I need to run VS Code as administrator?', a: 'No. With -Scope CurrentUser the change is for your own account, and that needs no administrator rights.' },
        { q: 'Why does it work in Command Prompt but not in VS Code?', a: 'Command Prompt uses npm.cmd, and the VS Code terminal on Windows starts PowerShell, which uses npm.ps1. Only PowerShell has this rule.' },
        { q: 'How do I put it back?', a: 'Type Set-ExecutionPolicy -Scope CurrentUser Undefined. That removes your own setting, and Windows uses its standard one again.' },
        { q: 'Does it happen on a Mac?', a: 'No. This rule is only on Windows.' },
    ],
};

export const PORT_USED: Article = {
    slug: 'port-3000-already-in-use',
    title: 'Port 3000 Already in Use (EADDRINUSE): Fix in VS Code',
    description:
        'EADDRINUSE: address already in use :::3000. Find what holds the port and stop it on Windows, Mac or Linux, or use another port. With commands you can copy.',
    h1: 'Port 3000 is already in use: how to free it',
    dek: 'Most of the time it is your own app, still running in a terminal you forgot. Look there first. It takes five seconds.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Look for another terminal in VS Code that is still running your app. Click it and press `Ctrl+C`.** Then start the app again. If you cannot find it, stop whatever holds the port with the commands below, or start your app on another port.',
        ),
        art({
            kind: 'message',
            from: 'Node.js in the terminal',
            lines: [
                { text: 'Error: listen EADDRINUSE', note: 'Your app wanted a port, and another program already has it.' },
                { text: 'address already in use :::3000', note: 'The number at the end is the port. It can also be 5173, 5000 or 8080.' },
            ],
        }),
        h2('Which way is quickest?'),
        art({
            kind: 'choose',
            ask: 'What do you see?',
            ways: [
                { when: 'Another terminal is still running', go: 'Click it, press Ctrl+C' },
                { when: 'No terminal, but the port is taken', go: 'Find the program and stop it' },
                { when: 'You need both at once', go: 'Start this one on another port' },
            ],
        }),
        h2('Windows: find it and stop it'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['netstat -ano |', 'findstr :3000'] }, title: 'Ask who has it', text: 'Take the line with LISTENING. The last number is the program’s id.' },
                { screen: { type: 'terminal', lines: ['tasklist /FI', '"PID eq 18244"'] }, title: 'See what it is', text: 'With your number. node.exe is your own app.' },
                { screen: { type: 'terminal', lines: ['taskkill', '/PID 18244 /F'] }, title: 'Stop it', text: 'Only when you know what it is.' },
            ],
        }),
        p('To copy, with your own number in place of 18244:'),
        ol(['`netstat -ano | findstr :3000`', '`tasklist /FI "PID eq 18244"`', '`taskkill /PID 18244 /F`']),
        h2('Mac and Linux'),
        ol(['`lsof -i :3000` shows the program. Its id is under **PID**.', '`kill 18244` stops it, with your number.', 'Still there? `kill -9 18244` stops it at once.']),
        p('On a Mac, port 5000 is often held by **AirPlay Receiver**. Switch it off in System Settings, or use another port.'),
        h2('Or use another port'),
        table(
            ['Your project', 'Start it with'],
            [
                ['Next.js', '`npm run dev -- -p 3001`'],
                ['Vite', '`npm run dev -- --port 5174`'],
                ['Create React App, on Windows', '`set PORT=3001 && npm start` in Command Prompt'],
                ['Create React App, on Mac or Linux', '`PORT=3001 npm start`'],
                ['Your own Express server', 'Use `process.env.PORT || 3000` in the code'],
            ],
        ),
        p(
            `Vite and Next.js often move to the next free port by themselves. Then the terminal says so, and your app is at the **new** address. If the browser shows an old version of your app, you are probably still looking at the old port. In Vite the setting is called [strictPort](${VITE_SERVER}).`,
        ),
        h2('Why does it keep happening?'),
        ul([
            '**You closed the terminal, not the app.** Press `Ctrl+C` first, then close it.',
            '**An AI agent started the app before.** Look for its terminal before you start another one.',
            '**VS Code was closed suddenly.** Then a program can stay behind with nobody watching it.',
        ]),
        p(`Node explains the code in its [list of system errors](${NODE_ERRORS}). In VS Code you can also paste the message into [FreeAgentCoder](${MARKETPLACE}) and let it look for the cause.`),
        OURS,
    ],
    faq: [
        { q: 'What does EADDRINUSE mean?', a: 'It is short for "error: address in use". Another program is already listening on that port, and two programs cannot share it.' },
        { q: 'Is it safe to stop the program with taskkill?', a: 'If tasklist says node.exe, it is almost always your own app or another project of yours. If it is a name you do not know, choose another port instead.' },
        { q: 'Do I have to restart my computer?', a: 'No. It would work, because it stops everything, but Ctrl+C or the three commands do the same in a few seconds.' },
        { q: 'Why is my app on port 3001 now?', a: 'Port 3000 was taken, so the tool moved to the next free one. Open the address the terminal shows.' },
    ],
};

export const LOCALHOST_REFUSED: Article = {
    slug: 'localhost-refused-to-connect',
    title: 'Localhost Refused to Connect: 5 Checks That Fix It',
    description:
        'Localhost refused to connect (ERR_CONNECTION_REFUSED): the app is not running, or it is on another port. Five quick checks for VS Code, React, Vite and Next.js.',
    h1: '"localhost refused to connect": five checks, the quickest first',
    dek: 'Your browser is fine and your internet does not matter here. Nothing is answering at that address on your own computer.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Look at the terminal in VS Code. If no app is running there, start it with `npm run dev` or `npm start`. If one is running, open the exact address it shows**, with the same number at the end. One of these two fixes it most of the time.',
        ),
        art({
            kind: 'message',
            from: 'Chrome or Edge',
            lines: [
                { text: 'This site can’t be reached', note: 'It is about your own computer, not about the internet.' },
                { text: 'localhost refused to connect.', note: 'Nobody is listening at that number.' },
                { text: 'ERR_CONNECTION_REFUSED', note: 'The same thing, as a code.' },
            ],
        }),
        h2('The five checks'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['npm run dev'] }, title: '1. Is it running?', text: 'You should see "ready" or "Local:". If you see a normal line to type in, it has stopped.' },
                { screen: { type: 'browser', url: 'localhost:5173', text: 'Not 3000' }, title: '2. Is it the right number?', text: 'Vite uses 5173. Next.js uses 3000. Copy it from the terminal.' },
                { screen: { type: 'browser', url: 'http://localhost', text: 'Not https' }, title: '3. Is it http?', text: 'Without the s. Most apps at home have no certificate.' },
                { screen: { type: 'terminal', lines: ['Error: …'] }, title: '4. Did it crash?', text: 'Scroll up. The first red line is the real problem.' },
                { screen: { type: 'browser', url: '127.0.0.1:3000', text: 'The same place' }, title: '5. Try the number', text: 'If this works and localhost does not, the app listens on one of the two only.' },
            ],
        }),
        h2('Which address does my app use?'),
        table(
            ['Made with', 'Start it', 'Open'],
            [
                ['Vite (React, Vue, Svelte)', '`npm run dev`', '`http://localhost:5173`'],
                ['Next.js', '`npm run dev`', '`http://localhost:3000`'],
                ['Create React App', '`npm start`', '`http://localhost:3000`'],
                ['Angular', '`npm start`', '`http://localhost:4200`'],
                ['Django', '`python manage.py runserver`', '`http://localhost:8000`'],
                ['Flask', '`flask run`', '`http://localhost:5000`'],
                ['One HTML file', 'Live Server in VS Code', '`http://127.0.0.1:5500`'],
            ],
        ),
        p('If a port was taken, the app moves one up, for example to 5174. The terminal always shows the real one.'),
        h2('It starts and stops at once'),
        p('Then the message in the terminal is the thing to fix, not the browser. The usual ones:'),
        ul([
            '**"running scripts is disabled"** is a Windows setting. [One line fixes it](/npm-ps1-cannot-be-loaded-running-scripts-disabled).',
            '**"EADDRINUSE"** means the port is taken. [Free it](/port-3000-already-in-use).',
            '**"Cannot find module"** means the parts are not installed. Run `npm install` in the folder with `package.json`.',
            '**"Missing script"** means this project starts with another word. Look under "scripts" in `package.json`.',
        ]),
        h2('"Refused" is not "not found" or "taking too long"'),
        art({
            kind: 'sides',
            sides: [
                { title: 'Refused to connect', tone: 'bad', items: ['Nothing is running there', 'Start the app, or fix the number'] },
                { title: '404 or "Cannot GET /"', tone: 'plain', items: ['The app is running', 'That page is not in it'] },
                { title: 'It loads for ever', tone: 'plain', items: ['The app is running, but stuck', 'Look in the terminal'] },
            ],
        }),
        h2('Did somebody send you a localhost link?'),
        p('It cannot work for you. **localhost** always means "this computer", so it opens on theirs only. They have to put the app online first, or send you the project. [How to run a project from GitHub](/run-github-project-in-vs-code).'),
        p(`In VS Code, [FreeAgentCoder](${MARKETPLACE}) can start your project, read what the terminal says and look for the cause. It is free and open source.`),
        OURS,
    ],
    faq: [
        { q: 'Does "localhost refused to connect" mean I have no internet?', a: 'No. localhost is your own computer. It works without internet, as long as your app is running.' },
        { q: 'Should I switch off my firewall?', a: 'Almost never. A firewall seldom stops your own computer from talking to itself. Check that the app is running and that the number is right first.' },
        { q: 'Why did it work before I closed VS Code?', a: 'The app ran in the VS Code terminal and stopped with it. Open the project and start it again.' },
        { q: 'Why does https://localhost not work?', a: 'Most apps answer only to http when they run at home. Type http:// in front. If the browser keeps changing it back, try a private window.' },
    ],
};

export const KILO_FREE: Article = {
    slug: 'is-kilo-code-free',
    title: 'Is Kilo Code Free? What You Get Without Paying',
    description:
        'Is Kilo Code free? The extension is, and there are three ways to use it without paying: its free models, your own key, or a local model. The limits, honestly.',
    h1: 'Is Kilo Code free? Yes, if you choose the model yourself',
    dek: 'The extension costs nothing. The models may. Here are the three ways to stay at zero, and the small setting that can use up credits quietly.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            `**Yes. Kilo Code is [free for one person](${KILO_PRICES}), and it is open source.** What can cost money is the AI model behind it. You pay nothing if you pick a model marked **(free)**, bring your own free key, or run a model on your own computer.`,
        ),
        art({
            kind: 'choose',
            ask: 'How do you want to use it for free?',
            ways: [
                { when: 'Start at once', go: 'Choose "Auto Free" in the list of models' },
                { when: 'You have a Gemini or Groq key', go: 'Add it as your own key' },
                { when: 'Code must stay at home', go: 'Connect Ollama on your computer' },
            ],
        }),
        h2('What do the free models allow?'),
        p(
            `Kilo’s [guide to free use](${KILO_FREE_USE}) says that **Auto Free** picks a free model for you, and that you can find others by typing "free" in the list. There is a limit. Older versions of its documents named 200 requests an hour. When we read [the page](${KILO_LIMITS}) on 25 December 2026 it gave no number, only that you get error 429 when you reach it.`,
        ),
        art({
            kind: 'message',
            from: 'What to know before you use Auto Free',
            lines: [
                { text: 'may route your requests to providers that log prompts and outputs', note: 'Your messages can be kept and used to improve their models.' },
                { text: 'Do not submit personal or confidential data', note: 'Kilo says so itself. Fine for practice, not for client work.' },
            ],
        }),
        h2('The setting that can use credits quietly'),
        p(
            'Kilo uses a second, small model in the background, for example to give your chats a title. By its own guide this one **uses credits unless you change it**. In VS Code open Kilo’s **Settings**, then **Models**, and set the small model to a free one too.',
        ),
        h2('Does it work without an account?'),
        p('Its free models can be used without signing in. The limit is then counted for your internet address, so in a school or an office you share it with everybody there. With an account it is counted for you alone.'),
        h2('How it compares with the others'),
        table(
            ['', 'Start without a key', 'Your own free keys', 'Local models'],
            [
                ['Kilo Code', 'Yes, with its free models', 'Yes', 'Yes'],
                ['[Cline](/is-cline-free)', 'See our page, its account is changing', 'Yes', 'Yes'],
                [`[FreeAgentCoder](${MARKETPLACE})`, 'Yes, a small daily free trial', 'Yes, and it moves to the next key when one is busy', 'Yes, with Ollama'],
            ],
        ),
        p(
            'Kilo Code has far more users than we do and works in more editors. Choose it if you want many models in one list. Ours is made for people who want to stay free: it keeps going across several free keys, and it can build and check a whole app from one sentence.',
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Kilo Code completely free?', a: 'The extension is free for one person. The AI models are free only when you choose a free model, use a free key of your own, or run a model on your computer.' },
        { q: 'Do I need a credit card for Kilo Code?', a: 'Not for its free models, your own keys or local models.' },
        { q: 'Why did Kilo Code use my credits when I chose a free model?', a: 'Probably the small background model. By Kilo’s own guide it uses credits until you set it to a free model under Settings, Models.' },
        { q: 'Is Kilo Code the same as Roo Code?', a: 'No. It began from the same family of open source projects as Cline and Roo Code, and is now a product of its own.' },
    ],
};
