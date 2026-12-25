import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { SiteFooter } from '@/components/SiteFooter';
import { SiteNav } from '@/components/SiteNav';
import { signInWith } from '@/lib/account/setup';
import { canonical, CONTACT_EMAIL } from '@/lib/site';

export const metadata: Metadata = {
    title: { absolute: 'Privacy policy · FreeAgentCoder and Fyx' },
    description: 'What FreeAgentCoder and its desktop sidekick Fyx keep on your computer, what they send, what is never collected, and how long anything is kept.',
    alternates: { canonical: canonical('/privacy') },
};

/** The day this policy last changed: update it with every change below. */
const UPDATED = '25 December 2026';
/** Accounts on Fyxable are described from the day they can be made (lib/account). */
const ACCOUNTS = signInWith().length > 0;

function Section({ title, id, children }: { title: string; id?: string; children: ReactNode }) {
    return (
        <section id={id} className="mt-10 scroll-mt-24">
            <h2 className="font-display text-xl font-semibold tracking-tight text-fg">{title}</h2>
            {children}
        </section>
    );
}

const P = ({ children }: { children: ReactNode }) => <p className="mt-4 text-[15px] leading-relaxed text-muted">{children}</p>;
const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-fg">{children}</strong>;
const Mail = ({ children }: { children: ReactNode }) => (
    <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-fg underline underline-offset-4">
        {children}
    </a>
);

function List({ items }: { items: ReactNode[] }) {
    return (
        <ul className="mt-4 space-y-2">
            {items.map((item, i) => (
                <li key={i} className="flex gap-2.5 text-[15px] leading-relaxed text-muted">
                    <span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
                    <span>{item}</span>
                </li>
            ))}
        </ul>
    );
}

const KEPT: [string, string][] = [
    ['What you type and the code sent with it, on the free trial', 'Not kept. It passes through to the AI provider and the answer passes back.'],
    ['Free-trial counts for one person or one network, for the daily limits', '2 days'],
    ['Daily totals, and the daily lists of hashed trial ids and random install ids behind the admin counts', 'Up to 90 days'],
    ['Weekly totals (numbers only, no ids)', 'Kept, to compare weeks'],
    ['The welcome bonus record for a hashed trial id', '180 days'],
    ['A marker that a hashed trial id has used the trial before, so it is not counted as new again', 'Up to 10 years'],
    ['Anonymous usage counts: the latest report of an install', '60 days'],
    ['Anonymous learning records (task outcomes, never code or prompts), while counts are on', 'Until deleted'],
    ['Voice-to-text and Fyx question counts', '2 days for one person; daily totals up to 40 days'],
    ['Error log of the free trial (provider errors with keys hidden, never prompts)', '14 days'],
    ['Picture search: the hourly limit, and results cached under a hash of the search', '2 hours and 24 hours'],
    ['Fyx answers you reported (only the newest 500 are kept)', '1 year'],
    ...(ACCOUNTS ? ([['A Fyxable account: your name, email address and the projects you saved online', 'Until you delete them']] as [string, string][]) : []),
];

/**
 * The privacy policy for FreeAgentCoder (the VS Code extension), Fyx (its desktop sidekick) and this site, written from
 * what the code does. Keep it in step with the code: telemetry (freeagentcoder/src/telemetry), the trial
 * (lib/extTrial.ts, lib/trialHandler.ts), learning (lib/learning.ts) and Fyx's files (~/.freeagentcoder).
 */
export default function PrivacyPage() {
    return (
        <>
            <SiteNav />
            <main className="mx-auto max-w-3xl px-4 pb-20 sm:px-6">
                <article className="pt-10">
                    <p className="text-[12px] font-semibold uppercase tracking-wider text-accent">Privacy</p>
                    <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-fg sm:text-4xl">Privacy policy</h1>
                    <p className="mt-4 text-lg leading-relaxed text-muted">
                        For FreeAgentCoder, the VS Code extension; Fyx, its desktop sidekick; and this website. In short: your code, your mail and your files stay on your
                        computer unless you ask an AI model to work on them, and we never collect who you are{ACCOUNTS && ', unless you choose to log in to Fyxable'}.
                    </p>
                    <p className="mt-3 text-[12.5px] text-faint">Updated {UPDATED}</p>

                    <Section title="What stays on your computer">
                        <List
                            items={[
                                <>
                                    <B>Fyx&rsquo;s mail digest.</B> Fyx reads your Gmail itself, from your computer, and sorts it there without any AI. The text of your mail is never sent to an AI
                                    model and never reaches us. A to-do Fyx makes from a mail carries that mail&rsquo;s subject, and to-dos can go with your questions (see the next section).
                                </>,
                                <>
                                    <B>Reminders and to-dos</B>, and the dates Fyx finds in your mail and notes, are kept in the <code className="rounded bg-code px-1 py-px font-mono text-[13px] text-fg">.freeagentcoder</code>{' '}
                                    folder in your home folder.
                                </>,
                                <>
                                    <B>&ldquo;Hey Fyx&rdquo;</B> listens with Windows&rsquo; own offline speech recognizer. Nothing it hears leaves your computer until it wakes and you ask something.
                                </>,
                                <>
                                    <B>Fyx&rsquo;s spoken replies</B> are made on your computer when you use the downloaded voice or Windows&rsquo; own voice. If you choose a Groq or Gemini voice, the
                                    reply text is sent to that provider to be spoken. Turning what you <em>say</em> into words is different: see the next section.
                                </>,
                                <>
                                    <B>Settings</B> for Fyx (in the same folder) and for the extension (in VS Code&rsquo;s own storage). API keys you add are kept in VS Code&rsquo;s secret storage;
                                    keys Fyx shares with the extension, and your Gmail app password, are kept encrypted.
                                </>,
                                <>
                                    <B>Your code and your projects.</B> The extension reads and edits files on your computer. Screenshots you take with Fyx are saved in that folder too.
                                </>,
                            ]}
                        />
                    </Section>

                    <Section title="What is sent, and where">
                        <List
                            items={[
                                <>
                                    <B>Requests to AI models.</B> When you give the agent a task, your request and the code it needs go to an AI model. With your own key, they go straight from your
                                    computer to that provider. On the free trial, they go through our service (this site or our Cloudflare Worker) to a provider such as Google Gemini, Groq, NVIDIA,
                                    OpenRouter or another in our pool. The provider sees our server, not your address, and handles the text under its own terms; for free tiers, these can include using
                                    it to improve their models. Do not send passwords or other secrets to any AI model.
                                </>,
                                <>
                                    <B>The free trial&rsquo;s id.</B> Trial requests carry a random id made on your install, so the daily allowance works. We store it only as a one-way hash, with a hash
                                    of your network address for the per-network limit. We never store the address itself.
                                </>,
                                <>
                                    <B>Voice to text in Fyx.</B> When you speak to Fyx, the sound goes to Groq&rsquo;s speech model to become words, with your project names as spelling hints:
                                    through our service on the free allowance, or directly with your own Groq key. We keep only a count, never the sound or the words.
                                </>,
                                <>
                                    <B>Fyx questions</B> go to an AI model the same way as free-trial requests, with their own daily allowance, or straight to Groq or Gemini with your own key. So
                                    Fyx can answer about your day, each question carries up to 12 open to-dos, your project names, what FreeAgentCoder is doing and the last few turns of the chat.
                                </>,
                                <>
                                    <B>Reporting an answer.</B> If you press Report on a Fyx answer, the question, the answer, the reason you picked, your note and the Fyx version are sent to us,
                                    with a one-way hash of your network address to limit abuse. Nothing is sent unless you press Send.
                                </>,
                                <>
                                    <B>Weather and downloads.</B> For the weather card, Fyx sends the city you chose to Open-Meteo. The voice for spoken replies is downloaded from Hugging Face. The
                                    copy of Fyx installed from our website checks GitHub for updates; the Microsoft Store copy is updated by the Store.
                                </>,
                                <>
                                    <B>Anonymous usage counts, only if you say yes.</B> Off until you agree, and never asked or sent when VS Code&rsquo;s own telemetry is off. They hold a random
                                    install id, version numbers, your operating system, how many keys you have and from which providers (never the keys), how many tasks ran and what stopped them,
                                    the kind of each task (a build, a fix, a question) and how many tokens it used, whether your very first task finished, and whether Fyx is used. While counts are on, free-trial requests also carry that random install id, so a person using both the trial and their own keys is
                                    counted once, and the extension sends anonymous learning records (task outcomes, error types, lessons with names removed). Never code, file names, prompts or keys.
                                </>,
                                <>
                                    <B>Picture search</B> for decks and pages sends your search words through our site to Pexels, Pixabay or Unsplash.
                                </>,
                                <>
                                    <B>Feedback</B> opens a pre-filled GitHub issue in your browser; nothing is sent until you submit it yourself.
                                </>,
                            ]}
                        />
                        <P>
                            <B>To turn counts off</B>, run <B>FreeAgentCoder: Anonymous Usage Data</B> from VS Code&rsquo;s command palette and choose <B>Stop sending</B>. Turning it off also
                            deletes any learning records not yet sent. Turning off telemetry for the whole of VS Code (the <code className="rounded bg-code px-1 py-px font-mono text-[13px] text-fg">telemetry.telemetryLevel</code> setting) stops it too.
                        </P>
                    </Section>

                    {ACCOUNTS && (
                        <Section title="Accounts on Fyxable" id="accounts">
                            <P>
                                Everything works without an account. If you log in to Fyxable, our app builder in the browser, with GitHub or Google, your projects are saved online so that you can carry on
                                with them on another computer.
                            </P>
                            <List
                                items={[
                                    <>
                                        <B>What we get from GitHub or Google:</B> your name and a confirmed email address, once, when you log in. No password, no access to your repositories, mail or
                                        files. The permission they give us is used for that and not kept.
                                    </>,
                                    <>
                                        <B>What is saved:</B> your name, your email address, and the projects you work on while logged in: their files, their title and the conversation about them. API
                                        keys are never saved, and files named .env stay on your computer.
                                    </>,
                                    <>
                                        <B>What it is used for:</B> to give your projects back to you. We do not send you mail, and nothing is sold or shared. If you tick &ldquo;Help improve
                                        Fyxable&rdquo; we may read the titles of your projects, without your name, to see what people make. It is off until you tick it.
                                    </>,
                                    <>
                                        <B>One cookie</B> keeps you logged in for up to 60 days after your last visit. It holds a random number for your account, not your name.
                                    </>,
                                    <>
                                        <B>To delete it all:</B> open Account in Fyxable and choose Delete my account. Your account and every project saved online are deleted at once. The copies in your
                                        browser stay until you delete them there.
                                    </>,
                                ]}
                            />
                        </Section>
                    )}

                    <Section title="What is never collected">
                        <List
                            items={[
                                ACCOUNTS ? 'Your name or email address, unless you log in to Fyxable.' : 'Your name, email address or any account: there are no accounts.',
                                'Your network address in readable form: only a one-way hash, for the per-network limit.',
                                'Your mail. To-dos and reminders are kept only on your computer; when they go with a question they pass through to the AI provider and are not stored by us.',
                                'Your code, file names, prompts or API keys in the usage counts or learning records.',
                                'Recordings of your voice: sound sent for voice to text is passed through, not stored.',
                                'Advertising or tracking cookies, and nothing is sold to anyone.',
                            ]}
                        />
                    </Section>

                    <Section title="How long things are kept">
                        <div className="scroll-thin mt-5 overflow-x-auto rounded-lg border border-line">
                            <table className="w-full text-[14px]">
                                <thead>
                                    <tr className="bg-panel text-left">
                                        <th className="px-3 py-2 font-medium text-fg">What</th>
                                        <th className="px-3 py-2 font-medium text-fg">How long</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {KEPT.map(([what, long]) => (
                                        <tr key={what} className="border-t border-line align-top">
                                            <td className="px-3 py-2 text-muted">{what}</td>
                                            <td className="px-3 py-2 font-medium text-fg">{long}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <P>Files on your computer stay until you delete them. AI providers keep what they receive under their own policies.</P>
                    </Section>

                    <Section title="Answers are written by AI">
                        <P>
                            FreeAgentCoder and Fyx answer with AI models. Their answers, code, summaries and reminders can be wrong, incomplete or out of date. Check anything that matters, review
                            code before you ship it, and keep backups of your work.
                        </P>
                    </Section>

                    <Section title="How to delete your data">
                        <List
                            items={[
                                <>
                                    <B>On your computer:</B> delete the <code className="rounded bg-code px-1 py-px font-mono text-[13px] text-fg">.freeagentcoder</code> folder in your home folder
                                    to remove Fyx&rsquo;s mail digest, to-dos, settings and screenshots, and the <code className="rounded bg-code px-1 py-px font-mono text-[13px] text-fg">Fyx</code>{' '}
                                    folder in your AppData\Roaming folder, then uninstall Fyx and the extension. Remove API keys from the extension&rsquo;s key settings first if you want them gone
                                    from VS Code&rsquo;s secret storage.
                                </>,
                                <>
                                    <B>Usage counts:</B> turn them off as above; what was sent expires on the schedule above.
                                </>,
                                <>
                                    <B>On our side:</B> {ACCOUNTS ? 'a Fyxable account is deleted in Fyxable itself, under Account. Apart from that ' : ''}we hold no name or email, so we cannot look you up. To have records removed sooner, <Mail>write to us</Mail> with your install id, shown by{' '}
                                    <B>FreeAgentCoder: Anonymous Usage Data</B> then <B>Show me what is sent</B>.
                                </>,
                            ]}
                        />
                    </Section>

                    <Section title="Changes and contact">
                        <P>If this policy changes, the new version is posted here with a new date.</P>
                        <P>
                            <B>FreeAgentCoder</B> and <B>Fyx</B> come from one small, independent maker.
                            <br />
                            Contact: <Mail>{CONTACT_EMAIL}</Mail>
                        </P>
                    </Section>
                </article>
            </main>
            <SiteFooter />
        </>
    );
}
