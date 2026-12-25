/**
 * Every picture and video on the site, in one place: the file, its size and what is in it. The files are built by
 * scripts/media.mjs from the released extension's own panel and from this site's own pages, so they show what people
 * get. test/media.test.ts checks that each file is there, at the size said here.
 */

export interface Picture {
    /** The file's name in public/media, without its size: `<file>-1600.webp` and `<file>-800.webp`, both 16:10. */
    file: string;
    /** What the picture shows, for people who cannot see it and for image search. */
    alt: string;
    /** The line under it. */
    caption: string;
}

export const PICTURES = {
    plan: {
        file: 'ai-coding-agent-plan-in-vs-code',
        alt: 'FreeAgentCoder in VS Code working through a four-step plan: two steps are done, one file has been edited, and the tests are next',
        caption: 'FreeAgentCoder shows its plan and ticks off each step. Sample project.',
    },
    start: {
        file: 'get-started-free-ai-agent-vs-code',
        alt: 'The FreeAgentCoder start screen in VS Code, with suggestions such as a portfolio website, a full-stack app and a landing page',
        caption: 'The start screen: type what you want, or pick a suggestion.',
    },
    finished: {
        file: 'ai-agent-finished-task-files-changed',
        alt: 'A finished FreeAgentCoder task in VS Code: the production build passed, four files changed, each with a diff and an undo button',
        caption: 'When it is done you see the checks that passed and every file that changed. Sample project.',
    },
    approve: {
        file: 'ai-agent-asks-before-running-a-command',
        alt: 'FreeAgentCoder in VS Code asking for approval before it runs a database command, with buttons to run, always allow or deny',
        caption: 'You choose what it may do alone. Here it waits for your OK before running a command.',
    },
    keys: {
        file: 'free-ai-api-keys-in-vs-code',
        alt: 'The API Keys page of FreeAgentCoder in VS Code with one free key each from Google Gemini, NVIDIA NIM and Groq',
        caption: 'One free key from each provider. When one is busy or used up, the next takes over. Sample keys.',
    },
    providers: {
        file: 'which-ai-api-providers-are-free',
        alt: 'A list in FreeAgentCoder of AI API providers that are free with no card, Google Gemini, NVIDIA, Groq, OpenRouter and Cohere, and those that need billing first',
        caption: 'The same list is inside the extension, with the day it was last checked.',
    },
    keyGemini: {
        file: 'add-free-gemini-api-key-in-vs-code',
        alt: 'Adding a free Google Gemini API key in FreeAgentCoder for VS Code: the three steps, a button to get the key and a box to paste it in',
        caption: 'Adding a Gemini key: the steps are next to the box you paste it into.',
    },
    keyNvidia: {
        file: 'add-free-nvidia-nim-api-key-in-vs-code',
        alt: 'Adding a free NVIDIA NIM API key in FreeAgentCoder for VS Code: the three steps, a button to get the key and a box to paste it in',
        caption: 'Adding an NVIDIA key. It must start with nvapi-.',
    },
    keyOpenrouter: {
        file: 'add-openrouter-free-models-key-in-vs-code',
        alt: 'Adding an OpenRouter key for free models in FreeAgentCoder for VS Code, with the daily limit and the steps to get the key',
        caption: 'Adding an OpenRouter key, with its free limit in view.',
    },
    learns: {
        file: 'ai-agent-learns-from-corrections',
        alt: 'The Learning page of FreeAgentCoder in VS Code: learning from your own tasks is on, sharing with other users is off',
        caption: 'Correct it once and it keeps a short lesson, on your computer. Sharing is off unless you turn it on.',
    },
    privacy: {
        file: 'what-the-ai-agent-sends-and-keeps',
        alt: 'A FreeAgentCoder page that lists where each thing goes: chats and settings stay on this computer, API keys stay in the system keychain, secrets are masked',
        caption: 'The extension lists what stays on your computer and what is sent, line by line.',
    },
    edit: {
        file: 'ai-agent-editing-code-in-vs-code',
        alt: 'A React component open in VS Code with five new lines from FreeAgentCoder marked in green',
        caption: 'Its edits land in your own files, in the editor you already use. Sample project.',
    },
    tests: {
        file: 'ai-agent-running-tests-in-vs-code',
        alt: 'FreeAgentCoder in VS Code running npm test as the last step of its plan, with 12 tests passed',
        caption: 'The last step is your own tests. Here all 12 pass. Sample project.',
    },
    done: {
        file: 'ai-agent-done-with-undo-in-vs-code',
        alt: 'A finished task in FreeAgentCoder for VS Code: three files changed, with a diff for each and a button to undo everything',
        caption: 'Three files changed, each with a diff. One button undoes the whole task. Sample project.',
    },
    repo: {
        file: 'github-repo-analyzer-overview',
        alt: 'The overview of a public GitHub repository on FreeAgentCoder: 188 files, 95 components, 7 API routes, and the detected stack of Next.js, Prisma and pnpm',
        caption: 'A real result, for the public project shadcn-ui/taxonomy.',
    },
    layers: {
        file: 'codebase-architecture-layers',
        alt: 'The layers of a codebase drawn from its files: UI components, then API routes, then services, with links to the files in each',
        caption: 'The same project, layer by layer. Each line opens the file.',
    },
    impact: {
        file: 'code-change-impact-analysis',
        alt: 'An impact analysis for replacing Prisma with another database: high risk, 46 files that may be affected, and a step-by-step plan',
        caption: 'A real result: replacing the database of shadcn-ui/taxonomy could reach 46 files.',
    },
    fyxable: {
        file: 'fyxable-free-ai-app-builder',
        alt: 'Fyxable, a free AI app builder in the browser, asking “What do you want to make?” with ideas such as a portfolio and a habit tracker',
        caption: 'Fyxable runs in the browser. Say what you want to make and it starts.',
    },
} satisfies Record<string, Picture>;

export type PictureName = keyof typeof PICTURES;

export const pictureUrl = (name: PictureName, width: 800 | 1600 = 1600) => `/media/${PICTURES[name].file}-${width}.webp`;

/** Where a guide's pictures go: at the end of the section with this heading. */
export const GUIDE_PICTURES: Record<string, { in: string; picture: PictureName }[]> = {
    'ai-coding-tools-free-limits-reset': [{ in: 'What to do until it comes back', picture: 'keys' }],
    'gemini-code-assist-alternative-vs-code': [{ in: 'Option 2: keep Gemini, with a free API key', picture: 'keyGemini' }],
    'nvidia-nim-429-slow': [{ in: 'Letting the editor handle it', picture: 'keys' }],
    'groq-vs-code': [{ in: 'Set it up', picture: 'providers' }],
    'multiple-gemini-api-keys': [{ in: 'What to do instead', picture: 'keys' }],
    'run-google-ai-studio-app-locally': [{ in: 'Keep building it, on your computer', picture: 'plan' }],
    'gemini-api-503-overloaded': [{ in: 'In the middle of a coding task', picture: 'finished' }],
    'cursor-free-plan-limit-reset': [{ in: 'What to use until it resets', picture: 'edit' }],
    'openrouter-no-endpoints-tool-use': [{ in: 'Not having to think about it', picture: 'keyOpenrouter' }],
    'understand-any-github-repo': [{ in: 'Do steps 2, 3 and 5 in a few seconds', picture: 'repo' }],
    'firebase-studio-shutdown-vs-code': [{ in: 'Keep the AI help', picture: 'start' }],
    'how-to-use-ai-in-vs-code-free': [{ in: 'Way 2: an AI agent on free API keys, for whole tasks', picture: 'start' }],
    'openrouter-free-models-for-coding': [{ in: 'Use them in VS Code', picture: 'keyOpenrouter' }],
    'nvidia-nim-vs-code': [{ in: 'Step 2: connect it to VS Code', picture: 'keyNvidia' }],
    'cline-alternative-vs-code': [{ in: 'The alternatives', picture: 'approve' }],
    'roo-code-alternative': [{ in: 'Moving to any other tool', picture: 'finished' }],
    'continue-dev-alternative-vs-code': [{ in: 'Moving to FreeAgentCoder', picture: 'approve' }],
    'free-codex-alternative-vs-code': [{ in: 'Free agents that work inside VS Code', picture: 'tests' }],
    'free-ai-coding-agent-unlimited': [{ in: 'Where FreeAgentCoder fits', picture: 'keys' }],
    'free-ai-api-limits': [{ in: 'The ones to cross off your list', picture: 'providers' }],
    'move-off-lovable-keep-building-free': [{ in: 'Step 4 — keep building, without the meter', picture: 'fyxable' }],
    'free-gemini-api-key-vs-code': [
        { in: 'Use it in VS Code', picture: 'keyGemini' },
        { in: 'Keep the key to yourself', picture: 'privacy' },
    ],
    'free-ai-coding-agent-vscode': [
        { in: 'What the agent does', picture: 'plan' },
        { in: 'Why it stays free', picture: 'providers' },
    ],
    'free-claude-code-alternative': [{ in: 'What carries over', picture: 'approve' }],
    'free-cursor-alternative': [{ in: 'What you get', picture: 'edit' }],
    'chat-with-github-repo': [
        { in: 'What you get from one link', picture: 'repo' },
        { in: 'From understanding to a change', picture: 'layers' },
    ],
    'free-ai-api-keys-for-coding': [{ in: 'How to combine them', picture: 'keys' }],
    'free-ai-coding-agent-for-students': [
        { in: 'Built for learning, not just output', picture: 'learns' },
        { in: 'Understand an assignment’s codebase first', picture: 'repo' },
    ],
    'code-change-impact-analysis': [{ in: 'Three levels of certainty, kept apart', picture: 'impact' }],
    'free-copilot-alternative': [{ in: 'What you get for free', picture: 'done' }],
    'best-free-ai-for-coding': [{ in: 'Why one key is never enough', picture: 'keys' }],
};

export interface Chapter {
    /** Seconds from the start. */
    at: number;
    name: string;
    text: string;
}

export interface Video {
    name: string;
    description: string;
    /** File names in public/media. */
    file: string;
    /** The same video cut to the chat panel, big enough to read on a phone. */
    phone?: { file: string; poster: string; width: number; height: number };
    /** The first frame, shown until the video plays; the thumbnail is the frame that says most. */
    poster: string;
    thumbnail: string;
    width: number;
    height: number;
    seconds: number;
    published: string;
    chapters: Chapter[];
}

export const DEMO = {
    name: 'FreeAgentCoder demo: a free AI coding agent finishes a task in VS Code',
    description:
        'One task from start to finish in VS Code. FreeAgentCoder is asked to add a yearly billing switch to a pricing page. It makes a plan, edits the code, runs the project’s tests and lists every file it changed. Silent, 21 seconds, sped up.',
    file: 'freeagentcoder-demo.mp4',
    phone: { file: 'freeagentcoder-demo-phone.mp4', poster: 'freeagentcoder-demo-phone-poster.webp', width: 960, height: 1200 },
    poster: 'freeagentcoder-demo-poster.webp',
    thumbnail: 'freeagentcoder-demo-thumbnail.jpg',
    width: 1920,
    height: 1200,
    seconds: 21,
    published: '2026-12-24',
    chapters: [
        { at: 0, name: 'Ask', text: 'You type what you want in plain words: “Add a yearly billing switch to the pricing page”.' },
        { at: 4.6, name: 'Plan', text: 'It gives a time estimate, writes a plan of four steps, and reads the pricing page before it touches anything.' },
        { at: 7.8, name: 'Edit', text: 'The change lands in the open file. New lines are marked in green.' },
        { at: 12.4, name: 'Test', text: 'It runs the project’s own type check and tests. All 12 tests pass.' },
        { at: 16.6, name: 'Done', text: 'You see the three files it changed, a diff for each, and one button that undoes everything.' },
    ],
} satisfies Video;

export const BUILD: Video = {
    name: 'Build a small business app with a free AI agent, from one sentence',
    description:
        'A fees desk for a tuition class, made from one sentence. FreeAgentCoder picks a design, builds the screens, checks each page and puts the app online on a free plan. Silent, 30 seconds, sped up.',
    file: 'freeagentcoder-build-an-app.mp4',
    poster: 'freeagentcoder-build-an-app-thumbnail.jpg',
    thumbnail: 'freeagentcoder-build-an-app-thumbnail.jpg',
    width: 720,
    height: 1280,
    seconds: 30,
    published: '2026-12-24',
    chapters: [],
};

/** The pictures made for passing on, on the brand page. */
export const POSTERS: { file: string; alt: string; name: string }[] = [
    { file: 'freeagentcoder-plans-edits-runs-tests', name: 'It plans, edits, runs and tests your code', alt: 'FreeAgentCoder poster: “It plans, edits, runs and tests your code”, beside the agent working in VS Code' },
    { file: 'freeagentcoder-install-open-ask', name: 'Install. Open. Ask.', alt: 'FreeAgentCoder poster: “Install. Open. Ask.”, beside the start screen in VS Code' },
    { file: 'freeagentcoder-finished-only-when-it-works', name: 'Finished only when it works', alt: 'FreeAgentCoder poster: “Finished only when it works”, beside a finished task with its checks passed' },
    { file: 'freeagentcoder-four-free-providers', name: 'Four free providers. One agent.', alt: 'FreeAgentCoder poster: “Four free providers. One agent.”, beside the API keys page' },
    { file: 'freeagentcoder-your-code-your-keys', name: 'Your code. Your keys. Your control.', alt: 'FreeAgentCoder poster: “Your code. Your keys. Your control.”, beside the list of what stays on your computer' },
    { file: 'freeagentcoder-correct-it-once', name: 'Correct it once. It remembers.', alt: 'FreeAgentCoder poster: “Correct it once. It remembers.”, beside the Learning page' },
];
