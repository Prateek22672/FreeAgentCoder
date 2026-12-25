/**
 * Pages for searches that Google suggests to people who have never heard of
 * FreeAgentCoder (autocomplete, read on 24 December 2026): "how to use ai in
 * vscode for free", "openrouter free models for coding", "use nvidia nim with
 * vscode", "cline alternatives for vscode free", "roo code extension shut
 * down", "free codex alternatives", "free ai coding agent unlimited".
 *
 * The rules, because an earlier site of ours earned 125 clicks in 16 months:
 *  - the first paragraph answers the search, before anything about us;
 *  - a page helps even a reader who never installs FreeAgentCoder;
 *  - every fact about another product was read on that product's own page on
 *    CHECKED_ON, and links to it;
 *  - one page per question. Two pages for one search compete with each other.
 */
import type { Article, Block } from './existing';

const p = (text: string): Block => ({ type: 'p', text });
const h2 = (text: string): Block => ({ type: 'h2', text });
const ul = (items: string[]): Block => ({ type: 'ul', items });
const ol = (items: string[]): Block => ({ type: 'ol', items });
const table = (headers: string[], rows: string[][]): Block => ({ type: 'table', headers, rows });
const callout = (text: string): Block => ({ type: 'callout', text });

/** The day every outside fact in this file was read from its source. */
export const CHECKED_ON = '2026-12-24';

const MARKETPLACE = 'https://marketplace.visualstudio.com/items?itemName=PrateekKoratala.freeagentcoder';
const COPILOT_PLANS = 'https://docs.github.com/en/copilot/get-started/plans';
const CLINE_NEWS = 'https://docs.cline.bot/joining-replit';
const CODEX_PRICING = 'https://developers.openai.com/codex/pricing';
const NVIDIA_TERMS = 'https://assets.ngc.nvidia.com/products/api-catalog/legal/NVIDIA%20API%20Trial%20Terms%20of%20Service.pdf';
const OPENROUTER_LIMITS = 'https://openrouter.ai/docs/api_reference/limits';
const VSCODE_MODELS = 'https://code.visualstudio.com/docs/agent-customization/language-models';
const KILO_FREE = 'https://kilo.ai/docs/getting-started/using-kilo-for-free';
const KILO_SOLD = 'https://www.anaconda.com/blog/anaconda-acquires-kilo-code';
const ZOO_MOVE = 'https://docs.zoocode.dev/roo-to-zoo-migration';
const ZOO = 'https://github.com/Zoo-Code-Org/Zoo-Code';

const NOT_AFFILIATED = callout(
    'We make FreeAgentCoder, so read this page knowing that. It is not affiliated with, or endorsed by, any other company named here. Facts about other tools were read on their own pages on 24 December 2026 and may change.',
);

export const AI_IN_VSCODE_FREE: Article = {
    slug: 'how-to-use-ai-in-vs-code-free',
    title: 'How to Use AI in VS Code for Free (4 Ways)',
    description:
        'Four free ways to use AI in VS Code: Copilot Free, an agent on free API keys, a free model gateway, or a local model. What each gives you, and how to start.',
    h1: 'How to use AI in VS Code for free',
    dek: 'There are four ways that cost nothing. One suggests code as you type, two do whole tasks, and one runs on your own computer. Here is how to pick and start.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            'The quickest way is **GitHub Copilot Free**, which is built into VS Code: sign in with a GitHub account and it starts suggesting code. If you want an AI that does a whole task, such as building a page or fixing a failing test, use an **agent extension** with a free API key instead. If your code must never leave your computer, run a **local model**.',
        ),
        h2('Which one should you pick?'),
        table(
            ['You want', 'Use', 'What it costs', 'The limit'],
            [
                ['Code suggestions as you type', 'GitHub Copilot Free', 'Free, GitHub account', '2,000 completions a month, plus a small allowance for chat'],
                ['An agent that does the whole task', 'FreeAgentCoder', 'Free, no account', 'A daily free trial, then the free limits of your own API keys'],
                ['One sign-in with free models to choose from', 'Kilo Code', 'Free models available, Kilo account', 'Free models can be rate limited'],
                ['Nothing sent to the internet', 'A local model', 'Free', 'Your computer: about 10 GB of memory for a small one'],
            ],
        ),
        h2('Way 1: GitHub Copilot Free, for suggestions as you type'),
        ol([
            'Open VS Code and click the Copilot icon in the status bar at the bottom.',
            'Sign in with your GitHub account. If you have no plan, you are put on Copilot Free.',
            'Start typing in any file. Grey text appears; press Tab to accept it.',
        ]),
        p(
            `The free plan includes [2,000 completions a month](${COPILOT_PLANS}) and a monthly allowance for chat, with the model chosen for you. When you sign up, using your data to improve the product is switched on by default. You can turn that off in Copilot Settings.`,
        ),
        h2('Way 2: an AI agent on free API keys, for whole tasks'),
        p(
            'An agent is different from suggestions. You say what you want in plain words, and it reads your project, edits the files, runs your tests and fixes what fails. [FreeAgentCoder](/) is a free, open-source one:',
        ),
        ol([
            `Install [FreeAgentCoder from the VS Code Marketplace](${MARKETPLACE}).`,
            'Open a project folder, then click the FreeAgentCoder icon in the side bar.',
            'Type a small task first, such as "explain how this project is structured" or "add a dark mode button". The first tasks run on a free trial, with no key and no account.',
            'When you want more, add a free key in Settings → API Keys. [Gemini](/free-gemini-api-key-vs-code) and Groq are the easiest to start with, and neither asks for a card.',
        ]),
        p('Every change is shown as a diff you can undo. It does not do suggestions as you type, so many people run it next to Copilot Free.'),
        h2('Way 3: VS Code’s own chat with your own key'),
        p(
            `You can also keep VS Code’s built-in chat and [add your own model provider](${VSCODE_MODELS}) in the Language Models editor, using an API key or a custom address. This suits you if you already have a key and like the built-in chat. [Free API keys for coding](/free-ai-api-keys-for-coding) lists where to get one.`,
        ),
        h2('Way 4: a local model, for private work'),
        p(
            `A local model runs on your own computer, so there is no key, no daily limit, and no code sent anywhere. The price is hardware and speed: Cline’s guide says its [smallest recommended model needs about 10 GB of memory](${CLINE_NEWS}), and its best all-round one about 23 GB. Cline can set one up for you: open its settings and select **Local Models**. FreeAgentCoder does not run local models inside VS Code today.`,
        ),
        h2('Your first five things to ask'),
        ul([
            '"Explain what this project does and where it starts."',
            '"Why does this error happen?" with the error pasted in.',
            '"Write tests for this function, run them, and fix what fails."',
            '"Add a search box to this list."',
            '"This file is too long. Split it without changing what it does."',
        ]),
        callout('Start with a small task on a project that is saved in Git. You see how the tool works, and going back is one command.'),
        NOT_AFFILIATED,
    ],
    faq: [
        { q: 'Is there a completely free AI for VS Code?', a: 'Yes. GitHub Copilot Free costs nothing within its monthly limits, and FreeAgentCoder is a free extension that runs on a free trial and on free API keys. Neither needs a credit card to start.' },
        { q: 'Can I use AI in VS Code without an API key?', a: 'Yes. Copilot Free needs only a GitHub account, FreeAgentCoder runs its first tasks on a free trial with no key, and a local model needs neither a key nor an account.' },
        { q: 'Can I use two AI extensions together?', a: 'Yes. A common pair is Copilot Free for suggestions as you type and an agent for larger tasks. Do not let two agents edit the same files at the same moment.' },
        { q: 'Is it safe to use free AI on work code?', a: 'Read the terms first. Some free tiers may use what you send to improve their models, including Google’s free Gemini tier and NVIDIA’s trial endpoints. For confidential code, use a local model or a paid plan your company has approved.' },
    ],
};

export const OPENROUTER_FREE_MODELS: Article = {
    slug: 'openrouter-free-models-for-coding',
    title: 'OpenRouter Free Models for Coding: Live List',
    description:
        'Every free model on OpenRouter right now that can use tools, read from OpenRouter each day, with context size, daily limits, reset time and how to use them.',
    h1: 'OpenRouter free models for coding',
    dek: 'The list below is read from OpenRouter itself once a day, so it does not go stale. Then: the daily limit, when it resets, and which model to start with.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            'Any OpenRouter model whose ID ends in `:free` costs nothing. For coding, pick one that **supports tools**, because an agent needs tools to read files, edit them and run commands. You get **20 requests a minute and 50 a day**, or 1,000 a day once you have ever bought 10 credits.',
        ),
        h2('Free models that can use tools, today'),
        { type: 'free-models' },
        h2('Which one to start with'),
        ul([
            '**Large projects:** choose one with about 1M tokens of context and tool support. It can hold many files at once.',
            '**Working from a screenshot or design:** choose one marked as reading images.',
            '**Avoid the very small ones for building.** A model of 1 to 2 billion parameters answers quickly but loses track of a task with several steps.',
        ]),
        p(
            'One lesson from our own use: the automatic choice, `openrouter/free`, sends each request to any free model that is available. That is fine for a quick question. For a build it is risky, because one step can land on a very small model and the task stalls. So for larger tasks, FreeAgentCoder asks for a specific strong model first and keeps the automatic choice as the last fallback.',
        ),
        h2('The limits, in plain words'),
        table(
            ['Credits you have ever bought', 'Requests a minute', 'Requests a day'],
            [
                ['Less than 10', '20', '50'],
                ['10 or more', '20', '1,000'],
            ],
        ),
        ul([
            'The day is counted in UTC, so the count starts again at **00:00 UTC**. That is 5:30 in the morning in India, and 7 or 8 in the evening in New York.',
            'It counts what you have **ever bought**, not your balance now.',
            'Extra accounts or keys do not help. OpenRouter says they [do not change your limits](' + OPENROUTER_LIMITS + ').',
            'An agent sends one request for each step. A small fix may take 5 to 15 steps, so 50 requests a day is a few small tasks, not a full app.',
        ]),
        p('To see how many you have left today, ask OpenRouter with your own key: `curl https://openrouter.ai/api/v1/key -H "Authorization: Bearer YOUR_KEY"`. Look for `free_model_daily_requests`.'),
        h2('Use them in VS Code'),
        ol([
            'Create a key at [openrouter.ai/keys](/go/openrouter). Sign in with Google or GitHub; no card is needed.',
            `Install [FreeAgentCoder](${MARKETPLACE}) and open Settings → API Keys → Add API key.`,
            'Paste the key. It starts with `sk-or-v1-`, so the provider is recognised for you.',
            'Give it a task. When the day’s requests run out, work moves to your next key instead of stopping.',
        ]),
        p('The same key works in Cline and in most tools that accept an OpenRouter key. In Cline, choose OpenRouter as the provider and type `openrouter/free` as the model, because its default model there is a paid one.'),
        h2('Why a free model disappears'),
        p(
            'Free models are offered by companies that want them tried, and the offer ends without much notice. If a model that worked yesterday now fails, check the list above first. This is also why it helps to have a second free key from another provider, such as [Gemini](/free-gemini-api-key-vs-code) or [NVIDIA](/nvidia-nim-vs-code).',
        ),
        callout('Free models may keep your prompts to improve their service. Read the model’s page on OpenRouter before you send private code.'),
    ],
    faq: [
        { q: 'Are OpenRouter free models really free?', a: 'Yes. Models with an ID ending in :free cost nothing per request. The limit is 20 requests a minute and 50 a day, or 1,000 a day once you have ever bought 10 credits.' },
        { q: 'When does the OpenRouter free limit reset?', a: 'The daily count follows the UTC day, so it starts again at 00:00 UTC. That is 5:30 am in India.' },
        { q: 'What is the best free OpenRouter model for coding?', a: 'There is no single best one, and the list changes. Start with the largest model that supports tools and has about 1M tokens of context, then try the same real task on a second one and keep the better.' },
        { q: 'Can I make a second account to get more requests?', a: 'No. OpenRouter says more accounts or keys do not change your limits. Add a free key from a different provider instead, since its limit is separate.' },
    ],
};

export const NVIDIA_NIM_VSCODE: Article = {
    slug: 'nvidia-nim-vs-code',
    title: 'How to Use NVIDIA NIM in VS Code (Free API Key)',
    description:
        'Get a free NVIDIA NIM API key and use it in VS Code: three ways to connect it, the free limits, what the trial terms allow, and how to fix 404 and 429 errors.',
    h1: 'How to use NVIDIA NIM in VS Code',
    dek: 'NVIDIA lets you call large open models free while you test and learn. Here is how to get the key, connect it to VS Code three ways, and fix the common errors.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            'You need two things: a free API key from **build.nvidia.com**, and something in VS Code that can use it. The address is `https://integrate.api.nvidia.com/v1` and it speaks the same format as OpenAI’s API, so most tools with a "custom" or "OpenAI compatible" option accept it.',
        ),
        h2('Step 1: get a free NVIDIA API key'),
        ol([
            'Go to [build.nvidia.com](/go/nvidia) and open any model page that has a free endpoint.',
            'Click **Get API Key**. Sign in, or create an account with your email. This also joins you to the free NVIDIA Developer Program.',
            'Click **Generate Key** and copy it. It starts with `nvapi-`. Keys from NVIDIA’s NGC registry are different and do not work here.',
        ]),
        h2('Step 2: connect it to VS Code'),
        p('**With FreeAgentCoder** (an agent that does whole tasks):'),
        ol([
            `Install [FreeAgentCoder](${MARKETPLACE}) and open Settings → API Keys → Add API key.`,
            'Paste the key. It is recognised by its `nvapi-` start, and models are chosen for you.',
            'Give it a task. If a model is busy or has been removed, it moves to another model or to your next key.',
        ]),
        p('**With Cline:**'),
        ol([
            'Open Cline’s settings and set **API Provider** to **OpenAI Compatible**.',
            'Base URL: `https://integrate.api.nvidia.com/v1`. API key: your `nvapi-` key.',
            'Model ID: the full name with the maker in front, for example `nvidia/nemotron-3.5-lightning-30b-a3b`.',
        ]),
        p(`**With VS Code’s built-in chat:** open the Language Models editor and [add a model provider](${VSCODE_MODELS}) with a custom endpoint, using the same address, key and model ID.`),
        h2('Which model to use for coding'),
        p('NVIDIA adds and removes models often, so look at its [model list](https://build.nvidia.com/models) before you copy a name from any guide, including this one. On 24 December 2026 its API listed these, among others:'),
        table(
            ['Model ID', 'Good for'],
            [
                ['`nvidia/nemotron-3.5-lightning-30b-a3b`', 'Quick questions and small edits'],
                ['`nvidia/nemotron-3.5-super-vl-120b-a12b`', 'Larger tasks, and reading images'],
                ['`z-ai/glm-5.3-flash`', 'General coding'],
                ['`minimaxai/minimax-m3.1-flash`', 'Coding and tasks with several steps'],
                ['`moonshotai/kimi-k3.1-pro`', 'Harder coding tasks; try its speed first'],
            ],
        ),
        p(
            'Speed differs a lot between them. When we tested with our own free key on 11 October 2026, Nemotron 3 Ultra answered in 1 to 16 seconds and used tools correctly, while Kimi K3 and DeepSeek V4.1 Flash had not answered after 3 minutes. Try the model on one small task before you trust it with a long one.',
        ),
        h2('What is free, and what is not allowed'),
        ul([
            '**The limit is a rate, not a balance.** NVIDIA’s help text is widely quoted as "up to 40 requests per minute for most models". Your own limit is shown on build.nvidia.com when you sign in. Older guides that mention 1,000 free credits describe an earlier system.',
            `**It is for trying things out, not for live products.** The [trial terms](${NVIDIA_TERMS}) say the service and what it generates are not for use in production.`,
            '**Your prompts are recorded.** The same terms say NVIDIA uses inputs and outputs to improve its products, including AI models. Do not send confidential code or personal data.',
            '**You must be an adult** in your country to accept those terms.',
        ]),
        callout('If you are building something you will ship, use NVIDIA for learning and experiments, and check the terms of whichever provider you use for the real work.'),
        h2('Fix the common errors'),
        ul([
            '**404, model not found:** the model was removed, or is down. This is not a problem with your key. From 21 December 2026 our own requests to Nemotron 3 Ultra got this error while NVIDIA’s other models kept working. Choose another model.',
            '**429, too many requests:** you reached the limit for that model, which can be far below 40 a minute when it is busy. Change the model, or let a key from another provider take over. [Why NVIDIA NIM returns 429, and how long it lasts](/nvidia-nim-429-slow).',
            '**401 or 403:** the key was copied with a space, or it is an NGC key. Make a new one from a model page; it must start with `nvapi-`.',
            '**No answer for minutes:** the model is under heavy use. Pick a smaller one, such as Nemotron 3.5 Lightning.',
        ]),
    ],
    faq: [
        { q: 'Is the NVIDIA NIM API free?', a: 'Yes, for testing, learning and prototypes. There is a limit on requests per minute, and the trial terms do not allow use in production.' },
        { q: 'What is the NVIDIA NIM free rate limit?', a: 'Up to 40 requests a minute for most models is the figure widely quoted from NVIDIA’s help text. Sign in to build.nvidia.com to see the limit for your own account.' },
        { q: 'Do I need an NVIDIA graphics card?', a: 'No. The models run on NVIDIA’s servers, and VS Code sends requests over the internet. You need a graphics card only if you download a model and run it yourself.' },
        { q: 'Why does my NVIDIA NIM model return 404?', a: 'Usually because NVIDIA removed or paused that model. Check the current model list on build.nvidia.com and change the model ID. Your key is probably fine.' },
    ],
};

export const CLINE_ALTERNATIVE: Article = {
    slug: 'cline-alternative-vs-code',
    title: 'Free Cline Alternatives for VS Code (2027)',
    description:
        'Cline is joining Replit: credits and ClinePass end on 15 January 2027. How to keep using Cline with your own key, and the free alternatives if you want to move.',
    h1: 'Cline alternatives for VS Code, after the move to Replit',
    dek: 'Cline credits and ClinePass stop on 15 January 2027. The extension itself does not. Here is what changes, how to stay, and where to go if you would rather move.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            `**You may not need to move.** Cline’s extension is open source and keeps working with your own API key or a local model. What ends is the paid account: [Cline credits, ClinePass and Cline sign-in stop on 15 January 2027](${CLINE_NEWS}). If you relied on those, either connect your own key or choose one of the alternatives below.`,
        ),
        h2('What changes, and when'),
        table(
            ['Date', 'What happens'],
            [
                ['16 December 2026', 'New Cline accounts and new purchases closed'],
                ['15 January 2027', 'Cline credits, ClinePass, sign-in and the account dashboard stop'],
                ['By 12 February 2027', 'Cline account data is deleted'],
            ],
        ),
        p('Your tasks, history, settings and saved API keys stay on your computer. Cline has a refund request page for unused credits, linked from the notice above. Update the extension before 15 January, because older versions will fail without saying why.'),
        h2('Stay with Cline: the free way'),
        ol([
            'Open Cline’s settings and set **API Provider** to **OpenRouter**.',
            'Click **Get OpenRouter API Key** and approve it in the browser.',
            'In **Model**, type `openrouter/free`. The model chosen by default is a paid one, so do change it.',
        ]),
        p('The free limit there is 50 requests a day, and Cline sends one for each step. [Our list of free OpenRouter models](/openrouter-free-models-for-coding) shows what is available today.'),
        h2('The alternatives'),
        table(
            ['', 'Cline with your key', 'FreeAgentCoder', 'Kilo Code', 'Zoo Code'],
            [
                ['Free to use', 'Yes, with a free key or local model', 'Yes: a daily free trial, then free keys', 'Free models available; others at the provider’s price', 'Yes, with your own key'],
                ['Account needed', 'No', 'No', 'For its built-in models, yes', 'No, but you need a provider key'],
                ['When a free key hits its limit', 'You change provider or model', 'Moves to your next key by itself', 'You change the model', 'You change provider or model'],
                ['Local models', 'Yes, set up for you', 'No', 'Yes', 'Yes'],
                ['Works in', 'VS Code, JetBrains, terminal, desktop', 'VS Code', 'VS Code, JetBrains, terminal', 'VS Code'],
                ['Who runs it now', 'Replit, from December 2026', 'A small, independent maker', 'Anaconda, from July 2026', 'Its community, since Roo Code closed'],
                ['Licence', 'Apache 2.0', 'MIT', 'MIT', 'Apache 2.0'],
            ],
        ),
        p(
            `Ownership is worth a look before you settle in. In 2026 [Roo Code closed](/roo-code-alternative), [Anaconda bought Kilo Code](${KILO_SOLD}), and Replit bought Cline. All of these tools are open source, and your code and keys stay yours, so moving again later costs an hour, not a project.`,
        ),
        h2('Which one suits you'),
        ul([
            '**Stay with Cline** if you like how it works, use JetBrains, or want a local model.',
            `**Choose Kilo Code** if you want one account with many models. Its [Auto Free](${KILO_FREE}) option picks a free model for you; it warns that some free providers record prompts.`,
            `**Choose [FreeAgentCoder](${MARKETPLACE})** if you want to stay on free keys. Add free keys from Gemini, Groq, NVIDIA and OpenRouter, and a task carries on with the next one when the first runs out. It is newer and smaller than Cline, works in VS Code only, and has no local models.`,
            `**Choose [Zoo Code](${ZOO})** if you came to Cline from Roo Code and miss its modes. See [Roo Code alternatives](/roo-code-alternative).`,
        ]),
        h2('Moving your setup across'),
        ul([
            '**API keys:** the same Gemini, OpenRouter or Anthropic key works in the new tool. Copy it from the provider’s site rather than from Cline.',
            '**Rules:** Cline keeps project rules in `.clinerules`. Paste the important ones into the new tool’s rules or into your first message.',
            '**Unfinished tasks:** commit your work, then describe what is left in two or three sentences. A new agent reads the code itself.',
        ]),
        NOT_AFFILIATED,
    ],
    faq: [
        { q: 'Is Cline shutting down?', a: 'No. Cline is joining Replit, and its paid account service ends on 15 January 2027. The extension stays open source under Apache 2.0 and works with your own API key or a local model.' },
        { q: 'What happens to my Cline credits?', a: 'They work until 15 January 2027. Cline has a refund request page for credits you will not use, linked from its notice about joining Replit.' },
        { q: 'What is the best free Cline alternative for VS Code?', a: 'It depends on what you relied on. For staying on free API keys with automatic switching, FreeAgentCoder. For one account with many models, Kilo Code. For local models, Cline itself is still a good choice.' },
        { q: 'Can I use Cline without an account?', a: 'Yes. On the welcome screen, skip the options that need a Cline account and choose your own API key or a local model.' },
    ],
};

export const ROO_CODE_ALTERNATIVE: Article = {
    slug: 'roo-code-alternative',
    title: 'Roo Code Shut Down: Free Alternatives for VS Code',
    description:
        'Roo Code was shut down on 15 May 2026 and gets no more fixes. The closest replacement, the free options, and how to move your keys, modes and rules across.',
    h1: 'Roo Code alternatives, now that it is shut down',
    dek: 'Roo Code stopped on 15 May 2026. An installed copy may still run, but nobody is fixing it. Here is the closest match, the free options, and how to move.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            `The closest replacement is **[Zoo Code](${ZOO})**, which continues Roo Code’s own source with a team that includes former contributors. Roo Code’s page also points people to **Cline**, the project it grew from. If your main concern is cost, **FreeAgentCoder** and **Kilo Code** both have a free way to work.`,
        ),
        h2('What happened to Roo Code'),
        p(
            'The [Roo Code repository](https://github.com/RooCodeInc/Roo-Code) was archived on 15 May 2026 and says the extension was shut down that day. The Zoo Code team says the Roo team moved on to another product, Roomote. A copy that is already installed gets no fixes, no security updates and no support for new models, so it is worth moving before something breaks in the middle of your work.',
        ),
        h2('The options side by side'),
        table(
            ['', 'Closest to Roo Code?', 'Free way to use it', 'Works in'],
            [
                ['Zoo Code', 'Yes, it continues the same code', 'Your own key or a local model', 'VS Code'],
                ['Cline', 'Yes, Roo Code grew from it', 'Your own key or a local model', 'VS Code, JetBrains, terminal'],
                ['Kilo Code', 'Partly', 'Auto Free picks a free model; needs an account', 'VS Code, JetBrains, terminal'],
                ['FreeAgentCoder', 'No, it works differently', 'A daily free trial, then your own free keys', 'VS Code'],
            ],
        ),
        h2('Choose by what you used Roo Code for'),
        ul([
            '**You used the modes** (Code, Architect, Ask, Debug) or made your own: choose Zoo Code. It can import the settings you export from Roo Code.',
            `**You wanted the original, simpler agent:** choose Cline, and read [what changes at Cline on 15 January 2027](/cline-alternative-vs-code) first.`,
            '**You used one cheap or free key and kept hitting its limit:** choose FreeAgentCoder. It has no modes to pick. It reads the request, chooses a model, and moves to your next free key when one runs out.',
            '**You want one account for many models:** choose Kilo Code.',
        ]),
        h2('Moving to Zoo Code: two steps'),
        ol([
            'In Roo Code, open the settings and click **Export**. Save the file somewhere private, because it can contain your API keys.',
            `In Zoo Code, click **Import Settings** and choose that file. Its [guide](${ZOO_MOVE}) has pictures.`,
        ]),
        h2('Moving to any other tool'),
        ol([
            'Commit your work, so that any change the new tool makes is easy to see and undo.',
            'Install the new extension. For FreeAgentCoder, use the [VS Code Marketplace](' + MARKETPLACE + ').',
            'Add your keys. The same Gemini, OpenRouter or Anthropic key works; copy it from the provider’s site.',
            'Bring your rules. Roo Code kept them in a `.roo` folder in your project. Copy across the ones you still need.',
            'Try one small task you know the answer to, then remove Roo Code.',
        ]),
        callout('Do not leave two agents active on the same project while you compare them. They can overwrite each other’s changes.'),
        NOT_AFFILIATED,
    ],
    faq: [
        { q: 'Is Roo Code still working?', a: 'An installed copy may still run, but Roo Code was shut down on 15 May 2026 and its repository is archived. It gets no fixes and no support for new models.' },
        { q: 'What replaced Roo Code?', a: 'Zoo Code continues its source code with a team that includes former Roo Code contributors. Roo Code’s own page points to Zoo Code and Cline.' },
        { q: 'What is a free Roo Code alternative?', a: 'Zoo Code and Cline are free with your own API key. FreeAgentCoder is free with a daily trial and your own free keys. Kilo Code has free models once you create an account.' },
        { q: 'Can I keep my API keys?', a: 'Yes. Keys belong to the provider, not to Roo Code. Paste the same key into the new extension.' },
    ],
};

export const CODEX_ALTERNATIVE: Article = {
    slug: 'free-codex-alternative-vs-code',
    title: 'Free Codex Alternatives for VS Code',
    description:
        'What Codex gives you free, why its VS Code extension is listed with paid plans, and the free alternatives that work inside VS Code, with honest trade-offs.',
    h1: 'Free Codex alternatives for VS Code',
    dek: 'Codex has a free plan, but OpenAI lists the editor extension with its paid plans. If you want a coding agent inside VS Code for nothing, these are the options.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            `**Check first whether free Codex is enough.** [OpenAI’s pricing page](${CODEX_PRICING}) lists Codex on the Free plan in the **desktop app**, with one model, GPT-6 Luna. The **IDE extension**, the one for VS Code, is listed from the Plus plan at $20 a month. So if you want to stay inside VS Code without paying, you need a different agent.`,
        ),
        h2('What each Codex plan lists'),
        table(
            ['Plan', 'Price a month', 'Where Codex is listed'],
            [
                ['Free', '$0', 'Desktop app, GPT-6 Luna'],
                ['Go', '$8', 'Desktop app, GPT-6 Luna'],
                ['Plus', '$20', 'Web, terminal, VS Code extension, iOS; more models'],
                ['Pro', 'From $100', 'Everything in Plus, with higher limits'],
            ],
        ),
        p('You can also use Codex with an OpenAI API key, but then you pay for each request.'),
        h2('Free agents that work inside VS Code'),
        table(
            ['', 'How it is free', 'Good for', 'The catch'],
            [
                ['FreeAgentCoder', 'A daily trial, then free keys from Gemini, Groq, NVIDIA or OpenRouter', 'Whole tasks: plan, edit, run tests, fix', 'Free models are weaker than OpenAI’s best; no suggestions as you type'],
                ['Cline', 'A free OpenRouter model or a local model', 'Control over each step, and private local work', 'You choose and change models yourself'],
                ['Kilo Code', 'Its Auto Free model choice', 'One account, many models', 'Needs an account; some free providers record prompts'],
                ['GitHub Copilot Free', '2,000 completions a month and a chat allowance', 'Suggestions as you type', 'Small allowance for agent work'],
            ],
        ),
        h2('The honest trade-off'),
        p(
            'OpenAI’s top models are stronger than the models you can use free. You notice it most on large changes in a codebase the model has not seen before. For everyday work, such as a new page, a bug with a clear error, or tests for a function, the difference is much smaller, especially when the tool runs your tests and fixes what fails.',
        ),
        ul([
            'Give a free model **one clear task at a time**, not ten.',
            'Say **how you will know it works**: "the test in cart.test.ts should pass".',
            'Keep **two free keys from two providers**, so a daily limit does not end your afternoon. See [free API limits](/free-ai-api-limits).',
        ]),
        h2('Start in VS Code in two minutes'),
        ol([
            `Install [FreeAgentCoder](${MARKETPLACE}). No account and no key are needed for the first tasks.`,
            'Open your project and describe one task in plain words.',
            'Read the diff, keep it or undo it, then add a [free Gemini key](/free-gemini-api-key-vs-code) when you want more.',
        ]),
        NOT_AFFILIATED,
    ],
    faq: [
        { q: 'Is Codex free?', a: 'There is a free plan. On 24 December 2026 OpenAI’s pricing page listed it in the desktop app with GPT-6 Luna, for quick coding tasks. Usage limits apply and vary by plan.' },
        { q: 'Can I use Codex in VS Code for free?', a: 'OpenAI’s pricing page lists the IDE extension with Plus and higher plans, not with Free or Go. Check that page, since plans change often.' },
        { q: 'What is the best free alternative to Codex?', a: 'Inside VS Code, FreeAgentCoder if you want whole tasks done on free keys, Cline if you want local models, and Copilot Free if you mainly want suggestions as you type.' },
        { q: 'Is there an open-source alternative to Codex?', a: 'Yes. FreeAgentCoder and Kilo Code use the MIT licence, and Cline uses Apache 2.0. All three have extensions for VS Code.' },
    ],
};

export const UNLIMITED_FREE_AGENT: Article = {
    slug: 'free-ai-coding-agent-unlimited',
    title: 'Free Unlimited AI Coding Agent: Is There One?',
    description:
        'No hosted AI coding agent is free and unlimited. The real limits of each free option, the one setup with no request limit, and how to get a full day from free keys.',
    h1: 'Is there a free, unlimited AI coding agent?',
    dek: 'Not a hosted one. Only a model on your own computer has no request limit. But a few free keys used well can cover a normal day of coding. Here is the honest picture.',
    published: CHECKED_ON,
    updated: CHECKED_ON,
    blocks: [
        p(
            '**No online AI coding agent is both free and unlimited.** Every answer costs someone money to produce, so every free plan has a limit, even when the advert says otherwise. Only a **local model**, running on your own computer, has no limit on requests. For everyone else, the practical answer is to combine several free limits.',
        ),
        h2('What each free option really allows'),
        table(
            ['Free option', 'The limit', 'Card needed?'],
            [
                ['Local model (Ollama, LM Studio)', 'None on requests; your computer’s memory and speed', 'No'],
                ['Google Gemini key', 'Per minute and per day; Google shows yours in AI Studio', 'No'],
                ['Groq key', '1,000 requests a day on the main coding models', 'No'],
                ['OpenRouter free models', '50 requests a day, or 1,000 once you have ever bought 10 credits', 'No'],
                ['NVIDIA NIM key', 'Requests per minute; testing and prototypes only', 'No'],
                ['Cohere trial key', '1,000 calls a month; personal use', 'No'],
                ['GitHub Copilot Free', '2,000 completions a month and a chat allowance', 'No'],
            ],
        ),
        p('Sources and dates for the API keys are on [free AI API limits](/free-ai-api-limits).'),
        h2('How to spot a false "unlimited"'),
        ul([
            '**"Unlimited" with a fair-use note.** Read the note. That is the limit.',
            '**Unlimited suggestions, limited agent.** Suggestions as you type are cheap to run. Agent work is not, and is often counted apart.',
            '**It asks you to share or buy keys.** Shared keys get blocked, and using them usually breaks the provider’s rules.',
            '**It asks for many accounts.** Providers forbid this, and can close all of them.',
        ]),
        h2('How far free limits really go'),
        p(
            'An agent sends one request for each step: read a file, make an edit, run a test. A small fix takes roughly 5 to 15 steps, and a new feature can take 30 or more. So one key with 50 requests a day covers a few small tasks. Three keys from three providers cover a normal day for most people, because each provider counts its own limit.',
        ),
        h2('Get the most from them'),
        ol([
            '**Add keys from different providers**, not several from one. Two keys on one account share the same limit.',
            '**Ask for one thing at a time.** A vague request makes the agent read far more than it needs.',
            '**Name the file** if you know it. That can save several steps.',
            '**Start a new chat for a new task.** Long chats are sent again with every step.',
            '**Do chores yourself.** Installing packages and committing do not need an AI.',
        ]),
        h2('Where FreeAgentCoder fits'),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) is not unlimited either. The extension is free and sets no daily cap of its own on your keys. When one key reaches its limit, the task moves to the next, and it warns you before a task if what is left looks too small. You can start on a daily free trial without any key.`,
        ),
        callout('If you truly need no limits and have a computer with plenty of memory, use a local model. Cline can set one up inside VS Code. Expect it to be slower, and weaker than the large hosted models.'),
    ],
    faq: [
        { q: 'Is there a free unlimited AI coding agent?', a: 'Not a hosted one. Every free online plan has a limit. A local model on your own computer has no limit on requests, but needs a lot of memory and is slower.' },
        { q: 'Which free AI coding agent has the highest limits?', a: 'The most room comes from combining providers. Free keys from Gemini, Groq, NVIDIA and OpenRouter each have their own limit, and an agent that switches between them can use all four.' },
        { q: 'Can I make more accounts to get more free usage?', a: 'No. Providers forbid it, and some count all your accounts together. A key from a different provider gives you a separate limit within the rules.' },
        { q: 'Is a local model good enough for coding?', a: 'For questions, small edits and private work, often yes. For large changes across many files, hosted models are still clearly better, and a local model needs about 10 GB of memory or more.' },
    ],
};

export const OPEN_SEARCH_ARTICLES = [
    AI_IN_VSCODE_FREE,
    CLINE_ALTERNATIVE,
    OPENROUTER_FREE_MODELS,
    NVIDIA_NIM_VSCODE,
    ROO_CODE_ALTERNATIVE,
    CODEX_ALTERNATIVE,
    UNLIMITED_FREE_AGENT,
];
