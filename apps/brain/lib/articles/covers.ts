import type { Cover } from './art';

/** The poster of every guide. test/guide-art.test.ts checks that none is missing and that its files are there. */
export const COVERS: Record<string, Cover> = {
    // Fix an error or a limit
    'gemini-api-429-resource-exhausted': { scene: 'gate', big: '429', small: 'Gemini says the quota is used up', field: 'orange' },
    'openrouter-429-provider-returned-error': { scene: 'gate', big: '429', small: 'Your limit, or the provider’s?', field: 'teal' },
    'gemini-api-key-starts-with-aq': { scene: 'key', big: 'AQ.', small: 'The new kind of Gemini key', field: 'mint' },
    'copilot-limit-reached-vs-code': { scene: 'gauge', big: 'Limit reached', small: 'When Copilot Free starts again', field: 'peach' },
    'api-key-leaked': { scene: 'leak', big: 'Key leaked?', small: 'Do this first', field: 'rose' },
    'ai-coding-tools-free-limits-reset': { scene: 'clock', big: 'Reset', small: 'When each free limit starts again', field: 'orange' },
    'nvidia-nim-429-slow': { scene: 'gate', big: '429', small: 'NVIDIA refuses, or never answers', field: 'mint' },
    'gemini-api-503-overloaded': { scene: 'gauge', big: '503', small: 'Gemini is overloaded', field: 'peach' },
    'groq-vs-code': { scene: 'plug', big: 'Groq', small: 'in VS Code, without error 413', field: 'yellow' },
    'openrouter-no-endpoints-tool-use': { scene: 'plug', big: 'No tools', small: 'Pick a model that can use them', field: 'peach' },
    'openrouter-no-endpoints-matching-data-policy': { scene: 'shield', big: 'Data policy', small: 'One OpenRouter switch blocks it', field: 'teal' },
    'openrouter-error-codes': { scene: 'map', big: '401 402 502', small: 'Every OpenRouter code, fixed', field: 'orange' },
    'gemini-api-403-permission-denied': { scene: 'gate', big: '403', small: 'Gemini says no: which of the four?', field: 'rose' },
    'multiple-gemini-api-keys': { scene: 'keys', big: 'More keys', small: 'Do they give more free requests?', field: 'yellow' },
    'cursor-free-plan-limit-reset': { scene: 'clock', big: 'Cursor resets', small: 'and when it does not', field: 'mint' },
    // Start using AI in VS Code
    'how-to-use-ai-in-vs-code-free': { scene: 'chat', big: 'AI in VS Code', small: 'Three free ways to start', field: 'orange' },
    'ai-extension-vs-code-without-login': { scene: 'chat', big: 'No login', small: 'AI in VS Code without an account', field: 'mint' },
    'undo-ai-changes-vs-code': { scene: 'undo', big: 'Undo', small: 'what the AI just did', field: 'yellow' },
    'free-ai-coding-agent-vscode': { scene: 'window', big: 'Free agent', small: 'It plans, edits and tests', field: 'orange' },
    'free-ai-coding-agent-unlimited': { scene: 'gauge', big: 'Unlimited?', small: 'What free really means', field: 'teal' },
    'free-ai-coding-agent-for-students': { scene: 'laptop', big: 'Students', small: 'A free agent that explains', field: 'yellow' },
    // Free API keys and models
    'free-groq-api-key': { scene: 'key', big: 'Groq key', small: 'Free, in two minutes', field: 'orange' },
    'use-your-own-api-key-in-vs-code': { scene: 'plug', big: 'Your key', small: 'in VS Code’s own chat', field: 'teal' },
    'ollama-vs-code-agent': { scene: 'laptop', big: 'Ollama', small: 'An agent with no internet', field: 'peach' },
    'best-ollama-model-for-coding': { scene: 'gauge', big: '8, 16, 24 GB', small: 'The Ollama model that fits', field: 'mint' },
    'free-ai-api-keys-for-coding': { scene: 'keys', big: 'Free keys', small: 'Where to get each one', field: 'orange' },
    'free-gemini-api-key-vs-code': { scene: 'key', big: 'Gemini key', small: 'Free, and into VS Code', field: 'yellow' },
    'nvidia-nim-vs-code': { scene: 'plug', big: 'NVIDIA', small: 'NIM models in VS Code', field: 'mint' },
    'openrouter-free-models-for-coding': { scene: 'map', big: 'OpenRouter', small: 'The free models that can code', field: 'peach' },
    'free-ai-api-limits': { scene: 'gauge', big: 'Limits', small: 'What each provider gives you', field: 'yellow' },
    'best-free-ai-for-coding': { scene: 'swap', big: 'Which one?', small: 'The best free AI for coding', field: 'teal' },
    // Open and run a project
    'run-github-project-in-vs-code': { scene: 'terminal', big: 'Run it', small: 'Any GitHub project, in VS Code', field: 'orange' },
    'localhost-refused-to-connect': { scene: 'plug', big: 'Refused', small: 'Nothing answers at localhost', field: 'rose' },
    'port-3000-already-in-use': { scene: 'terminal', big: 'Port 3000', small: 'is taken. Free it in a minute', field: 'teal' },
    'npm-ps1-cannot-be-loaded-running-scripts-disabled': { scene: 'terminal', big: 'npm.ps1', small: 'Scripts disabled? One line fixes it', field: 'peach' },
    'download-replit-project-vs-code': { scene: 'box', big: 'Replit', small: 'to VS Code, as a zip', field: 'yellow' },
    'open-bolt-project-vs-code': { scene: 'box', big: 'Bolt', small: 'to VS Code, and running', field: 'mint' },
    'run-google-ai-studio-app-locally': { scene: 'laptop', big: 'AI Studio', small: 'Run your app at home', field: 'orange' },
    'firebase-studio-shutdown-vs-code': { scene: 'box', big: 'Save it', small: 'Firebase Studio is closing', field: 'peach' },
    'move-off-lovable-keep-building-free': { scene: 'swap', big: 'Lovable', small: 'to VS Code, still free', field: 'yellow' },
    // Make a website
    'free-ai-website-builder-no-sign-up': { scene: 'page', big: 'No sign‑up', small: 'A website from one sentence', field: 'orange' },
    'free-ai-html-code-generator': { scene: 'code', big: 'HTML', small: 'Describe it, then download it', field: 'peach' },
    // Moving from another tool
    'is-cline-free': { scene: 'gauge', big: 'Is Cline free?', small: 'Yes, but the account goes', field: 'yellow' },
    'is-kilo-code-free': { scene: 'gauge', big: 'Is Kilo free?', small: 'Yes, if you choose the model', field: 'teal' },
    'gemini-code-assist-alternative-vs-code': { scene: 'swap', big: 'Switched off', small: 'After Gemini Code Assist', field: 'orange' },
    'cline-alternative-vs-code': { scene: 'swap', big: 'After Cline', small: 'Agents that stay in VS Code', field: 'mint' },
    'roo-code-alternative': { scene: 'swap', big: 'Roo Code', small: 'What to use now', field: 'peach' },
    'continue-dev-alternative-vs-code': { scene: 'swap', big: 'Continue', small: 'What to use now', field: 'teal' },
    'free-codex-alternative-vs-code': { scene: 'terminal', big: 'Codex', small: 'Free alternatives in VS Code', field: 'yellow' },
    'free-copilot-alternative': { scene: 'chat', big: 'Copilot', small: 'A free alternative', field: 'orange' },
    'free-cursor-alternative': { scene: 'window', big: 'Cursor', small: 'A free alternative, in VS Code', field: 'mint' },
    'free-claude-code-alternative': { scene: 'terminal', big: 'Claude Code', small: 'A free alternative', field: 'peach' },
    // Understand a codebase
    'is-github-project-safe': { scene: 'shield', big: 'Is it safe?', small: 'Check a repo before you run it', field: 'mint' },
    'understand-any-github-repo': { scene: 'map', big: 'Read a repo', small: 'you did not write', field: 'orange' },
    'chat-with-github-repo': { scene: 'chat', big: 'Ask a repo', small: 'Chat with any GitHub project', field: 'yellow' },
    'code-change-impact-analysis': { scene: 'map', big: 'What breaks?', small: 'See it before you change it', field: 'peach' },
};

/** What is on a poster, for who cannot see it. */
export const coverWords = (cover: Cover) => `${cover.big.replace('‑', '-')}: ${cover.small}`;

export const coverUrl = (slug: string, width: 800 | 1600 = 1600) => `/media/guides/${slug}-${width}.webp`;
