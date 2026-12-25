/**
 * Guides for the searches Google itself suggests when people type an error, a limit or a key (5,932 suggestions read on
 * 25 December 2026). Each one answers in the first lines, then shows it in pictures (art.ts), then gives the detail.
 * The rules of real-questions.ts apply: every outside fact is linked to where it was read, and what only users report is
 * called that.
 */
import { MARKETPLACE, OURS, art, h2, ol, p, table, ul } from './blocks';
import type { Article } from './existing';

const READ_ON = '2026-12-25';

const GEMINI_LIMITS = 'https://ai.google.dev/gemini-api/docs/rate-limits';
const GEMINI_ERRORS = 'https://ai.google.dev/gemini-api/docs/api-errors';
const GEMINI_YOURS = 'https://aistudio.google.com/rate-limit';
const GEMINI_ZERO = 'https://discuss.ai.google.dev/t/new-gemini-api-project-shows-free-tier-but-api-calls-return-403-429-with-limit-0/143672';
const ROUTER_LIMITS = 'https://openrouter.ai/docs/api/reference/limits';
const ROUTER_ERRORS = 'https://openrouter.ai/docs/api/reference/errors-and-debugging';
const COPILOT_BILLING = 'https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing';
const COPILOT_LIMITS = 'https://docs.github.com/en/copilot/concepts/usage-limits';
const LEAK_STEPS = 'https://docs.github.com/en/code-security/tutorials/remediate-leaked-secrets/remediating-a-leaked-secret';
const GROQ_START = 'https://console.groq.com/docs/quickstart';
const GROQ_LIMITS = 'https://console.groq.com/docs/rate-limits';
const GROQ_ERRORS = 'https://console.groq.com/docs/errors';
const VSC_MODELS = 'https://code.visualstudio.com/docs/agent-customization/language-models';
const VSC_PROVIDERS = 'https://code.visualstudio.com/docs/agent-customization/model-providers';
const OLLAMA_VSC = 'https://docs.ollama.com/integrations/vscode';
const VSC_REVIEW = 'https://code.visualstudio.com/docs/agents/run/review-code-edits';
const CLINE_END = 'https://docs.cline.bot/joining-replit';

export const GEMINI_429: Article = {
    slug: 'gemini-api-429-resource-exhausted',
    title: 'Gemini API 429 RESOURCE_EXHAUSTED: How to Fix It Free',
    description:
        'Gemini API error 429 RESOURCE_EXHAUSTED explained line by line: which limit you hit, when it resets, what "limit: 0" means, and how to keep working free.',
    h1: 'Gemini API error 429 RESOURCE_EXHAUSTED: what it means and what to do',
    dek: 'Your key is fine. You have used up one of three free limits, and the message says which one. Here is how to read it.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**429 means "too many", not "wrong key".** If it was the limit for one minute, wait a minute. If it was the limit for the day, it starts again at midnight in California. If the message says **limit: 0**, that model is not free for your project, so choose another model.',
        ),
        art(
            {
                kind: 'message',
                from: 'Gemini API · error 429',
                lines: [
                    { text: 'RESOURCE_EXHAUSTED', note: 'Your key works. You have used what the free plan allows.' },
                    { text: 'You exceeded your current quota, please check your plan and billing details.', note: 'The same words for every limit. You do not have to add a card to go on.' },
                    { text: 'Quota exceeded for metric: …generate_content_free_tier_requests, limit: 0', note: 'The number at the end matters most. 0 means: not free, pick another model.' },
                    { text: 'Please retry in 37s', note: 'Seconds: a limit for one minute. With limit: 0, waiting does not help.' },
                ],
            },
            'Read the message from the bottom up. The last two lines tell you what to do.',
        ),
        h2('Which limit did I hit?'),
        p(
            `Google counts three things for each project: requests a minute, tokens a minute, and requests a day. Passing any one of them gives the same 429. Its [error page](${GEMINI_ERRORS}) uses these codes:`,
        ),
        table(
            ['In the message', 'Which limit', 'What to do'],
            [
                ['`rate_limit_exceeded`, or "PerMinute"', 'One minute', 'Wait 60 seconds. Send less at once'],
                ['`too_many_requests`', 'A short burst', 'Wait a few seconds, then go slower'],
                ['`quota_exceeded`, or "PerDay"', 'The whole day', 'Wait for the reset, or use another provider’s key'],
                ['`limit: 0`', 'This model has no free allowance', 'Choose another model'],
            ],
        ),
        h2('When does the Gemini free limit reset?'),
        art({
            kind: 'clock',
            title: 'The daily limit starts again at midnight in California',
            hour: 0,
            places: [
                ['India', '1:30 pm (12:30 pm in summer)'],
                ['London', '8:00 am'],
                ['New York', '3:00 am'],
            ],
        }),
        p(`That is Google’s rule for [requests a day](${GEMINI_LIMITS}). The limits for a minute come back by themselves, a minute later.`),
        h2('What does "limit: 0" mean?'),
        p(
            `It means the free plan gives your project **nothing** for that model. It is common on a brand-new project and on the largest models, and [many people have reported it](${GEMINI_ZERO}). Waiting does not help, and neither does a new key. Open [your own limits page](${GEMINI_YOURS}) and use a model with a number above 0. The Flash models are the usual choice.`,
        ),
        h2('Five ways to stop it'),
        ol([
            '**Choose a smaller model.** Flash models allow far more free requests than the largest ones.',
            '**Start a new chat for each task.** Old messages are sent again every time, and they use up your tokens a minute.',
            '**Check nothing else is using the key.** Limits belong to the project, so a script or a second app counts too.',
            '**Wait and try again, a little longer each time.** Your code should do this by itself: 2 seconds, then 4, then 8.',
            '**Add a free key from another company.** [Groq](/free-groq-api-key), OpenRouter and NVIDIA have limits of their own, so one can carry on where Gemini stops.',
        ]),
        p('A second Gemini key in the same project does **not** give you more. [Here is why](/multiple-gemini-api-keys).'),
        h2('If it happens in the middle of a coding task'),
        art({
            kind: 'chain',
            nodes: [
                { name: 'Gemini', state: 'busy', note: '429: used up for now' },
                { name: 'Groq', state: 'ok', note: 'Takes the next step' },
                { name: 'OpenRouter', state: 'ok', note: 'Waits as the next one' },
            ],
        }),
        p(
            `This is what [FreeAgentCoder](${MARKETPLACE}) does in VS Code. Add two or three free keys, and when one says 429 the task moves to the next and carries on from the same step. You can also start with no key, on a small daily free trial.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Why do I get 429 when I have not used Gemini today?', a: 'Three usual reasons: the model has no free allowance for your project (the message says limit: 0), something else uses a key from the same project, or one very large request passed the tokens-a-minute limit.' },
        { q: 'Does error 429 mean I have to pay?', a: 'No. The message mentions billing for every kind of limit. You can wait for the reset, choose a model with a free allowance, or use a free key from another provider.' },
        { q: 'What is the difference between 429 and 503?', a: '429 is about you: you passed a limit. 503 is about Google: the model is overloaded. For 503, wait a little or switch the model.' },
        { q: 'Will a new API key fix it?', a: 'Not in the same project. Google counts limits for each project, not for each key.' },
    ],
};

export const ROUTER_429: Article = {
    slug: 'openrouter-429-provider-returned-error',
    title: 'OpenRouter 429 "Provider Returned Error": The Fix',
    description:
        'OpenRouter error 429 has two causes: your own free limit, or a busy provider behind the model. How to tell which one, when it resets, and what to change.',
    h1: 'OpenRouter 429 "Provider returned error": is it you or them?',
    dek: 'The same number means two different things. One you fix by waiting for midnight. The other you fix in ten seconds, by changing the model.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**"Provider returned error" means the company that runs the model is busy.** It is not your account, and your limit is not used up. Choose another free model and try again. If the message says **free-models-per-day**, that one is your own limit, and it starts again at midnight UTC.',
        ),
        art(
            {
                kind: 'message',
                from: 'OpenRouter · error 429',
                lines: [
                    { text: '"message": "Provider returned error"', note: 'OpenRouter passed your question on, and the provider said no.' },
                    { text: '"raw": "…:free is temporarily rate-limited upstream"', note: '“Upstream” is the company behind the model. Everyone gets this at busy hours.' },
                    { text: '"provider_name": "…"', note: 'Who was busy. Another model often runs somewhere else.' },
                ],
            },
            'This one is not about you. A different model usually answers at once.',
        ),
        h2('Is it my limit or the provider?'),
        art({
            kind: 'choose',
            ask: 'What does your 429 say?',
            ways: [
                { when: '“Provider returned error” or “rate-limited upstream”', go: 'Them. Change the model' },
                { when: '“free-models-per-day”', go: 'You. Wait for midnight UTC' },
                { when: '“free-models-per-min”', go: 'You. Wait one minute' },
            ],
        }),
        h2('What are the free limits on OpenRouter?'),
        p(
            `Models whose ID ends in \`:free\` allow **20 requests a minute** and **50 a day** on an account that has never bought credits. That is from OpenRouter’s own [limits page](${ROUTER_LIMITS}). It also says that more accounts or more keys do not raise the limit.`,
        ),
        p('A coding agent sends one request for each step. A small fix takes about 5 to 15 steps, so 50 a day is a few small tasks.'),
        h2('When does the OpenRouter limit reset?'),
        art({
            kind: 'clock',
            title: 'The free day starts again at midnight UTC',
            hour: 0,
            places: [
                ['India', '5:30 am'],
                ['London', 'midnight (1:00 am in summer)'],
                ['New York', '7:00 pm (8:00 pm in summer)'],
            ],
        }),
        p('To see how much is left, ask `https://openrouter.ai/api/v1/key` with your key. The answer includes `free_model_daily_requests`.'),
        h2('What to do, in order'),
        ol([
            '**Change the model.** Take another one from [today’s list of free models that can code](/openrouter-free-models-for-coding).',
            '**Try the free router.** The model `openrouter/free` picks a free model that is up for you.',
            '**Wait as long as it says.** The `Retry-After` header gives the seconds.',
            '**Keep a second free key.** A [Groq](/free-groq-api-key) or [Gemini](/free-gemini-api-key-vs-code) key has its own limit.',
        ]),
        h2('Other OpenRouter errors, in one line each'),
        table(
            ['Error', 'What it means'],
            [
                ['401', 'The key is wrong or was switched off'],
                ['402', 'The model is not free and the account has no credits. Choose one that ends in `:free`'],
                ['404 "No endpoints found"', 'No provider can do what was asked. [How to fix it](/openrouter-no-endpoints-tool-use)'],
                ['502 or 503', 'The provider is down or overloaded. Change the model'],
            ],
        ),
        p(`These are from OpenRouter’s [list of errors](${ROUTER_ERRORS}).`),
        p(
            `In VS Code, [FreeAgentCoder](${MARKETPLACE}) reads this difference for you. When a free model is busy upstream it moves to the next one, and it does not count that against your key.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'What does "Provider returned error" mean on OpenRouter?', a: 'The company that runs the model refused or failed. OpenRouter only passes the message on. With code 429 it was busy: choose another model or wait a little.' },
        { q: 'Why does it say rate limited when I have only sent one message?', a: 'Because the limit belongs to the provider behind the free model, and other people are using it too. Your own allowance is not touched.' },
        { q: 'Does a second OpenRouter account give more free requests?', a: 'No. OpenRouter says that more accounts or keys do not change the limits.' },
    ],
};

export const COPILOT_LIMIT: Article = {
    slug: 'copilot-limit-reached-vs-code',
    title: 'Copilot Free Limit Reached in VS Code? What to Do',
    description:
        'Copilot says you reached your limit in VS Code. How to tell a short rate limit from the monthly one, the exact day it resets, and free ways to keep going.',
    h1: 'GitHub Copilot limit reached: when it resets and what to use until then',
    dek: 'There are two different limits. One goes away in minutes. The other waits for the 1st of the month.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Copilot Free starts again on the 1st of every month, at 00:00 UTC.** That is 5:30 in the morning in India. If the message says you are being rate limited, that is a different thing, and it usually goes away if you wait. Until then you can keep coding with a free key.',
        ),
        art({
            kind: 'sides',
            sides: [
                { title: 'Rate limit', tone: 'good', items: ['Too much in a short time', 'Wait a little and try again', 'Your month is not used up'] },
                { title: 'Monthly limit', tone: 'bad', items: ['The free allowance is finished', 'Starts again on the 1st', 'Waiting an hour does nothing'] },
            ],
        }),
        h2('What do you get free each month?'),
        table(
            ['Part of Copilot Free', 'How much'],
            [
                ['Suggestions while you type', '2,000 a month'],
                ['Chat and agent', 'A small allowance of AI credits'],
                ['Choosing the model', 'Copilot chooses for you'],
            ],
        ),
        p(
            `That is GitHub’s own [page about the free plan](${COPILOT_BILLING}). Suggestions and chat are counted apart, so one can still work when the other has stopped. Its page on [usage limits](${COPILOT_LIMITS}) says short limits are temporary.`,
        ),
        h2('When does Copilot reset?'),
        art({
            kind: 'clock',
            title: 'On the 1st of the month, at midnight UTC',
            hour: 0,
            places: [
                ['India', '5:30 am on the 1st'],
                ['London', 'midnight (1:00 am in summer)'],
                ['New York', '7:00 pm the evening before'],
            ],
        }),
        h2('See how much is left'),
        ol([
            'Look at the **Copilot icon** in the bar at the bottom of VS Code.',
            'Press it. A small window shows what you have used this month.',
            'If suggestions are left and chat is not, you can go on typing with suggestions.',
        ]),
        h2('Three free ways to carry on today'),
        art({
            kind: 'choose',
            ask: 'What do you need until the 1st?',
            ways: [
                { when: 'An agent that does whole tasks', go: 'FreeAgentCoder: no account, a daily free trial, then free keys' },
                { when: 'VS Code’s own chat', go: 'Add your own free key to it' },
                { when: 'Nothing sent to the internet', go: 'A local model with Ollama' },
            ],
        }),
        ul([
            `[FreeAgentCoder](${MARKETPLACE}) is a free agent for VS Code. It works beside Copilot, so you do not need to remove anything.`,
            'VS Code’s chat accepts keys from other companies. [Here are the steps](/use-your-own-api-key-in-vs-code).',
            '[Ollama](/ollama-vs-code-agent) has no limit, but needs a strong computer.',
        ]),
        OURS,
    ],
    faq: [
        { q: 'Does the Copilot limit reset every day?', a: 'No. The free allowance is for a calendar month and starts again on the 1st, at 00:00 UTC. Only short rate limits go away sooner.' },
        { q: 'Can I use another AI in VS Code beside Copilot?', a: 'Yes. Extensions such as FreeAgentCoder have their own panel and their own limits, and Copilot stays as it is.' },
        { q: 'Does a new GitHub account get around the limit?', a: 'Do not do that. It is against GitHub’s rules to use more than one free account, and you can lose both. A free API key from Gemini or Groq is the simple way.' },
    ],
};

export const LEAKED_KEY: Article = {
    slug: 'api-key-leaked',
    title: 'API Key Leaked on GitHub? Do These 5 Things Now',
    description:
        'Pushed an API key to GitHub, or Google says your Gemini key was reported as leaked? What to do in the next five minutes, in the right order, in pictures.',
    h1: 'I leaked an API key on GitHub. What do I do now?',
    dek: 'Do not start by deleting the file. Switch the key off first. Everything else can wait five minutes.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Switch the key off now, before you touch your code.** Programs search public GitHub all day and find new keys within minutes. Deleting the file does not help, because the key stays in the history of the project. Only a key that is switched off is safe.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'button', label: 'Delete key', beside: ['my-key'] }, title: 'Switch the old key off', text: 'On the website you got it from. This is the step that makes you safe.' },
                { screen: { type: 'button', label: 'Create key' }, title: 'Make a new key', text: 'Do not paste it into your code this time.' },
                { screen: { type: 'files', names: ['my-app', '  .env', '  .gitignore', '  src'], pick: 1 }, title: 'Put it in .env', text: 'And write .env in the file .gitignore, so git leaves it out.' },
                { screen: { type: 'done', text: 'Look at your usage page' }, title: 'Check nobody used it', text: 'Look for requests that are not yours.' },
            ],
        }),
        h2('Where do I switch it off?'),
        table(
            ['Key', 'Starts with', 'Page'],
            [
                ['Gemini', '`AIza` or `AQ.`', '[Google AI Studio](/go/gemini)'],
                ['Groq', '`gsk_`', '[Groq keys](/go/groq)'],
                ['OpenRouter', '`sk-or-`', '[OpenRouter keys](/go/openrouter)'],
                ['OpenAI', '`sk-`', '[OpenAI keys](/go/openai)'],
                ['Anthropic', '`sk-ant-`', '[Anthropic keys](/go/anthropic)'],
            ],
        ),
        h2('"Your API key was reported as leaked"'),
        p(
            'If Gemini answers with **403** and these words, Google found your key in public and has already blocked it. The key cannot be repaired. Make a new one in [AI Studio](/go/gemini), then look for the place the old one was public. It may be a repository, a web page, or an app that has the key in its JavaScript.',
        ),
        h2('What does not work'),
        art({
            kind: 'sides',
            sides: [
                { title: 'This makes you safe', tone: 'good', items: ['Switching the key off', 'A new key, kept out of the code', 'Checking what was used'] },
                { title: 'This does not', tone: 'bad', items: ['Deleting the file', 'A new commit without the key', 'Making the repository private', 'Deleting the repository'] },
            ],
        }),
        p(`GitHub’s [own guide](${LEAK_STEPS}) says the same: switch the secret off first. Cleaning the history comes later, and is often not needed once the key is dead.`),
        h2('Keep the next key safe'),
        ol([
            'Make a file called `.env` and write `GEMINI_API_KEY=your-key` in it.',
            'Write `.env` on a line of its own in `.gitignore`, **before** your first commit.',
            'In your code, read it by name: `process.env.GEMINI_API_KEY`.',
            'On your host (Vercel, Netlify, Render), add the same name under Environment Variables.',
            'Never use a key in code that runs in the browser. Anyone can read it there. Call the AI from a server.',
        ]),
        p(
            `In [FreeAgentCoder](${MARKETPLACE}) your keys never go in a file at all. They stay encrypted in VS Code’s own secret storage. If a key is in one of your files, it is hidden before the file is sent to the AI.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'I deleted the commit. Is the key safe now?', a: 'No. Someone may already have copied it, and old commits can still be opened. Switch the key off.' },
        { q: 'How fast are leaked keys found?', a: 'Within minutes on a public repository. That is why the first step is always to switch the key off.' },
        { q: 'Does this matter for a free key?', a: 'Yes. Others can use up your free limit, and if billing is ever on for that project, they spend your money.' },
        { q: 'Why did GitHub block my push?', a: 'It is called push protection. GitHub saw something that looks like a key. Take it out of the commit, then push again.' },
    ],
};

export const GROQ_KEY: Article = {
    slug: 'free-groq-api-key',
    title: 'How to Get a Free Groq API Key (No Card, 2 Minutes)',
    description:
        'Get a free Groq API key in two minutes with no card: where to press, what the free limits are, how to test the key, and how to use it in VS Code.',
    h1: 'How to get a free Groq API key',
    dek: 'No card, no waiting list. Four steps in pictures, then how to check that it works.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p('**Yes, a Groq API key is free, and it does not cost money to keep.** Sign in at console.groq.com, press Create API Key, copy it, and paste it where you need it. You only see the key once, so copy it before you close the window.'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'browser', url: 'console.groq.com/keys', text: 'Sign in' }, title: 'Open the keys page', text: 'Use your Google or GitHub account, or an email address.' },
                { screen: { type: 'button', label: 'Create API Key', beside: ['API Keys'] }, title: 'Press Create API Key', text: 'Give it a name you will know later, such as “vs code”.' },
                { screen: { type: 'field', label: 'Your new key', value: 'gsk_••••••••••••' }, title: 'Copy it now', text: 'It is shown only once. If you lose it, make another.' },
                { screen: { type: 'done', text: 'Paste it where you need it' }, title: 'Use it', text: 'In VS Code, in your app, or in a test like the one below.' },
            ],
        }),
        p('Open it here: [the Groq keys page](/go/groq).'),
        h2('Does the free key have a limit?'),
        p(
            `Yes: so many requests and tokens a minute, and so many a day. The numbers are different for each model and they do change, so look at **Limits** in your own Groq settings. Groq’s [public table](${GROQ_LIMITS}) is a summary. Limits belong to your **organisation**, so a second key in the same account does not give you more.`,
        ),
        h2('Test the key in one minute'),
        p('Open a terminal and ask Groq which models you can use:'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['$ curl https://api.groq.com/openai/v1/models -H "Authorization: Bearer gsk_…"', '{ "object": "list", "data": [ …'] }, title: 'A list comes back', text: 'The key works. Copy any “id” from the list as your model name.' },
                { screen: { type: 'terminal', lines: ['{ "error": {', '  "code": "invalid_api_key" } }'] }, title: 'Or an error 401', text: 'The key is wrong or cut off. Copy it again, all of it.' },
            ],
        }),
        h2('Use it in VS Code'),
        ol([
            `Install [FreeAgentCoder](${MARKETPLACE}).`,
            'Open Settings → API Keys and paste the key. It is recognised by its first letters.',
            'Ask something small: "What does this file do?"',
        ]),
        p('Groq is the fastest free key, but it refuses very big requests. For large tasks add a [free Gemini key](/free-gemini-api-key-vs-code) too. [How to use Groq in VS Code](/groq-vs-code) explains error 413.'),
        h2('What the errors mean'),
        table(
            ['Error', 'Meaning', 'Fix'],
            [
                ['401', 'The key is wrong', 'Copy it again, or make a new one'],
                ['413', 'This one request is too big', 'Send fewer files, or start a new chat'],
                ['429', 'You passed a limit', 'Wait as long as `retry-after` says'],
                ['503', 'Groq is busy', 'Try again in a moment'],
            ],
        ),
        p(`From Groq’s pages about [errors](${GROQ_ERRORS}) and [getting started](${GROQ_START}).`),
        OURS,
    ],
    faq: [
        { q: 'Does a Groq API key cost money?', a: 'No. The key is free and needs no card. You are held to free limits, and when you pass one you get error 429, not a bill.' },
        { q: 'Where is my Groq API key?', a: 'On console.groq.com under API Keys. The full key is shown only when you make it. If you did not copy it, delete it and create another.' },
        { q: 'What does a Groq API key look like?', a: 'It starts with gsk_ and is followed by a long row of letters and numbers.' },
        { q: 'Is Groq the same as Grok?', a: 'No. Groq is a company that runs open models very fast. Grok is a family of models from another company, and its keys do not work here.' },
    ],
};

export const VSC_OWN_KEY: Article = {
    slug: 'use-your-own-api-key-in-vs-code',
    title: 'Use Your Own API Key in VS Code Chat (BYOK), Free',
    description:
        'Bring your own API key to VS Code chat (BYOK): the steps in pictures, which providers work, what still needs GitHub, and how to do it with a free key.',
    h1: 'How to use your own API key in VS Code (BYOK)',
    dek: 'VS Code’s chat accepts a key from another company. It takes a minute, and the key can be a free one.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Run the command "Chat: Manage Language Models", press Add Models, choose your provider and paste the key.** The new models then appear in the model list of the chat. This is called BYOK, "bring your own key". It does not use your Copilot allowance.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'field', label: 'Ctrl + Shift + P', value: '>Manage Language Models' }, title: 'Open the command', text: 'On a Mac press Cmd + Shift + P.' },
                { screen: { type: 'menu', items: ['Anthropic', 'Gemini', 'OpenAI', 'Custom Endpoint'], pick: 1 }, title: 'Press Add Models', text: 'Then choose the company your key is from.' },
                { screen: { type: 'field', label: 'API key', value: '••••••••••••••••' }, title: 'Paste the key', text: 'Give the group a name first, such as “my free key”.' },
                { screen: { type: 'chat', you: 'Explain this file', it: 'This file reads…' }, title: 'Choose the model and ask', text: 'It is now in the list under the chat box.' },
            ],
        }),
        p(`These are the steps in [VS Code’s own guide](${VSC_MODELS}). The list of companies is on its page about [model providers](${VSC_PROVIDERS}).`),
        h2('Which free keys work?'),
        table(
            ['Key', 'Cost', 'Choose in the list'],
            [
                ['[Gemini](/free-gemini-api-key-vs-code)', 'Free, no card', 'Gemini. Nothing more to fill in'],
                ['[Groq](/free-groq-api-key)', 'Free, no card', 'Custom Endpoint'],
                ['[OpenRouter](/openrouter-free-models-for-coding)', 'Free models end in `:free`', 'Custom Endpoint, if it is not in your list'],
            ],
        ),
        p('**Custom Endpoint** takes one more step. Choose the type Chat Completions, and VS Code opens a small file. Write the name and the address of the model there, then save:'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'terminal', lines: ['"id": "openai/gpt-oss-120b",', '"url": "https://api.groq.com/openai/v1/chat/completions",', '"toolCalling": true'] }, title: 'For Groq', text: 'Copy the id from Groq’s list of models.' },
                { screen: { type: 'terminal', lines: ['"id": "openrouter/free",', '"url": "https://openrouter.ai/api/v1/chat/completions",', '"toolCalling": true'] }, title: 'For OpenRouter', text: 'openrouter/free picks a free model that is up.' },
            ],
        }),
        h2('What still needs GitHub'),
        art({
            kind: 'sides',
            sides: [
                { title: 'Works with your key', tone: 'good', items: ['Asking in chat', 'Editing files with the agent', 'Any model that can use tools'] },
                { title: 'Does not', tone: 'bad', items: ['Grey suggestions while you type: those need a GitHub account', 'Models that cannot use tools: they do not appear for the agent'] },
            ],
        }),
        h2('The model does not appear. Why?'),
        ul([
            '**It cannot use tools.** An agent needs tools to read and change files, so VS Code hides models without them. Choose another.',
            '**The key was cut off when you copied it.** Remove the group and add it again.',
            '**You use the Copilot agent.** Your own models appear there only after you switch on the setting `chat.agentHost.byokModels.enabled`.',
            '**You are on a work computer.** The company can switch this feature off.',
            '**The free limit is used up.** [When each one starts again](/ai-coding-tools-free-limits-reset).',
        ]),
        h2('Or an agent that was made for free keys'),
        p(
            `In VS Code’s chat you choose one model, and when its free limit ends the work stops. [FreeAgentCoder](${MARKETPLACE}) takes several free keys at once and moves to the next when one runs out. It needs no account, and it tests its own work before it says done. Both can be installed at the same time.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is BYOK in VS Code free?', a: 'The feature is free. What you pay depends on the key: Gemini and Groq keys and the :free models of OpenRouter cost nothing within their limits.' },
        { q: 'Do I need a Copilot subscription to use my own key?', a: 'No. Chat with your own key does not use a Copilot plan. Suggestions while you type still need a GitHub account.' },
        { q: 'Is my key safe there?', a: 'VS Code keeps it in its secret storage on your computer, not in your project. Never put a key in settings.json or in a file that goes to GitHub.' },
    ],
};

export const OLLAMA_AGENT: Article = {
    slug: 'ollama-vs-code-agent',
    title: 'Ollama as an Agent in VS Code: Setup That Works',
    description:
        'Use Ollama as a coding agent in VS Code: the steps, the context setting everyone misses, how strong your computer must be, and what to do when it is slow.',
    h1: 'How to use Ollama as a coding agent in VS Code',
    dek: 'No key, no limit, no internet. It works if you do two things right: a model that can use tools, and a larger context.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Install Ollama, download a model that can use tools, raise its context to 64k, then connect it to VS Code.** The context is the step most people miss. Ollama starts with a small one, the agent’s instructions fill it, and the model forgets your question.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'browser', url: 'ollama.com/download', text: 'Download' }, title: 'Install Ollama', text: 'For Windows, Mac or Linux.' },
                { screen: { type: 'terminal', lines: ['> ollama pull qwen3.6', 'pulling manifest', 'success'] }, title: 'Get a model', text: 'Choose one marked “tools” on Ollama’s site.' },
                { screen: { type: 'field', label: 'Settings → Context length', value: '64k' }, title: 'Raise the context', text: 'Without this the agent gets lost after one or two steps.' },
                { screen: { type: 'menu', items: ['Copilot', 'Ollama', 'Gemini'], pick: 1 }, title: 'Connect it in VS Code', text: 'Install the official Ollama extension, then choose the model in chat.' },
            ],
        }),
        p(`This is from [Ollama’s own page for VS Code](${OLLAMA_VSC}), which asks for VS Code 1.127 or newer and a context of at least 64k. The older Ollama entry inside VS Code is being replaced by that extension.`),
        h2('Is my computer strong enough?'),
        art(
            {
                kind: 'bars',
                title: 'Memory a coding agent needs, roughly',
                bars: [
                    { name: 'A small model, for questions', share: 25, value: 'about 10 GB' },
                    { name: 'A good all-round model', share: 58, value: 'about 23 GB' },
                    { name: 'A normal laptop has', share: 40, value: '16 GB, shared with everything else' },
                ],
            },
            'The first two are from Cline’s guide to local models. Memory on the graphics card counts most.',
        ),
        p('On a laptop with no separate graphics card, a local agent works but is slow: a step can take minutes. For questions about one file it is fine.'),
        h2('It does not work. What now?'),
        table(
            ['What you see', 'Why', 'Fix'],
            [
                ['The model is not in the list', 'VS Code has not looked again', 'Run the command "Ollama: Refresh Models"'],
                ['It answers, but never changes a file', 'The model cannot use tools', 'Choose one marked “tools”'],
                ['It forgets what you asked', 'The context is too small', 'Set 64k and start it again'],
                ['It takes minutes for each step', 'The model does not fit in the graphics card', 'Take a smaller model'],
                ['Connection refused', 'Ollama is not running', 'Open the Ollama app, or run `ollama serve`'],
            ],
        ),
        h2('Other agents that work with Ollama'),
        ul([
            '**Cline:** in its settings choose Ollama as the API provider. It has [a guide to local models](https://docs.cline.bot/running-models-locally/overview).',
            `**FreeAgentCoder** (ours): the VS Code extension has **no local models**. It runs on free keys and a free trial. If your code must stay on your computer, use one of the ways above.`,
        ]),
        h2('Local or a free key?'),
        art({
            kind: 'choose',
            ask: 'What matters most to you?',
            ways: [
                { when: 'My code must never leave my computer', go: 'Ollama' },
                { when: 'Good results on a normal laptop', go: 'An agent on a free Gemini or Groq key' },
                { when: 'Work on a train or a plane', go: 'Ollama, with the model downloaded before' },
            ],
        }),
        p(`For the second one, [FreeAgentCoder](${MARKETPLACE}) starts without a key, and [a free Gemini key](/free-gemini-api-key-vs-code) takes a minute.`),
        OURS,
    ],
    faq: [
        { q: 'Is Ollama free for coding?', a: 'Yes. Models that run on your own computer cost nothing and have no daily limit. The price is memory and speed.' },
        { q: 'Which Ollama model is best for a VS Code agent?', a: 'One that supports tools and fits in your memory. Ollama’s own VS Code page uses qwen3.6 as its example.' },
        { q: 'Can it work without internet?', a: 'Yes. Once the model is downloaded, the agent and the model both run on your computer.' },
        { q: 'Why is Ollama so slow in agent mode?', a: 'An agent sends its instructions, your files and the whole conversation at every step. If the model does not fit in the memory of the graphics card, each step takes far longer.' },
    ],
};

export const NO_LOGIN: Article = {
    slug: 'ai-extension-vs-code-without-login',
    title: 'AI Extension for VS Code Without Login: 3 That Work',
    description:
        'Three ways to use AI in VS Code without a login or an account: an agent with a free trial, your own free key, and a local model. Steps and limits for each.',
    h1: 'AI in VS Code without a login',
    dek: 'No account, no email, no card. Three ways that work today, and what each one can really do.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Yes, you can use AI in VS Code without an account.** The quickest is an extension with a free trial: install it and type. For more work, add a free key. If nothing may leave your computer, run a local model. GitHub Copilot is not on this list, because it always asks you to sign in.',
        ),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'button', label: 'Install', beside: ['FreeAgentCoder'] }, title: 'Install the extension', text: 'In VS Code open Extensions and search for “FreeAgentCoder”.' },
                { screen: { type: 'chat', you: 'Explain this project' }, title: 'Open it and type', text: 'No window asks you to sign in.' },
                { screen: { type: 'done', text: 'It answers, or does the work' }, title: 'That is all', text: 'The first tasks each day run on a free trial.' },
            ],
        }),
        h2('The three ways, side by side'),
        table(
            ['', 'Account', 'Key', 'Best for', 'Limit'],
            [
                [`[FreeAgentCoder](${MARKETPLACE}), free trial`, 'None', 'None', 'Trying it now', 'A small number of tasks a day'],
                ['FreeAgentCoder or Cline with a free key', 'One, at the company that gives the key', 'Free', 'Real work every day', 'The free limit of the key'],
                ['A local model with [Ollama](/ollama-vs-code-agent)', 'None', 'None', 'Private code', 'None, but it needs a strong computer'],
            ],
        ),
        h2('What happens to my code?'),
        art({
            kind: 'sides',
            sides: [
                { title: 'Free trial', tone: 'plain', items: ['Your question and the files it needs go through our server to the AI company', 'We count the requests and do not keep the content'] },
                { title: 'Your own key', tone: 'plain', items: ['VS Code talks to the AI company directly', 'We see nothing'] },
                { title: 'Local model', tone: 'good', items: ['Nothing leaves your computer', 'Works without internet'] },
            ],
        }),
        p('The full list of what is sent and where is on our [privacy page](/privacy).'),
        h2('When you want more than the free trial'),
        ol([
            'Get a [free Gemini key](/free-gemini-api-key-vs-code). You need a Google account for that, but not in VS Code.',
            'Or get a [free Groq key](/free-groq-api-key), with an email address.',
            'Paste it in Settings → API Keys. It stays on your computer.',
        ]),
        h2('And without VS Code?'),
        p('If you only want to build something quickly, [Fyxable](/fyxable) runs in the browser and also needs no account. [More about website builders without a sign-up](/free-ai-website-builder-no-sign-up).'),
        OURS,
    ],
    faq: [
        { q: 'Can I use GitHub Copilot without signing in?', a: 'No. Copilot needs a GitHub account, also on the free plan.' },
        { q: 'Is there a completely free AI extension for VS Code without login?', a: 'Yes. FreeAgentCoder is free and open source and starts without an account or a key. After the daily free trial it runs on free keys.' },
        { q: 'Can I get a free Gemini API key without a login?', a: 'No. Google gives keys only to a Google account. Any key that is offered to you without one belongs to somebody else, so do not use it.' },
    ],
};

export const UNDO_AI: Article = {
    slug: 'undo-ai-changes-vs-code',
    title: 'How to Undo AI Changes in VS Code (Even After Save)',
    description:
        'The AI broke your code? How to undo AI changes in VS Code: one file, one task or everything, also after you saved, with Copilot, Cline, git or no git at all.',
    h1: 'How to undo what the AI changed in VS Code',
    dek: 'Do not press Ctrl + Z fifty times. There are four ways back, and one of them works even if you never used git.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**First, stop the AI. Then use its own Undo, not Ctrl + Z.** Ctrl + Z goes back in one file only, and an agent changes many. If its Undo is gone, use Source Control, or VS Code’s Timeline, which keeps old copies of your files even without git.',
        ),
        art({
            kind: 'choose',
            ask: 'Where are you now?',
            ways: [
                { when: 'The AI has just finished', go: 'Press Undo in its panel' },
                { when: 'I use git and had committed before', go: 'Source Control → Discard Changes' },
                { when: 'No git, and I already saved', go: 'Timeline, file by file' },
                { when: 'I closed VS Code since then', go: 'Timeline or git still work' },
            ],
        }),
        h2('Way 1: the Undo of the tool you used'),
        table(
            ['Tool', 'Where', 'Goes back'],
            [
                ['Copilot in VS Code', 'Undo, or hover over an older message → Restore Checkpoint', 'One change, one file or all of them'],
                ['FreeAgentCoder', 'The Undo button when a task ends, or type "undo"', 'The whole task, with what its commands changed'],
                ['Cline', 'Restore, beside each step', 'To that step'],
            ],
        ),
        p(`One thing to know about Copilot: files changed by a **command** are not in its list. VS Code’s [own page](${VSC_REVIEW}) says so. For those, use way 2.`),
        h2('Way 2: Source Control, if you use git'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'files', names: ['Changes', '  app.js', '  style.css', '  index.html'], pick: 1 }, title: 'Open Source Control', text: 'Press Ctrl + Shift + G. You see every file that changed.' },
                { screen: { type: 'terminal', lines: ['- const total = 0;', '+ const total = null;'] }, title: 'Press a file to compare', text: 'Red is before, green is what the AI wrote.' },
                { screen: { type: 'button', label: 'Discard Changes', beside: ['app.js'] }, title: 'Discard what is wrong', text: 'This also removes your own changes in that file, so look first.' },
            ],
        }),
        h2('Way 3: Timeline, with no git at all'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'files', names: ['Explorer', '  app.js', 'Outline', 'Timeline'], pick: 3 }, title: 'Open the file, then Timeline', text: 'It is at the bottom of the file list on the left.' },
                { screen: { type: 'menu', items: ['File Saved · now', 'File Saved · 10 min', 'File Saved · 1 hour'], pick: 1 }, title: 'Choose an older copy', text: 'VS Code keeps one each time a file is saved.' },
                { screen: { type: 'button', label: 'Restore Contents' }, title: 'Right-click that copy', text: 'Then choose Restore Contents.' },
            ],
        }),
        p('Timeline works for one file at a time. A file the AI **deleted** can come back too: run the command "Local History: Find Entry to Restore".'),
        h2('So it does not happen again'),
        ul([
            '**Commit before every AI task.** Then the worst case is one press of a button.',
            '**Ask for one thing at a time.** A small change is easy to check.',
            '**Read the list of changed files** before you say yes to the next step.',
        ]),
        p(
            `[FreeAgentCoder](${MARKETPLACE}) does the first one for you. It keeps a copy of the project before each task, in a place of its own, so it works without git and never touches your repository.`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Can I undo AI changes after I saved the file?', a: 'Yes. Use the Undo of the AI tool, Source Control, or Timeline in the file list. Saving does not remove any of them.' },
        { q: 'Can I get back a file the AI deleted?', a: 'Often. Try the tool’s Undo first, then Source Control. Without git, run the command "Local History: Find Entry to Restore".' },
        { q: 'Does Undo also go back on commands?', a: 'It depends on the tool. Copilot does not list files that a command changed. FreeAgentCoder compares the whole project, so files changed by a command come back too. Nothing can undo what a command did outside the project, such as a change in an online database.' },
    ],
};

export const CLINE_FREE: Article = {
    slug: 'is-cline-free',
    title: 'Is Cline Free? What Changed and What Still Works',
    description:
        'Is Cline free in 2026? The extension is, but Cline accounts and credits end in January 2027. What still works free, the limits, and what to do before then.',
    h1: 'Is Cline free? What still works, and what ends',
    dek: 'The extension is free and stays free. The Cline account, with its credits and free models, is going away.',
    published: READ_ON,
    updated: READ_ON,
    blocks: [
        p(
            '**Yes, the Cline extension is free and open source, and it still works.** You need a key from an AI company, and several are free. What ends is the **Cline account**: new ones closed on 16 December 2026, and credits stop on 15 January 2027, because the team is joining Replit.',
        ),
        art({
            kind: 'sides',
            sides: [
                { title: 'Still free', tone: 'good', items: ['The extension, under the Apache 2.0 licence', 'Your own free key: Gemini, Groq, OpenRouter', 'Local models on your computer'] },
                { title: 'Ending', tone: 'bad', items: ['New Cline accounts: closed 16 December 2026', 'Credits and ClinePass: end 15 January 2027', 'Account data: deleted by 12 February 2027'] },
            ],
        }),
        p(`Those dates are from [Cline’s own page about the move](${CLINE_END}).`),
        h2('How to go on using Cline free'),
        art({
            kind: 'steps',
            steps: [
                { screen: { type: 'browser', url: 'openrouter.ai/keys', text: 'Create key' }, title: 'Get a free key', text: 'OpenRouter, Gemini or Groq. None asks for a card.' },
                { screen: { type: 'menu', items: ['Cline', 'OpenRouter', 'Google Gemini', 'Ollama'], pick: 1 }, title: 'Change the API provider', text: 'In Cline press the settings wheel.' },
                { screen: { type: 'field', label: 'Model', value: 'openrouter/free' }, title: 'Choose a free model', text: 'On OpenRouter it is openrouter/free, or an ID that ends in :free.' },
            ],
        }),
        h2('What are the free limits then?'),
        table(
            ['Key', 'Free limit', 'Good to know'],
            [
                ['OpenRouter', '20 requests a minute, 50 a day', 'Cline sends one for each step'],
                ['Gemini', 'Different for each model', '[How to see yours](/free-gemini-api-key-vs-code)'],
                ['Groq', 'So many tokens a minute', 'Fast, but [refuses big requests](/groq-vs-code)'],
                ['Local model', 'None', 'The smallest needs about 10 GB of memory'],
            ],
        ),
        h2('Do this before 15 January 2027'),
        ol([
            '**Look at your credits** in your Cline account, and read the page above for what happens to them.',
            '**Change the provider** in the extension from Cline to your own key.',
            '**Save your rules.** The files in `.clinerules` are in your project, so they stay with you.',
        ]),
        h2('Stay or move?'),
        art({
            kind: 'choose',
            ask: 'What do you want?',
            ways: [
                { when: 'I like Cline and one key is enough', go: 'Stay. Use your own key' },
                { when: 'My free limit runs out in the middle of tasks', go: 'An agent that uses several free keys' },
                { when: 'I want to start with no key at all', go: 'An agent with a free trial' },
            ],
        }),
        p(
            `The last two are what we built [FreeAgentCoder](${MARKETPLACE}) for. When one free key runs out, the task goes on with the next. We compare it with the others in [Cline alternatives for VS Code](/cline-alternative-vs-code).`,
        ),
        OURS,
    ],
    faq: [
        { q: 'Is Cline shutting down?', a: 'The company’s accounts and credits are. The extension stays open source and works with your own key or a local model.' },
        { q: 'Does Cline have a free tier?', a: 'The extension has no price. Its free models came with a Cline account, and those accounts are ending. With your own free key you use the free limits of that company.' },
        { q: 'Which free API key works with Cline?', a: 'Gemini, Groq and OpenRouter all work. On OpenRouter choose openrouter/free or a model that ends in :free.' },
    ],
};
