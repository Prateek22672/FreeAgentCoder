/**
 * Long-form SEO pages: one topic per real search query, kept factual and consistent with the rest of the site.
 * Carried over from apps/site with the same slugs, so their URLs keep working after the move.
 */
import type { Art } from './art';

export type Block =
  | { type: 'p'; text: string }
  | { type: 'h2'; text: string; id?: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'callout'; text: string }
  /** A drawn picture in real text (components/guide/Art.tsx). */
  | { type: 'art'; art: Art; caption?: string }
  /** OpenRouter's free models, read from OpenRouter when the page is made (lib/openrouterFree.ts). */
  | { type: 'free-models' };

export interface Article {
  slug: string;
  /** <title>. Kept under ~60 characters where possible. */
  title: string;
  /** Meta description, ~150-160 characters. */
  description: string;
  h1: string;
  dek: string;
  /** The day it first went up, when known. */
  published?: string;
  updated: string;
  blocks: Block[];
  faq: { q: string; a: string }[];
}

const p = (text: string): Block => ({ type: 'p', text });
const h2 = (text: string): Block => ({ type: 'h2', text });
const ul = (items: string[]): Block => ({ type: 'ul', items });
const ol = (items: string[]): Block => ({ type: 'ol', items });
const table = (headers: string[], rows: string[][]): Block => ({ type: 'table', headers, rows });
const callout = (text: string): Block => ({ type: 'callout', text });

export const COPILOT_ALTERNATIVE: Article = {
  slug: 'free-copilot-alternative',
  title: 'A Free GitHub Copilot Alternative for VS Code',
  description:
    'A free GitHub Copilot alternative for VS Code: an open-source agent that edits, runs and tests your code on free Gemini, Groq, NVIDIA or OpenRouter keys.',
  h1: 'A free alternative to GitHub Copilot',
  dek: "GitHub Copilot's free tier has monthly limits, and more means a subscription. FreeAgentCoder is free, open source, and runs on API keys you can get for free in about a minute.",
  updated: '2026-12-25',
  blocks: [
    p('If you want an AI coding assistant in VS Code without paying a monthly fee, the usual options are a local model (slow on most laptops, and weaker than the big hosted ones) or a subscription like GitHub Copilot, Cursor or Claude Code. FreeAgentCoder is a third option: it is a free, MIT-licensed VS Code extension that runs on API keys you bring yourself — several providers give those keys away free.'),
    h2('The core difference: subscription vs. bring your own key'),
    table(
      ['', 'GitHub Copilot', 'FreeAgentCoder'],
      [
        ['Cost', 'A free plan with monthly limits; paid plans for more', 'Free. MIT licensed. No plan to upgrade to.'],
        ['What the free plan gives', '2,000 completions a month and a small allowance of AI credits for chat and agent work', 'A daily free trial, then the free limits of your own keys'],
        ['Choosing the model', 'On the free plan, Copilot chooses for you', 'You choose, or leave it on Auto'],
        ['What you connect', "Your GitHub account (Copilot's own models)", 'Your own API keys — Gemini, Groq, NVIDIA, OpenRouter (free), or OpenAI/Anthropic (paid, optional)'],
        ['Usage limits', 'Set by your Copilot plan', "Set by whichever provider's free tier you're using — add more keys to raise the ceiling yourself"],
        ['Where keys/tokens live', "GitHub's servers", "Your device only, encrypted in VS Code's Secret Storage"],
      ],
    ),
    p('The figures for Copilot Free come from [GitHub’s own page](https://docs.github.com/en/copilot/concepts/billing-and-usage/individuals/billing), read on 25 December 2026. Its allowance resets at the start of each calendar month.'),
    p("This isn't a spec-for-spec Copilot clone — Copilot has deep GitHub integration and inline completions tuned over years by a large team. FreeAgentCoder is an agent: it plans a task, reads and edits files across your project, runs your build and tests, and keeps going until they pass, rather than only suggesting the next line as you type."),
    h2('What you get for free'),
    ul([
      'A real agent, not just autocomplete: it explores your project, makes a plan, edits multiple files, runs your tests, and fixes what breaks.',
      'Automatic failover across every key you add — when one provider rate-limits you, the next takes over mid-task.',
      "Senior mode for bigger asks: an environment check, a stack playbook, required quality checks, and an honest report of what passed and what didn't.",
      'Attachments: paste a screenshot, a PDF or a long spec and it reads it before it starts.',
      'Everything visible: a live plan, inline diffs, live command output, and one-click undo.',
    ]),
    h2('What it costs you instead of money'),
    ul([
      'A couple of minutes to create a free API key (Gemini, Groq, NVIDIA or OpenRouter all work).',
      'You live inside each provider\'s free-tier limits, though adding a second or third key spreads the load — the extension tells you how many you probably need.',
      "It's newer and smaller than Copilot, with a much smaller team behind it.",
    ]),
    callout('FreeAgentCoder is not affiliated with, endorsed by, or a product of GitHub, Microsoft or any other company named on this page.'),
  ],
  faq: [
    { q: 'Is FreeAgentCoder really free, unlike Copilot?', a: 'Yes. The extension itself is free and MIT licensed with no subscription. You run it on API keys from providers with free tiers (Gemini, Groq, NVIDIA, OpenRouter), so your only cost is whatever that provider charges — which is nothing on their free plans.' },
    { q: 'Can I use it alongside GitHub Copilot?', a: "Yes, they don't conflict. Some people keep Copilot for inline completions and use FreeAgentCoder for larger agentic tasks." },
    { q: 'Do I need a credit card?', a: "No. Gemini, Groq, NVIDIA and OpenRouter all offer API keys with a free tier that needs no card. Cerebras used to, and no longer does — as of September 2026 it is a $5 trial that requires a card and expires after 30 days." },
  ],
};

export const BEST_FREE_AI_CODING: Article = {
  slug: 'best-free-ai-for-coding',
  title: 'Best Free AI for Coding: Gemini, Groq or NVIDIA?',
  description:
    'The free AI APIs worth using for coding in 2026, compared: Gemini, Groq, NVIDIA and OpenRouter, with speed, context, limits, and which to pick for each task.',
  h1: 'The best free AI for coding: Gemini, Groq, NVIDIA or OpenRouter?',
  dek: "There isn't one best free model for coding — there's a best one for each kind of task. Here's how the free tiers actually differ, and why using more than one at once beats picking just one.",
  updated: '2026-12-25',
  blocks: [
    p('**Start with Gemini, then add Groq.** Gemini takes on large jobs because it can read a whole project at once. Groq answers small questions in a second or two. Both are free and need no card, and their limits are separate. Add NVIDIA or OpenRouter as a reserve.'),
    table(
      ['Provider', 'Best at', 'Watch out for'],
      [
        ['Gemini', 'Large, complex, multi-file work — 1M-token context', "Daily quota; doesn't report rate-limit headers"],
        ['Groq', 'Very fast answers to quick questions and small edits', '8,000 tokens a minute, so [big requests are refused](/groq-vs-code)'],
        ['Cerebras', 'Fast, but no longer free: $5 trial, card required, 30 days', 'Per-minute request limit'],
        ['Mistral', 'Strong models, but a paid API', 'Its free plan works only in its own web console, so a key needs billing'],
        ['NVIDIA', 'Large open models for longer tasks', 'For testing and prototypes only; models are added and removed often'],
        ['OpenRouter', 'Free models from several model makers behind one key', 'Daily request limit; quality varies by which free model is available'],
      ],
    ),
    h2('Why one key is never enough'),
    p("Every free tier has a ceiling, and you'll hit it in the middle of something eventually — that's the actual complaint people have with free AI coding tools, not model quality. The fix isn't picking the single 'best' provider, it's holding keys from two or three of them so a rate limit on one just hands the task to the next."),
    h2('A routing strategy that costs nothing'),
    ul([
      'Quick questions, small edits, "explain this function": Groq — it answers in a second or two, free.',
      'Builds, debugging, multi-file changes: Gemini, for its context window and daily (not per-minute) quota.',
      "Backup capacity: NVIDIA and OpenRouter, so a rate limit on your main keys doesn't stop the task.",
    ]),
    p('FreeAgentCoder automates exactly this: it classifies each request as quick or complex and routes it accordingly, then fails over to your next key the moment one is rate-limited — so the strategy above happens without you thinking about it.'),
    h2('A rough sizing rule'),
    p('For steady daily use, two to three keys from two different providers is usually enough to stop noticing rate limits. If your tasks are large (long multi-file builds), weight that toward Gemini; if they are short and frequent, weight it toward Groq.'),
    callout('Free-tier limits change often. Check each provider\'s own pricing page for current numbers before planning around an exact figure.'),
  ],
  faq: [
    { q: 'Which is fastest for coding?', a: "Groq and Cerebras are both built for low-latency inference and answer in roughly a second or two, but only Groq is still free. It is noticeably faster than Gemini for short requests, though Gemini's larger context window wins on big, complex tasks." },
    { q: "Do I have to pick just one provider?", a: "No — and you shouldn't. Using two or three free keys from different providers, with something switching between them automatically, is what actually removes rate-limit friction." },
    { q: 'Is a paid key ever worth it?', a: "Only if the free tiers genuinely aren't enough for how much you code. FreeAgentCoder only reaches for a paid OpenAI or Anthropic key automatically when you have no free key active." },
  ],
};

export const EXISTING_ARTICLES = [COPILOT_ALTERNATIVE, BEST_FREE_AI_CODING];
