import { spawn } from 'node:child_process';
import { existsSync, rmSync, statSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';
import { toolError, type Tool, type ToolContext, type ToolResult } from '@agentic/core';
import { gitMistake } from '@agentic/core/node';

/**
 * GitHub from inside the editor: create a repository, push a folder to it, and make it public or private.
 *
 * 4 Dec: "create a repo named aws and push the aws-ml folder" could not be done. There was no GitHub CLI and no token,
 * so the model could not create the repository; it tried pushes that stopped for approval each time, and a `git add` of
 * 51 GB of data that GitHub would have refused anyway. This signs in with VS Code's own GitHub account (one click, no
 * CLI, no token to paste), checks the files before uploading, and sends the token only to git's own connection: it is
 * never in a command, the chat or a file.
 */

interface GitHubArgs {
    action: 'create_repo' | 'push' | 'set_visibility';
    /** create_repo: the new name. push and set_visibility: "owner/name", a github.com URL, or a name of the signed-in account. */
    repo?: string;
    private?: boolean;
    description?: string;
    folder?: string;
    message?: string;
    branch?: string;
}

interface Account {
    token: string;
    login: string;
    id: number;
}

const API = 'https://api.github.com';

async function signIn(): Promise<Account> {
    const session = await vscode.authentication.getSession('github', ['repo'], { createIfNone: true });
    const me = await api(session.accessToken, 'GET', '/user');
    if (!me.ok) {
        throw new Error(`GitHub did not accept the sign-in (${me.status}). Sign out of GitHub in VS Code's Accounts menu and try again.`);
    }
    return { token: session.accessToken, login: String(me.body.login), id: Number(me.body.id) };
}

async function api(token: string, method: string, route: string, body?: unknown, signal?: AbortSignal): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
    const res = await fetch(`${API}${route}`, {
        method,
        headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'FreeAgentCoder',
            ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
        parsed = { message: text.slice(0, 200) };
    }
    return { ok: res.ok, status: res.status, body: parsed };
}

/** "owner/name", "https://github.com/owner/name(.git)", or "name" (the signed-in account's). */
function parseRepo(value: string, login: string): { owner: string; name: string } | undefined {
    const cleaned = value.trim().replace(/\.git$/i, '').replace(/\/+$/, '');
    const url = /github\.com[/:]([\w.-]+)\/([\w.-]+)$/i.exec(cleaned);
    if (url) {
        return { owner: url[1]!, name: url[2]! };
    }
    const pair = /^([\w.-]+)\/([\w.-]+)$/.exec(cleaned);
    if (pair) {
        return { owner: pair[1]!, name: pair[2]! };
    }
    return /^[\w.-]+$/.test(cleaned) ? { owner: login, name: cleaned } : undefined;
}

function nameOf(value: string | undefined): string {
    return (value ?? '').trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
}

interface Run {
    code: number | null;
    out: string;
}

/** Runs git with no time limit (a first push of a big project takes minutes); stopped with the task. */
function git(dir: string, args: string[], ctx: ToolContext, env: Record<string, string> = {}, live = false): Promise<Run> {
    return new Promise((resolve) => {
        const child = spawn('git', args, { cwd: dir, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env }, windowsHide: true });
        let out = '';
        const take = (buf: Buffer) => {
            const text = buf.toString('utf8');
            out = (out + text).slice(-20_000);
            if (live) {
                ctx.onOutput?.(text.replace(/\r(?!\n)/g, '\n'));
            }
        };
        child.stdout.on('data', take);
        child.stderr.on('data', take);
        const stop = () => child.kill();
        ctx.signal.addEventListener('abort', stop, { once: true });
        child.on('error', (err) => {
            ctx.signal.removeEventListener('abort', stop);
            resolve({ code: -1, out: `${out}\n${err.message}` });
        });
        child.on('close', (code) => {
            ctx.signal.removeEventListener('abort', stop);
            resolve({ code, out });
        });
    });
}

function lastLines(text: string, n = 8): string {
    return text.split(/\r?\n|\r/).map((l) => l.trim()).filter(Boolean).slice(-n).join('\n');
}

function visibility(isPrivate: unknown): string {
    return isPrivate ? 'private' : 'public';
}

export function githubTool(): Tool<GitHubArgs> {
    return {
        name: 'github',
        description:
            "GitHub through the person's own account (VS Code's GitHub sign-in, no CLI or token needed). " +
            'create_repo: a new repository (private unless they asked for public). ' +
            'push: commit what changed in a folder and push it to a repository; it checks first for files GitHub refuses (over 100 MB, or over 2 GB in one push) and clears a lock file a stopped git run left behind. ' +
            'set_visibility: make a repository public or private, only when the person asked; it always asks them first. ' +
            'Use it instead of gh or git push commands for GitHub.',
        parameters: {
            type: 'object',
            properties: {
                action: { type: 'string', enum: ['create_repo', 'push', 'set_visibility'] },
                repo: { type: 'string', description: 'create_repo: the new name. push, set_visibility: "owner/name", a github.com URL, or just the name' },
                private: { type: 'boolean', description: 'create_repo: default true. set_visibility: true for private, false for public' },
                description: { type: 'string', description: 'create_repo: one line about the project' },
                folder: { type: 'string', description: 'push: the folder to push (default: the project)' },
                message: { type: 'string', description: 'push: the commit message for what changed' },
                branch: { type: 'string', description: 'push: the branch to push to on GitHub (default: the current one, or main)' },
            },
            required: ['action'],
        },
        kind: 'exec',
        label: (a) =>
            a.action === 'create_repo'
                ? `Create GitHub repository ${a.repo ?? ''}${a.private === false ? ' (public)' : ''}`
                : a.action === 'set_visibility'
                  ? `Make ${a.repo ?? 'the repository'} ${a.private === false ? 'public' : 'private'}`
                  : `Push ${a.folder ?? 'the project'} to GitHub${a.repo ? ` (${a.repo})` : ''}`,
        // A push reads as one for the permission rules: asked about unless the person asked for it (in Full auto).
        command: (a) => (a.action === 'push' ? `git push ${a.repo ?? ''}`.trim() : `github ${a.action.replace('_', '-')} ${a.repo ?? ''}`.trim()),
        paths: (a, ws) => (a.action === 'push' ? [ws.resolve(a.folder || '.')] : []),
        confirm: (a) =>
            a.action === 'set_visibility'
                ? a.private === false
                    ? 'makes the repository public: anyone on the internet can see and copy its code'
                    : 'makes the repository private: only you and people you invite can see it'
                : a.action === 'create_repo' && a.private === false
                  ? 'creates a public repository: anyone on the internet can see its code'
                  : undefined,
        async prepare(args, ctx) {
            if (args.action === 'create_repo') {
                const name = nameOf(args.repo);
                if (!name) {
                    return toolError('Give the new repository a name (repo), such as "aws-ml".');
                }
                return { preview: { type: 'text', text: `Create the ${args.private === false ? 'public' : 'private'} repository ${name} on GitHub` }, run: () => createRepo({ ...args, repo: name }, ctx) };
            }
            if (args.action === 'set_visibility') {
                if (!args.repo || typeof args.private !== 'boolean') {
                    return toolError('Give the repository (repo) and private: true or false.');
                }
                return { preview: { type: 'text', text: `Make ${args.repo} ${args.private ? 'private' : 'public'}` }, run: () => setVisibility(args, ctx) };
            }
            if (!args.repo) {
                return toolError('Give the repository to push to (repo): "owner/name", its URL, or the name of a repository on your account. Create it first with create_repo if it is new.');
            }
            const dir = ctx.workspace.resolve(args.folder || '.');
            if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) {
                return toolError(`There is no folder at ${args.folder}.`);
            }
            return { preview: { type: 'text', text: `Commit what changed in ${args.folder || 'the project'} and push it to ${args.repo}` }, run: () => push(args, dir, ctx) };
        },
    };
}

async function createRepo(args: GitHubArgs, ctx: ToolContext): Promise<ToolResult> {
    const me = await signIn();
    const isPrivate = args.private !== false;
    const made = await api(me.token, 'POST', '/user/repos', { name: args.repo, private: isPrivate, description: args.description, auto_init: false }, ctx.signal);
    if (made.ok) {
        return {
            content: `Created ${made.body.full_name} (${visibility(made.body.private)}): ${made.body.html_url}\nIt is empty. Push to it with action push and repo "${made.body.full_name}".${isPrivate ? ' It is private; make it public only if the person asks (set_visibility).' : ''}`,
            summary: `${made.body.full_name} · ${visibility(made.body.private)}`,
        };
    }
    if (made.status === 422) {
        const there = await api(me.token, 'GET', `/repos/${me.login}/${args.repo}`, undefined, ctx.signal);
        if (there.ok) {
            return {
                content: `${there.body.full_name} already exists on this account (${visibility(there.body.private)}): ${there.body.html_url}. Ask the person whether to push to it or pick another name; nothing was changed.`,
                summary: 'already exists',
            };
        }
    }
    return toolError(`GitHub did not create the repository (${made.status}): ${String(made.body.message ?? '')}`);
}

async function setVisibility(args: GitHubArgs, ctx: ToolContext): Promise<ToolResult> {
    const me = await signIn();
    const target = parseRepo(args.repo!, me.login);
    if (!target) {
        return toolError(`"${args.repo}" is not a repository name: give "owner/name" or its URL.`);
    }
    const res = await api(me.token, 'PATCH', `/repos/${target.owner}/${target.name}`, { private: args.private }, ctx.signal);
    if (!res.ok) {
        return toolError(`GitHub did not change it (${res.status}): ${String(res.body.message ?? '')}${res.status === 404 ? ' (no such repository on this account, or no admin rights to it)' : ''}`);
    }
    return { content: `${res.body.full_name} is now ${visibility(res.body.private)}: ${res.body.html_url}`, summary: `now ${visibility(res.body.private)}` };
}

async function push(args: GitHubArgs, dir: string, ctx: ToolContext): Promise<ToolResult> {
    const me = await signIn();
    const target = parseRepo(args.repo!, me.login);
    if (!target) {
        return toolError(`"${args.repo}" is not a repository name: give "owner/name" or its URL.`);
    }
    const shown = args.folder || 'the project';
    const repoInfo = await api(me.token, 'GET', `/repos/${target.owner}/${target.name}`, undefined, ctx.signal);
    if (!repoInfo.ok) {
        return toolError(`${target.owner}/${target.name} is not on GitHub (or this account cannot see it). Create it first with action create_repo, after asking the person whether it should be private or public.`);
    }
    const notes: string[] = [];
    // Its own repository: a folder inside another project's repository gets one of its own.
    if (!existsSync(path.join(dir, '.git'))) {
        const init = await git(dir, ['init', '-b', args.branch || 'main'], ctx);
        if (init.code !== 0) {
            return toolError(`git init failed:\n${lastLines(init.out)}`);
        }
        notes.push(`Started a git repository in ${shown}.`);
    }
    const lock = path.join(dir, '.git', 'index.lock');
    if (existsSync(lock) && Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now()) > 60_000) {
        rmSync(lock, { force: true });
        notes.push('Removed a lock file an earlier, stopped git run had left behind.');
    }
    // Files GitHub would refuse: found before anything is added or uploaded.
    const before = gitMistake('git add -A', dir, 'push to github');
    if (before) {
        return toolError(before.replace(/^Not run: /, 'Nothing was pushed: '));
    }
    ctx.onOutput?.(`Adding the changes in ${shown}…\n`);
    const add = await git(dir, ['add', '-A'], ctx);
    if (add.code !== 0) {
        return toolError(`git add failed:\n${lastLines(add.out)}`);
    }
    const staged = await git(dir, ['diff', '--cached', '--quiet'], ctx);
    const hasHead = (await git(dir, ['rev-parse', '--verify', '--quiet', 'HEAD'], ctx)).code === 0;
    if (staged.code === 1) {
        // Commits need a name and email: the person's GitHub identity (its private no-reply address) when git has none.
        const email = (await git(dir, ['config', 'user.email'], ctx)).out.trim();
        const who = email ? [] : ['-c', `user.name=${me.login}`, '-c', `user.email=${me.id}+${me.login}@users.noreply.github.com`];
        const commit = await git(dir, [...who, 'commit', '-q', '-m', args.message || (hasHead ? 'Update' : 'First commit')], ctx);
        if (commit.code !== 0) {
            return toolError(`git commit failed:\n${lastLines(commit.out)}`);
        }
    } else if (!hasHead) {
        return toolError(`There is nothing to push in ${shown}: no files git keeps (check its .gitignore).`);
    }
    const upload = gitMistake('git push', dir, 'push to github');
    if (upload) {
        return toolError(upload.replace(/^Not run: /, 'Committed, but nothing was pushed: '));
    }
    const url = `https://github.com/${target.owner}/${target.name}.git`;
    const origin = (await git(dir, ['remote', 'get-url', 'origin'], ctx)).out.trim();
    const same = (a: string) => a.replace(/\.git$/i, '').replace(/^git@github\.com:/i, 'https://github.com/').toLowerCase() === url.replace(/\.git$/i, '').toLowerCase();
    let remote = 'origin';
    if (!origin) {
        await git(dir, ['remote', 'add', 'origin', url], ctx);
    } else if (!same(origin)) {
        remote = url;
        notes.push(`Its origin stays ${origin}; this push went to ${url} directly.`);
    }
    const current = (await git(dir, ['rev-parse', '--abbrev-ref', 'HEAD'], ctx)).out.trim();
    const branch = args.branch || (current && current !== 'HEAD' ? current : 'main');
    // The token goes only to git's connection to github.com, as a header in its environment: never in a command or file.
    const auth = Buffer.from(`${me.login}:${me.token}`).toString('base64');
    const env = { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${auth}` };
    ctx.onOutput?.(`Pushing ${branch} to ${target.owner}/${target.name}…\n`);
    const started = Date.now();
    const pushed = await git(dir, ['push', '--progress', ...(remote === 'origin' ? ['-u'] : []), remote, `HEAD:refs/heads/${branch}`], ctx, env, true);
    if (ctx.signal.aborted) {
        return toolError('The push was stopped. Nothing is lost: run it again to carry on.');
    }
    if (pushed.code !== 0) {
        const why = /non-fast-forward|fetch first|rejected/i.test(pushed.out)
            ? ' GitHub has commits this folder does not (the repository is not empty). Ask the person before anything that overwrites them.'
            : /GH001|exceeds GitHub's file size limit|large files/i.test(pushed.out)
              ? ' A file is over 100 MB: leave it out with .gitignore and take it out of the commit.'
              : '';
        return toolError(`The push failed.${why}\n${lastLines(pushed.out)}`);
    }
    // Checked, not assumed: GitHub's branch now points at this commit.
    const head = (await git(dir, ['rev-parse', 'HEAD'], ctx)).out.trim();
    const there = await api(me.token, 'GET', `/repos/${target.owner}/${target.name}/branches/${encodeURIComponent(branch)}`, undefined, ctx.signal);
    const commit = (there.body.commit as { sha?: string } | undefined)?.sha;
    const checked = there.ok && commit === head ? ` Checked: GitHub's ${branch} is at ${head.slice(0, 7)}.` : '';
    const secs = Math.max(1, Math.round((Date.now() - started) / 1000));
    return {
        content: [
            `Pushed ${shown} to https://github.com/${target.owner}/${target.name} (${branch}, ${visibility(repoInfo.body.private)}) in ${secs} s.${checked}`,
            ...notes,
            repoInfo.body.private ? 'It is private. Ask the person whether it should stay private or be made public; change it only on their yes.' : '',
        ]
            .filter(Boolean)
            .join('\n'),
        summary: `pushed to ${target.owner}/${target.name}`,
    };
}
