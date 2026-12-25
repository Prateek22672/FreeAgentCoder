import type { Art } from './art';

/**
 * Drawings for the guides that were written before there were any (24 and 25 December 2026): under which heading, or
 * straight after the opening when `in` is empty. They say what the text beside them says, never more.
 */
export const GUIDE_ART: Record<string, { in: string; art: Art; caption?: string }[]> = {
    'ai-coding-tools-free-limits-reset': [
        {
            in: 'What to do until it comes back',
            art: {
                kind: 'choose',
                ask: 'When does it come back?',
                ways: [
                    { when: 'In a few minutes', go: 'Wait. It was a short rate limit' },
                    { when: 'Tomorrow or next week', go: 'Use a free key from another company until then' },
                    { when: 'On the 1st of next month', go: 'Set up a second tool. It takes a few minutes' },
                ],
            },
        },
    ],
    'gemini-api-503-overloaded': [
        {
            in: '',
            art: {
                kind: 'message',
                from: 'Gemini API · error 503',
                lines: [
                    { text: '"code": 503, "status": "UNAVAILABLE"', note: 'Google’s side is full. It is not your key.' },
                    { text: 'The model is overloaded. Please try again later.', note: 'This one model. Another one often answers at once.' },
                ],
            },
        },
        {
            in: 'In the middle of a coding task',
            art: {
                kind: 'chain',
                nodes: [
                    { name: 'Gemini Flash', state: 'busy', note: '503: overloaded' },
                    { name: 'Another Gemini model', state: 'ok', note: 'The same key works' },
                    { name: 'Groq or NVIDIA', state: 'ok', note: 'If all of Gemini is busy' },
                ],
            },
        },
    ],
    'nvidia-nim-429-slow': [
        {
            in: 'Which error do you have?',
            art: {
                kind: 'choose',
                ask: 'What does NVIDIA answer?',
                ways: [
                    { when: '429 Too Many Requests', go: 'Change the model, or wait' },
                    { when: 'Nothing, for minutes', go: 'Cancel, and use a smaller model' },
                    { when: '401 or 403', go: 'Make a new key. It starts with nvapi-' },
                ],
            },
        },
    ],
    'openrouter-no-endpoints-tool-use': [
        {
            in: '',
            art: {
                kind: 'message',
                from: 'OpenRouter · error 404',
                lines: [
                    { text: 'No endpoints found', note: 'No server behind this model can do what was asked.' },
                    { text: 'that support tool use', note: 'An agent needs tools to read and change files. This model has none.' },
                ],
            },
        },
    ],
    'groq-vs-code': [
        {
            in: 'Why "413 Request too large" happens',
            art: {
                kind: 'bars',
                title: 'One request of an agent, beside the limit for a whole minute',
                bars: [
                    { name: 'What the agent sent', share: 94, value: '14,137 tokens' },
                    { name: 'What Groq allowed in a minute', share: 80, value: '12,000 tokens' },
                ],
            },
            caption: 'The numbers are from the message quoted below. Waiting does not make the request smaller.',
        },
    ],
    'cursor-free-plan-limit-reset': [
        {
            in: 'Which one do you have?',
            art: {
                kind: 'sides',
                sides: [
                    { title: 'Newer account', tone: 'good', items: ['The X Subscription, Free', 'Comes back every week', 'The date is under Usage'] },
                    { title: 'Older account', tone: 'plain', items: ['Hobby, or the original Free plan', 'Comes back every month, from your sign-up day', 'The date is under Billing'] },
                ],
            },
        },
    ],
    'multiple-gemini-api-keys': [
        {
            in: '',
            art: {
                kind: 'sides',
                sides: [
                    { title: 'Ten keys, one project', tone: 'bad', items: ['All ten share one free limit', 'When it is gone, all ten say 429'] },
                    { title: 'One key each from three companies', tone: 'good', items: ['Three free limits', 'When one is gone, two are left'] },
                ],
            },
        },
    ],
    'free-gemini-api-key-vs-code': [
        {
            in: 'Get the key',
            art: {
                kind: 'steps',
                steps: [
                    { screen: { type: 'browser', url: 'aistudio.google.com/apikey', text: 'Sign in with Google' }, title: 'Open the keys page', text: 'A personal account is fine.' },
                    { screen: { type: 'button', label: 'Create API key', beside: ['API keys'] }, title: 'Press Create API key', text: 'Let it make a project if it asks. No billing.' },
                    { screen: { type: 'field', label: 'Your new key', value: 'AQ.••••••••••••' }, title: 'Copy all of it', text: 'New keys start with AQ. Older ones with AIza.' },
                ],
            },
        },
    ],
    'free-ai-api-keys-for-coding': [
        {
            in: 'How to combine them',
            art: {
                kind: 'chain',
                nodes: [
                    { name: 'Gemini', state: 'ok', note: 'Large projects' },
                    { name: 'Groq', state: 'ok', note: 'Small, fast jobs' },
                    { name: 'NVIDIA, OpenRouter', state: 'ok', note: 'When the others are used up' },
                ],
            },
        },
    ],
    'nvidia-nim-vs-code': [
        {
            in: 'Step 1: get a free NVIDIA API key',
            art: {
                kind: 'steps',
                steps: [
                    { screen: { type: 'browser', url: 'build.nvidia.com', text: 'Choose a model' }, title: 'Open a model page', text: 'One that has a free endpoint.' },
                    { screen: { type: 'button', label: 'Get API Key' }, title: 'Press Get API Key', text: 'Sign in, or make an account with your email.' },
                    { screen: { type: 'field', label: 'Generate Key', value: 'nvapi-••••••••••' }, title: 'Generate and copy it', text: 'It must start with nvapi-.' },
                ],
            },
        },
    ],
    'openrouter-free-models-for-coding': [
        {
            in: 'The limits, in plain words',
            art: {
                kind: 'clock',
                title: 'The free day starts again at 00:00 UTC',
                hour: 0,
                places: [
                    ['India', '5:30 am'],
                    ['London', 'midnight (1:00 am in summer)'],
                    ['New York', '7:00 pm (8:00 pm in summer)'],
                ],
            },
        },
    ],
    'free-ai-coding-agent-unlimited': [
        {
            in: 'How far free limits really go',
            art: {
                kind: 'bars',
                title: 'Requests one task needs, from a day of 50',
                bars: [
                    { name: 'A small fix', share: 22, value: '5 to 15' },
                    { name: 'A new feature', share: 45, value: '30 or more' },
                    { name: 'One free day on OpenRouter', share: 68, value: '50' },
                ],
            },
        },
    ],
    'how-to-use-ai-in-vs-code-free': [
        {
            in: 'Which one should you pick?',
            art: {
                kind: 'choose',
                ask: 'What do you want from it?',
                ways: [
                    { when: 'Suggestions while I type', go: 'GitHub Copilot Free' },
                    { when: 'Something that does the whole task', go: 'FreeAgentCoder: no account, a free trial, then free keys' },
                    { when: 'Nothing sent to the internet', go: 'A local model' },
                ],
            },
        },
    ],
    'run-google-ai-studio-app-locally': [
        {
            in: 'Step 2: run it',
            art: {
                kind: 'steps',
                steps: [
                    { screen: { type: 'files', names: ['my-app', '  .env.local', '  index.html', '  package.json'], pick: 1 }, title: 'Add your key', text: 'In .env.local: GEMINI_API_KEY= and your key.' },
                    { screen: { type: 'terminal', lines: ['> npm install', '> npm run dev'] }, title: 'Install and start', text: 'In the folder with package.json.' },
                    { screen: { type: 'browser', url: 'http://localhost:…', text: 'Your app' }, title: 'Open the address', text: 'Use the one the terminal shows.' },
                ],
            },
        },
    ],
    'firebase-studio-shutdown-vs-code': [
        {
            in: 'Move it to VS Code',
            art: {
                kind: 'steps',
                steps: [
                    { screen: { type: 'button', label: 'Move now' }, title: 'Press Move now', text: 'At the top of your workspace.' },
                    { screen: { type: 'menu', items: ['Zip and Download'], pick: 0 }, title: 'Zip and Download', text: 'Then unzip it on your computer.' },
                    { screen: { type: 'files', names: ['my-app', '  .env', '  package.json', '  src'], pick: 1 }, title: 'Look for .env', text: 'Without it the app does not work. Copy it by hand if it is missing.' },
                    { screen: { type: 'terminal', lines: ['> npm install', '> npm run dev'] }, title: 'Start it in VS Code', text: 'Then test signing in.' },
                ],
            },
        },
    ],
    'move-off-lovable-keep-building-free': [
        {
            in: 'Step 1 — get the code out',
            art: {
                kind: 'steps',
                steps: [
                    { screen: { type: 'menu', items: ['More', 'Developer', 'Git', 'GitHub'], pick: 3 }, title: 'Connect GitHub in Lovable', text: 'More → Developer → Git → GitHub.' },
                    { screen: { type: 'files', names: ['your-project', '  package.json', '  src'], pick: 2 }, title: 'Look that the code is there', text: 'On GitHub you should see src and package.json.' },
                    { screen: { type: 'terminal', lines: ['> git clone https://github.com/', '  you/your-project'] }, title: 'Bring it to your computer', text: 'Now you own a copy, whatever happens to your credits.' },
                ],
            },
        },
    ],
    'gemini-code-assist-alternative-vs-code': [
        {
            in: 'Which replacement should you choose?',
            art: {
                kind: 'choose',
                ask: 'How do you want to go on?',
                ways: [
                    { when: 'With Google’s own tool', go: 'Install Antigravity' },
                    { when: 'With Gemini, and a tool I choose', go: 'A free Gemini API key in an extension' },
                ],
            },
        },
    ],
    'cline-alternative-vs-code': [
        {
            in: 'What changes, and when',
            art: {
                kind: 'chain',
                nodes: [
                    { name: '16 December 2026', state: 'busy', note: 'No new accounts' },
                    { name: '15 January 2027', state: 'off', note: 'Credits and sign-in stop' },
                    { name: '12 February 2027', state: 'off', note: 'Account data is deleted' },
                ],
            },
        },
    ],
    'understand-any-github-repo': [
        {
            in: '4. Follow one action from start to end',
            art: {
                kind: 'chain',
                nodes: [
                    { name: 'Signed in?', state: 'ok', note: 'If not, stop' },
                    { name: 'Which plan?', state: 'ok', note: 'Free: at most 3 posts' },
                    { name: 'Title valid?', state: 'ok', note: 'If not, say so' },
                    { name: 'Save it', state: 'ok', note: 'Send back the new ID' },
                ],
            },
        },
    ],
    'code-change-impact-analysis': [
        {
            in: 'Three levels of certainty, kept apart',
            art: {
                kind: 'chain',
                nodes: [
                    { name: 'Detected', state: 'ok', note: 'The file names what you change' },
                    { name: 'Inferred', state: 'busy', note: 'It imports such a file' },
                    { name: 'Estimated', state: 'off', note: 'How much, and how risky' },
                ],
            },
        },
    ],
};
