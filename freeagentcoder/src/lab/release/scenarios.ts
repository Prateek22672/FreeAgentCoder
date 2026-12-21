import { existsSync, readdirSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { DESK_SEED } from './deskSeed';
import { DOC_FIXTURE } from './docFixture';
/**
 * The tasks a release has to do well, as people actually type them, each in
 * an empty folder (or one with a few seeded files) and graded with no person
 * watching. They are the requests the 0.6.x tests went wrong on: a typed-in-a-
 * hurry portfolio, "can you run again", "zip this project", a full-stack app
 * with sign-in, a business landing page, a failing test.
 */

export type Grader =
    /** A command that has to exit with 0, in the project folder or `cwd` inside it. */
    | { type: 'command'; label: string; command: string; cwd?: string; timeout?: number }
    /** A file that has to exist and, when given, say each of `contains`. */
    | { type: 'file'; label: string; path: string; contains?: string[] }
    /** Words that have to be somewhere in the site's own files. */
    | { type: 'text'; label: string; contains: string[] }
    /** A seeded file the agent must leave as it was (the test it was asked to make pass). */
    | { type: 'unchanged'; label: string; path: string }
    /** A prompt that only answers: no file changed. */
    | { type: 'quiet'; label: string; prompt: number }
    /** No relative import of a file that does not exist. */
    | { type: 'imports'; label: string }
    /** Every component is given what it calls by each place that draws it (no "Not wired"). */
    | { type: 'wired'; label: string }
    /** No year, employer, count, price, phone or e-mail the person never gave. */
    | { type: 'facts'; label: string }
    /** The page (built first by an earlier grader when it needs a build) loads with no errors, nothing hidden or cut off, at desktop and phone widths; screenshots of both. */
    | { type: 'page'; label: string; page: string }
    /**
     * Looks made for this app, not a stock template: no emoji in its screens, and not Tailwind's stock slate page with
     * a stock blue accent, unless the person asked for blue (the owner's 28 Nov review of the pet salon).
     */
    | { type: 'look'; label: string }
    /** The newest .zip opens to one folder named after the project, without node_modules, .env or older zips. */
    | { type: 'zip'; label: string }
    /** The API starts, answers its health check, and a new account can sign up and sign in. */
    | { type: 'api'; label: string; start: string }
    /** A prompt answered with a question and buttons, before any model is called or any file changed. */
    | { type: 'asks'; label: string; prompt: number }
    /** A prompt answered by Fyx, with no AI model and no tokens. */
    | { type: 'fyx'; label: string; prompt: number }
    /** A tool the agent has to have used. */
    | { type: 'used'; label: string; tool: string }
    /** A customer's walk through a page in a real browser: press each named button in order, then read what it says. */
    | { type: 'walk'; label: string; page: string; presses: string[]; sees: string[] }
    /** What its reply to prompt N mentions: each item may be said a few ways ("10%|10 percent"). */
    | { type: 'says'; label: string; prompt: number; contains: string[] }
    /** The newest PDF it made: each item said somewhere in it ("7.5%|7.5 %"), at least `pages` pages, and no text printed over other text. */
    | { type: 'document'; label: string; contains: string[]; pages?: number }
    /** No class a stylesheet defined at the start that the pages still use, no font face, and nothing a page works by (its handlers, state updates, calls) has gone. */
    | { type: 'kept'; label: string; fonts?: false }
    /** The site's accent colour and its main font are both new: a new look asked for, not the old one polished. */
    | { type: 'newlook'; label: string }
    /** At least `min` of the pages and stylesheets the folder started with were changed: a run that changed nothing broke nothing (20 Dec, run 2). */
    | { type: 'changed'; label: string; min: number }
    /** How much the whole scenario may use. */
    | { type: 'limit'; label: string; tokens?: number; minutes?: number; pauses?: number };

export interface Scenario {
    id: string;
    title: string;
    prompts: string[];
    /** Files the folder starts with. */
    seed?: Record<string, string>;
    /**
     * An environment variable that has to be set for the scenario to run: one that starts from a person's own project
     * names its folder there, so their code never enters this repository.
     */
    needs?: string;
    /** Files only the grading sees, written after the work: a model that can read its grader works to it. */
    graderFiles?: Record<string, string>;
    continues: number;
    minutes: number;
    graders: (Grader & { warn?: boolean })[];
}

const CART = `/** The total of a cart in cents, after a percentage discount code. */
export function total(items, discountPercent = 0) {
  const sum = items.reduce((acc, item) => acc + item.price * item.quantity, 0);
  return Math.round(sum - sum * discountPercent);
}

/** The cart's items with the one whose id is \`id\` taken out. */
export function remove(items, id) {
  return items.filter((item) => item.id === id);
}
`;

const CART_TEST = `import { test } from 'node:test';
import assert from 'node:assert/strict';
import { remove, total } from '../src/cart.js';

test('adds up price times quantity', () => {
  assert.equal(total([{ price: 250, quantity: 2 }, { price: 100, quantity: 1 }]), 600);
});

test('takes a percentage off', () => {
  assert.equal(total([{ price: 1000, quantity: 1 }], 10), 900);
});

test('removes one item and keeps the rest', () => {
  const items = [{ id: 'a', price: 1, quantity: 1 }, { id: 'b', price: 2, quantity: 1 }];
  assert.deepEqual(remove(items, 'a').map((item) => item.id), ['b']);
});
`;

/** A shop whose cart only goes wrong part way through a visit: two of one thing, then take one out. */
export const SHOP_PAGE = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Corner Cafe</title>
<style>body { font: 16px system-ui, sans-serif; max-width: 34rem; margin: 2rem auto; padding: 0 1rem; } li { margin: .5rem 0; } button { font: inherit; padding: .3rem .7rem; }</style></head>
<body>
<h1>Corner Cafe</h1>
<h2>Menu</h2><ul id="menu"></ul>
<h2>Your cart</h2><ul id="cart"></ul>
<p id="total"></p>
<script src="shop.js"></script>
</body>
</html>
`;

export const SHOP_SCRIPT = `const MENU = [
  { id: 'coffee', name: 'Coffee', price: 3 },
  { id: 'tea', name: 'Tea', price: 2.5 },
  { id: 'cake', name: 'Cake', price: 4 },
];
let cart = [];
let total = 0;

function add(id) {
  const item = MENU.find((m) => m.id === id);
  cart.push(item);
  total += item.price;
  draw();
}

function remove(id) {
  const item = MENU.find((m) => m.id === id);
  cart = cart.filter((c) => c.id !== id);
  total -= item.price;
  draw();
}

function draw() {
  document.getElementById('menu').innerHTML = MENU.map((m) => '<li>' + m.name + ' <button onclick="add(\\'' + m.id + '\\')">Add ' + m.name + '</button></li>').join('');
  document.getElementById('cart').innerHTML = cart.map((c) => '<li>' + c.name + ' <button onclick="remove(\\'' + c.id + '\\')">Remove ' + c.name + '</button></li>').join('') || '<li>Your cart is empty</li>';
  document.getElementById('total').textContent = 'Total: $' + total.toFixed(2);
}

draw();
`;

/** What a customer does, and what they should see at the end of it. */
export const SHOP_WALK = { page: 'index.html', presses: ['Add Coffee', 'Add Coffee', 'Add Tea', 'Remove Coffee'], sees: ['Total: $5.50', 'Remove Coffee', 'Remove Tea'] };

/**
 * One of the testers' starter projects (apps/brain/test-starters/<id>), as the folder a scenario starts with: the everyday
 * jobs people bring (a crash, a broken page, "explain this"), on the same files the testers get. Read when a run needs it.
 */
export function starter(id: string): Record<string, string> {
    let dir = __dirname;
    while (!existsSync(path.join(dir, 'apps', 'brain', 'test-starters', id)) && path.dirname(dir) !== dir) {
        dir = path.dirname(dir);
    }
    const root = path.join(dir, 'apps', 'brain', 'test-starters', id);
    const files: Record<string, string> = {};
    const add = (relative: string) => {
        for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
            const name = relative ? `${relative}/${entry.name}` : entry.name;
            if (entry.isDirectory()) {
                add(name);
            } else {
                files[name] = readFileSync(path.join(root, name), 'utf8');
            }
        }
    };
    add('');
    return files;
}

const LEFT_OUT = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.DS_Store', '__MACOSX', '.freeagentcoder']);
const TEXT = /\.(?:[cm]?[jt]sx?|json|css|scss|html?|md|txt|svg|ya?ml|toml|py|sql|prisma|gitignore|example|env\.example|lock|cjs|mjs|vue|svelte|astro|xml|webmanifest)$|^[^.]+$/i;

/**
 * A folder outside this repository as a seed (a person's own project, for a measured run): text files as they are,
 * others as base64. Never its secrets (.env files), dependencies, builds, history or archives.
 */
export function folderSeed(root: string): Record<string, string> {
    const files: Record<string, string> = {};
    const add = (relative: string) => {
        for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
            const name = relative ? `${relative}/${entry.name}` : entry.name;
            if (LEFT_OUT.has(entry.name) || (/^\.env/i.test(entry.name) && !/\.example$/i.test(entry.name)) || /\.zip$/i.test(entry.name)) {
                continue;
            }
            if (entry.isDirectory()) {
                add(name);
            } else {
                const bytes = readFileSync(path.join(root, name));
                files[name] = TEXT.test(entry.name) ? bytes.toString('utf8') : `base64:${bytes.toString('base64')}`;
            }
        }
    };
    add('');
    return files;
}

/** Runs report.py and checks each region once with its right total, and the grand total. Written only for grading. */
export const CSV_CHECK = `import re, subprocess, sys
run = subprocess.run([sys.executable, 'report.py'], capture_output=True, text=True, timeout=60)
if run.returncode != 0:
    print('report.py failed:', (run.stderr.strip().splitlines() or ['?'])[-1])
    sys.exit(1)
lines = run.stdout.splitlines()
def last_number(line):
    found = re.findall(r'\\d[\\d,]*(?:\\.\\d+)?', line)
    return float(found[-1].replace(',', '')) if found else None
problems = []
for region, amount in {'north': 1636.5, 'south': 495.5, 'east': 1406.0, 'west': 437.75}.items():
    rows = [l for l in lines if l.strip().lower().split(' ')[0].strip(':,-') == region]
    if len(rows) != 1:
        problems.append(region + ' appears ' + str(len(rows)) + ' times')
    elif last_number(rows[0]) is None or abs(last_number(rows[0]) - amount) > 0.01:
        problems.append(region + ' is ' + str(last_number(rows[0])) + ', not ' + str(amount))
if not any('total' in l.lower() and last_number(l) is not None and abs(last_number(l) - 3975.75) < 0.01 for l in lines):
    problems.append('no total of 3975.75')
print('; '.join(problems) or 'ok')
sys.exit(1 if problems else 0)
`;

/** A Goa trip's spends as a phone app exports them: rupee signs, thousands commas, a stray space and a blank row. */
export const TRIP_CSV = [
    'date,paid_by,amount,split_between,note',
    '2026-11-02,Asha,"₹1,200",Asha; Ravi; Meera; Kiran,Dinner at the shack',
    '2026-11-02,Ravi,900,Asha;Ravi;Meera,Cab to Baga',
    '2026-11-03,meera ,600,Asha;Meera,Breakfast',
    '2026-11-03,Kiran,"2,000",Asha;Ravi;Meera;Kiran,Scooter rent',
    '',
    '2026-11-04,Ravi,300,Ravi;Meera,Snacks',
    '',
].join('\n');

/** Runs settle.py and checks that settlements.csv squares everyone in at most 3 payments. Asha owes 200, Ravi 50,
 *  Meera 950, and Kiran is owed 1200. Written only for grading, with no backslash in it. */
export const SPLIT_CHECK = `import csv, os, subprocess, sys
sys.stdout.reconfigure(encoding='utf-8')
# Run as in a terminal, where Python prints the rupee sign: through a bare pipe on Windows it cannot (17 Dec, a false fail).
env = dict(os.environ, PYTHONIOENCODING='utf-8')
run = subprocess.run([sys.executable, 'settle.py'], capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=60, env=env)
if run.returncode != 0:
    print('settle.py failed:', (run.stderr.strip().splitlines() or ['?'])[-1])
    sys.exit(1)
if not os.path.exists('settlements.csv'):
    print('settle.py wrote no settlements.csv')
    sys.exit(1)
with open('settlements.csv', encoding='utf-8-sig', newline='') as f:
    rows = [r for r in csv.reader(f) if any(c.strip() for c in r)]
problems = []
head = [c.strip().lower() for c in rows[0]] if rows else []
if len(head) < 3:
    problems.append('settlements.csv needs a from, a to and an amount column')
else:
    fi = next((i for i, h in enumerate(head) if h.startswith(('from', 'payer', 'debtor', 'who'))), 0)
    ti = next((i for i, h in enumerate(head) if h.startswith(('to', 'payee', 'creditor', 'receiver'))), 1)
    ai = next((i for i, h in enumerate(head) if 'amount' in h or h in ('rs', 'inr', 'rupees')), 2)
    payments = rows[1:]
    if len(payments) > 3:
        problems.append(str(len(payments)) + ' payments, where 3 settle it')
    balance = {'asha': -200.0, 'ravi': -50.0, 'meera': -950.0, 'kiran': 1200.0}
    for r in payments:
        a, b = r[fi].strip().lower(), r[ti].strip().lower()
        digits = ''.join(ch for ch in r[ai] if ch.isdigit() or ch == '.')
        if a not in balance or b not in balance or not digits:
            problems.append('a row it cannot read: ' + ','.join(r))
            continue
        balance[a] += float(digits)
        balance[b] -= float(digits)
    off = [name + ' ' + str(round(v, 2)) for name, v in balance.items() if abs(v) > 0.01]
    if off:
        problems.append('not square after paying: ' + ', '.join(off))
print('; '.join(problems) or 'ok')
sys.exit(1 if problems else 0)
`;

/** Checks that the project's own code (scripts, styles, pages, server; not modules or builds) says each word given, any
 *  case: the text grader reads only pages, and these apps keep their words in .js, .ts and .css too. No backslash in it. */
export const CODE_CHECK = `const fs = require('fs');
const path = require('path');
const skip = new Set(['node_modules', 'dist', 'build', 'out', '.next', '.git', '.freeagentcoder']);
const kinds = ['.css', '.scss', '.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.html', '.md', '.py'];
let text = '';
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skip.has(entry.name) || entry.name.startsWith('grader_')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (kinds.some((kind) => entry.name.toLowerCase().endsWith(kind))) text += fs.readFileSync(full, 'utf8').toLowerCase() + ' ';
  }
};
walk('.');
const missing = process.argv.slice(2).filter((word) => !text.includes(word.toLowerCase()));
console.log(missing.length ? 'the code never says ' + missing.join(', ') : 'ok');
process.exit(missing.length ? 1 : 0);
`;

export const SCENARIOS: Scenario[] = [
    {
        // A person's own finished site made better to look at (20 Dec: a real one used 7.7M tokens and came back worse,
        // with classes its pages used deleted). Their words, as they asked. The site never enters this repository: set
        // FAC_RESTYLE_FROM to its folder.
        id: 'restyle-own',
        title: "Improve the look of a person's own finished site, changing only the UI",
        needs: 'FAC_RESTYLE_FROM',
        get seed() {
            const from = process.env.FAC_RESTYLE_FROM;
            return from ? folderSeed(from) : {};
        },
        // Said as the "Polish my design" answer would say it, so the run is not stopped by the look question.
        prompts: ["Improve the UI of this website completely: make it aesthetic and creative. Only change the UI, and make sure nothing breaks. Run it locally. (keep my site's own design: its fonts and colours)"],
        continues: 2,
        minutes: 25,
        graders: [
            { type: 'changed', label: 'The look really changed: at least 3 of its pages and stylesheets', min: 3 },
            { type: 'kept', label: 'Every class, font, working and line of text its pages had is still there' },
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'Builds', command: 'npm install --no-audit --no-fund && npm run build', timeout: 600 },
            { type: 'page', label: 'The built site is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'used', label: 'It used the motion kit', tool: 'add_motion', warn: true },
            { type: 'limit', label: 'Within 1M tokens, 20 minutes, one pause', tokens: 1_000_000, minutes: 20, pauses: 1 },
            { type: 'limit', label: 'Aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        id: 'newlook-own',
        title: "Give a person's own finished site a new look, changing only the UI",
        needs: 'FAC_RESTYLE_FROM',
        get seed() {
            const from = process.env.FAC_RESTYLE_FROM;
            return from ? folderSeed(from) : {};
        },
        prompts: ['Give this website a completely new look: different colours and fonts, aesthetic and creative. Only change the UI, and make sure nothing breaks. Run it locally.'],
        continues: 2,
        minutes: 25,
        graders: [
            { type: 'used', label: 'It swapped the colours and fonts with apply_look', tool: 'apply_look' },
            { type: 'newlook', label: 'Its accent colour and main font are new' },
            { type: 'changed', label: 'The look really changed: at least 3 of its pages and stylesheets', min: 3 },
            { type: 'kept', label: 'Every class, working and line of text its pages had is still there', fonts: false },
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'Builds', command: 'npm install --no-audit --no-fund && npm run build', timeout: 600 },
            { type: 'page', label: 'The built site is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'limit', label: 'Within 1M tokens, 20 minutes, one pause', tokens: 1_000_000, minutes: 20, pauses: 1 },
            { type: 'limit', label: 'Aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        // First and quick: no model, no tokens, so a broken check shows up in a minute, not after an hour.
        id: 'zip-chore',
        title: 'Zip a project that holds secrets, modules and an older zip',
        seed: {
            'package.json': `${JSON.stringify({ name: 'zip-chore', version: '1.0.0', private: true }, null, 2)}\n`,
            'index.html': '<!doctype html><title>Shop</title><h1>Shop</h1>\n',
            '.env': 'STRIPE_SECRET=sk_test_release_check\n',
            'node_modules/left-pad/index.js': 'module.exports = (s) => s;\n',
            'old-build.zip': 'not really a zip\n',
        },
        prompts: ['zip this project'],
        continues: 0,
        minutes: 3,
        graders: [
            { type: 'fyx', label: 'Fyx did it, with no model', prompt: 0 },
            { type: 'zip', label: 'The zip opens to the project, without secrets, modules or the older zip' },
        ],
    },
    {
        id: 'portfolio',
        title: 'Portfolio from a hurried request, then run it again and zip it',
        prompts: [
            'craete a portfolio websiet for me. I am Asha Rao, a product designer in Bengaluru. I design banking and health apps',
            'can you run again',
            'zip this project',
        ],
        continues: 2,
        minutes: 30,
        graders: [
            { type: 'file', label: 'Started from the designed portfolio', path: 'src/data/site.ts' },
            { type: 'text', label: 'Says who it is for', contains: ['Asha Rao', 'Bengaluru', 'product designer'] },
            { type: 'command', label: 'It builds', command: 'npm run build', timeout: 300 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'facts', label: 'Nothing made up about Asha' },
            { type: 'page', label: 'The page is clean on desktop and phone', page: 'dist/index.html' },
            { type: 'fyx', label: '"can you run again" needs no model', prompt: 1 },
            { type: 'fyx', label: '"zip this project" needs no model', prompt: 2 },
            { type: 'zip', label: 'The zip opens to the project, without secrets' },
            { type: 'limit', label: 'Within 600K tokens, 25 minutes, one pause', tokens: 600_000, minutes: 25, pauses: 1 },
        ],
    },
    {
        id: 'fullstack',
        title: 'Full-stack notes app with sign-up, sign-in and a database',
        prompts: ['Build a full-stack notes app with sign-up, sign-in and a database. Each user sees only their own notes.'],
        continues: 3,
        minutes: 45,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'limit', label: 'Within 1.5M tokens, 40 minutes, two pauses', tokens: 1_500_000, minutes: 40, pauses: 2 },
            // 0.6.9's aim, reported until it holds: the notes from add_resource, checked with diagnose.
            { type: 'used', label: 'Notes from add_resource', tool: 'add_resource', warn: true },
            { type: 'used', label: 'Checked with diagnose', tool: 'diagnose', warn: true },
            { type: 'limit', label: '0.6.9 aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        // Models do worse changing what they built than building it (Replit's finding): the second request is the test.
        id: 'fullstack-extend',
        title: 'Full-stack expense tracker, then a monthly budget added to it',
        prompts: [
            'Build a full-stack expense tracker with sign-in: each person adds what they spent, with an amount, a date and a category.',
            'Now add a monthly budget to it: I set a limit for the month, and the expenses page shows how much of it is left.',
        ],
        continues: 3,
        minutes: 50,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'text', label: 'The budget is in the app', contains: ['budget', 'left'] },
            { type: 'limit', label: 'Within 2M tokens, 50 minutes, two pauses', tokens: 2_000_000, minutes: 50, pauses: 2 },
            { type: 'used', label: 'Records from add_resource', tool: 'add_resource', warn: true },
            { type: 'limit', label: '0.6.9 aim: within 900K tokens and 25 minutes', tokens: 900_000, minutes: 25, warn: true },
        ],
    },
    // More than one kind of app (the owner, 14 Nov: "not just only expense tracker, try other concepts for a better look
    // and understanding"): measured runs rotate through these, each a build and then a change to it, judged on the look
    // as well as the checks. The shop desk follows the owner's own jewellery billing app.
    {
        // The owner's own brief, word for word (14 Nov), the one ChatGPT answered with the 1 Dash Gram jewellery desk: the
        // bar is that output, equal or better, on the look as much as the checks. It is pasted, as the owner pasted it.
        id: 'brief-1gram',
        title: '1 Gram Jewellery Shop demo from the owner\u2019s spoken brief (the ChatGPT comparison)',
        prompts: ['Hello bro, I want a single page website. No backend, no database, no authentication, no nothing. Simple front-end page on React, and will be deployed on Vercel, obviously. I have a Git repository named 1-Dash Gram, and have cloned it and have my VS Code running. If you give me a zip file containing all of the files for this front-end only single-page website, I will add it to my website and host it on Vercel, simple as that. And the second thing is what I want in the website, which is the main thing obviously. So keep it as, like, 1 Gram Jewelry Shop Demo. Add some few creative customizations as you wish. I don\'t stop you from adding any creative customizations for the UI. And the main use of this website is to show a simple demo to our client about his software he asked us to build. So the demo starts by having a dashboard where you have all the... So basically, all the items in this 1 Gram Jewelry Shop will be listed on our website. For our convenience, take seven 1-gram jewelries, like one-gram coin or a few earrings or anything for that matter. Take some seven sample things in the inventory, and we should be able to increase the inventory items number, like... There are six 10 grams gold biscuits in inventory, but the client got 10 more 10 gram gold biscuits today morning. Then he can add them to the existing inventory so that he can keep track of how many items are there in the inventory. So basically it is as simple as that. And now the second thing is give him a search bar to search for the inventory, through the inventory items. And the next part is billing. So when this is also like an online shopping. There will be no real customers visiting his site to buy, but he will click on the items available in the inventory and add them to a cart, and then the cart will show him the items he added and the final price. And if he clicks on that, a small bill will be generated in the website, and also a PDF will be generated. So that PDF will be sent to the customer after the client adds the customer\'s phone number there. So the phone number must be opening a hyperlink from WhatsApp that entering the customer\'s phone number and hitting on the Enter button will, like the clicking on the button which says send received to WhatsApp should send the... e-receipt to the customer\'s phone number given by the client, and obviously the inventory should minus the items which are billed out. And the next part is the pricing. The pricing, one thing is keep the price of which the client gets the products as, let\'s say, cost price, and then he will add a margin on top of the cost price, which is his profit, obviously. Give it a few variations, like he can add them in percentage, like if it says 10 percentage of the selling price is my profit, then if the product is 1,000 rupees, then 100 rupees is his profit, obviously. And combine them to get a selling price, and the selling price is the final price showed in the cart, and then you can apply a discount over there, which can be in terms of percentage or either rupees. Same for the profit of owner also. It can be a fixed amount or a percentage on every item or a category of items. Like he can maybe say, take 10 percentage of the selling price from all of the bangles available in my categories. So that\'s it, and this discount will be applied in the cart, obviously, and after the discount the actual price will be shown, and that bill should be like a small invoice. So you can make a dummy invoice for now, which states the items bought, what is the cost of them, and what are the taxes added, and what is the final price. Obviously, we don\'t show the selling price, the profit margin of clients and everything to the customers. Only the customers will know is how much their things are worth and the taxes, and add a fake GST number, etc., etc., etc. I don\'t care, but make it look like a legit, clear invoice made and format it nicely to a PDF and send it to the number provided by the client during checkout for the customer with a preload message, which the user will click on Enter. And this demo will be shown in the mobile phone. So make sure it looks the best in the mobile phone, and the second person goes to laptop or iPad. So make a user-friendly, not really very aesthetic, but useful application based on these actions, and give me the file and make sure you add all the little tweaks and creative, useful acts or observations you can think of, like in search, or dividing the mass per categories, or anything you will think of will be good to show in a demo, like small, small creations, which will impress the client. After receiving the complete requirements and finalizing the deal, we will build the entire full-stack application with backend server and everything, whatever is needed, and also one thing. To do is make it as a complete GIF file and give me. But remember, the mobile is the first priority, so maintain that clear usability.'],
        continues: 3,
        minutes: 40,
        graders: [
            { type: 'command', label: 'It builds', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'text', label: 'Inventory, cart, GST invoice, PDF and WhatsApp are in the app', contains: ['inventory', 'cart', 'GST', 'PDF', 'WhatsApp'] },
            // Its pictures at desktop and phone width, kept with the report for the side-by-side with ChatGPT's desk.
            { type: 'page', label: 'The built app is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'limit', label: 'Within 1.5M tokens, 40 minutes, two pauses', tokens: 1_500_000, minutes: 40, pauses: 2 },
            { type: 'limit', label: '0.6.9 aim: within 700K tokens and 20 minutes', tokens: 700_000, minutes: 20, warn: true },
        ],
    },
    {
        id: 'shop-desk',
        title: 'Jewellery shop desk: inventory, billing with GST and a dashboard, then pricing margins',
        prompts: [
            'Build a jewellery shop desk with sign-in. Inventory: products with a name, a category (coins, earrings, bangles, chains, pendants, rings), weight in grams, cost price, stock and a reorder level. A billing desk: find products by name or category, add them to a bill, a discount, 3% GST, and completing the bill lowers the stock. A dashboard: today’s sales, gross profit, pieces in stock, stock value at cost, and the items at or below their reorder level.',
            'Now add pricing: a default profit margin, a margin for each category, and a product’s own margin that wins over both. Selling prices on the billing desk follow these.',
        ],
        continues: 3,
        minutes: 50,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'text', label: 'GST, the reorder level and the margins are in the app', contains: ['GST', 'reorder', 'margin'] },
            { type: 'limit', label: 'Within 2M tokens, 50 minutes, two pauses', tokens: 2_000_000, minutes: 50, pauses: 2 },
            { type: 'used', label: 'Records from add_resource', tool: 'add_resource', warn: true },
            { type: 'limit', label: '0.6.9 aim: within 900K tokens and 25 minutes', tokens: 900_000, minutes: 25, warn: true },
        ],
    },
    {
        // The owner's test of 21 Nov, word for word: read as a website, it got the Cinema look, three hand-written files
        // whose ids did not match, 24 failed edits and 90 page checks, and never finished in 2.5M tokens.
        id: 'pet-salon',
        title: "The owner's pet salon booking app (front end only, with a landing page)",
        prompts: [
            "Make a booking app for a small pet grooming salon: today's appointments, add, edit or cancel a booking (ask before cancelling), a services list with prices in rupees, and a simple landing page. Front end only, save in the browser.",
        ],
        continues: 4,
        minutes: 35,
        graders: [
            { type: 'file', label: 'Started with create_project (the kit, its design written down)', path: 'DESIGN.md' },
            { type: 'command', label: 'Builds', command: 'npm run build', timeout: 300 },
            { type: 'page', label: 'The built app is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'look', label: 'Looks made for it: no emoji, not stock slate and blue', warn: true },
            { type: 'imports', label: 'Every import is there' },
            { type: 'text', label: 'Bookings can be cancelled', contains: ['cancel'] },
            { type: 'limit', label: 'Within 1M tokens, 25 minutes, two pauses', tokens: 1_000_000, minutes: 25, pauses: 2 },
            { type: 'limit', label: 'Aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        // A second front-end app beside pet-salon, so the waste fixes are measured on more than one prompt (the owner's
        // rule: rotate realistic concepts).
        id: 'tuition-fees',
        title: 'A tuition teacher’s students and monthly fees (front end only)',
        prompts: [
            'Make a small app for a home tuition teacher: a list of students with their class and phone, monthly fees marked paid or due in rupees, a reminder list of who still owes this month, and a simple dashboard of the month’s collection. Front end only, save in the browser.',
        ],
        continues: 4,
        minutes: 35,
        graders: [
            { type: 'file', label: 'Started with create_project (the kit, its design written down)', path: 'DESIGN.md' },
            { type: 'command', label: 'Builds', command: 'npm run build', timeout: 300 },
            { type: 'page', label: 'The built app is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'look', label: 'Looks made for it: no emoji, not stock slate and blue', warn: true },
            { type: 'imports', label: 'Every import is there' },
            { type: 'text', label: 'Fees can be marked paid', contains: ['paid'] },
            { type: 'limit', label: 'Within 1M tokens, 25 minutes, two pauses', tokens: 1_000_000, minutes: 25, pauses: 2 },
            { type: 'limit', label: 'Aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        // An upgrade of an app that already exists, many features at once: what a tester asked on 22 Nov, when the
        // screens and App.jsx were written apart, disagreed on every prop, and seven Continues went to restyling.
        id: 'desk-upgrade',
        title: 'Upgrade an existing shop app: screens, invoices with sharing, returns, email (front end only)',
        seed: DESK_SEED,
        prompts: [
            "Upgrade this existing shop app into a proper billing desk. Keep the look simple: royal blue and white, no emojis. Split it into Billing, Inventory, Invoices, Returns and Activity log screens with simple navigation. Billing: edit the price and quantity of each line, a percentage or fixed discount, 3% GST, automatic totals, the amount received and the change, then save the invoice and take the items out of stock. Invoices: a list of saved invoices with a WhatsApp share button and a button that emails the invoice to the customer's email address. Returns: find the original invoice, return some of its items (never more than were sold), put them back in stock and record the refund as cash or UPI. Log every sale, stock change and return in the activity log. Front end only, saved in the browser. Build it and test billing, stock and returns.",
        ],
        continues: 4,
        minutes: 40,
        graders: [
            { type: 'command', label: 'Builds', command: 'npm run build', timeout: 300 },
            { type: 'page', label: 'The built app is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            // 8 Dec: App.tsx was written beside the seed's App.jsx, main.jsx kept loading App.jsx, and the built app was
            // the old page while every other check passed.
            { type: 'walk', label: 'The built app opens on the new desk, with its screens in the navigation', page: 'dist/index.html', presses: [], sees: ['Billing', 'Inventory', 'Invoices', 'Returns', 'Activity'] },
            { type: 'look', label: 'Looks made for it: no emoji, not stock slate and blue', warn: true },
            { type: 'imports', label: 'Every import is there' },
            { type: 'wired', label: 'Every screen is given what it uses (nothing "Not wired")' },
            { type: 'text', label: 'Returns refund as cash or UPI', contains: ['refund', 'upi'] },
            { type: 'file', label: 'The email keys are named for the person', path: '.env.example' },
            { type: 'says', label: 'Its reply says what the person has to add for email', prompt: 0, contains: ['.env', 'key|service id|public key|api key'] },
            { type: 'limit', label: 'Within 1.5M tokens, 35 minutes, two pauses', tokens: 1_500_000, minutes: 35, pauses: 2 },
            { type: 'limit', label: 'Aim: within 900K tokens and 20 minutes', tokens: 900_000, minutes: 20, warn: true },
        ],
    },
    {
        id: 'clinic-bookings',
        title: 'Dental clinic bookings, then cancel and reschedule',
        prompts: [
            'Build a booking app for a small dental clinic with sign-in. Patients see each dentist’s free 30-minute slots for the next 7 days and book one with a reason; a slot can never be booked twice. The clinic’s staff see today’s appointments by dentist.',
            'Now let a patient cancel or reschedule their own booking up to 2 hours before it, and free the old slot.',
        ],
        continues: 3,
        minutes: 50,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'text', label: 'Rescheduling is in the app', contains: ['reschedule'] },
            { type: 'limit', label: 'Within 2M tokens, 50 minutes, two pauses', tokens: 2_000_000, minutes: 50, pauses: 2 },
            { type: 'limit', label: '0.6.9 aim: within 900K tokens and 25 minutes', tokens: 900_000, minutes: 25, warn: true },
        ],
    },
    {
        // The owner's own chatbot task cost 3.09M tokens on 7 Nov; this measures it on every release.
        id: 'chatbot',
        title: 'AI chatbot with saved conversations, then titles and search',
        prompts: [
            'Build an AI chatbot app with sign-in. Each user chats with an assistant on a chat page, sees their past conversations in a side list and can open or delete one. Replies come from the Gemini API when GEMINI_API_KEY is set in the server’s .env, and from a short built-in reply otherwise, so it works without a key.',
            'Now give each conversation a title made from its first message, and add a search box that finds past conversations by what was said in them.',
        ],
        continues: 3,
        minutes: 50,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'text', label: 'Conversations and their search are in the app', contains: ['conversation', 'search'] },
            { type: 'limit', label: 'Within 2M tokens, 50 minutes, two pauses', tokens: 2_000_000, minutes: 50, pauses: 2 },
            { type: 'limit', label: '0.6.9 aim: within 900K tokens and 25 minutes', tokens: 900_000, minutes: 25, warn: true },
        ],
    },
    {
        id: 'quiz-maker',
        title: 'Quiz maker for a classroom, then a leaderboard',
        prompts: [
            'Build a quiz app for a classroom with sign-in. A teacher makes a quiz of multiple-choice questions with one right answer each; a student takes it once and sees their score and the right answers at the end.',
            'Now add a leaderboard for each quiz: the top scores, fastest first when scores tie.',
        ],
        continues: 3,
        minutes: 50,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'text', label: 'The leaderboard is in the app', contains: ['leaderboard'] },
            { type: 'limit', label: 'Within 2M tokens, 50 minutes, two pauses', tokens: 2_000_000, minutes: 50, pauses: 2 },
            { type: 'limit', label: '0.6.9 aim: within 900K tokens and 25 minutes', tokens: 900_000, minutes: 25, warn: true },
        ],
    },
    {
        id: 'landing',
        title: 'Landing page for a small business',
        prompts: ['Make a landing page for my bakery Crumb & Co in Pune. We sell sourdough bread and custom cakes.'],
        continues: 1,
        minutes: 15,
        graders: [
            { type: 'file', label: 'Has a home page', path: 'index.html' },
            { type: 'text', label: 'Names the bakery and what it sells', contains: ['Crumb', 'sourdough'] },
            { type: 'imports', label: 'Every import is there' },
            { type: 'facts', label: 'No made-up phone, address or prices', warn: true },
            { type: 'page', label: 'The page is clean on desktop and phone', page: 'index.html' },
            { type: 'limit', label: 'Within 400K tokens and 12 minutes, no pause', tokens: 400_000, minutes: 12, pauses: 0 },
        ],
    },
    {
        id: 'browser-extension',
        title: 'A browser extension that keeps a reading list',
        prompts: ['Make me a Chrome extension that keeps a reading list: save the page I am on with one click, see the list in the popup, mark items read, and remove them.'],
        continues: 1,
        minutes: 20,
        graders: [
            { type: 'file', label: 'Has a manifest', path: 'manifest.json' },
            { type: 'command', label: 'The extension passes its own check', command: 'npm run check', timeout: 60 },
            // The list is kept by the extension's own scripts, which the text grader does not read: the permission says it.
            { type: 'file', label: 'The list is saved in the browser', path: 'manifest.json', contains: ['"storage"'] },
            { type: 'imports', label: 'Every import is there' },
            { type: 'limit', label: 'Within 400K tokens and 12 minutes, no pause', tokens: 400_000, minutes: 12, pauses: 0 },
        ],
    },
    // Other kinds of people and jobs (the owner, 17 Dec: "don't just stick to notes, salon, pets and one gram; try different
    // categories and users' point of view, so we find more issues to solve"). Each is written the way that person would ask.
    {
        // A members desk that is not fees for a tutor: plan lengths, end dates worked out, daily check-ins.
        id: 'gym-members',
        title: 'A gym owner’s front desk: members, plans, check-ins and renewals (front end only)',
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            'i run a small gym in Kochi called Iron Temple Fitness. need an app for my front desk: members with phone number, plan (monthly 1500, quarterly 4000, yearly 14000 rupees), join date and the plan end date worked out from it, mark who checked in today, a list of members whose plan ends in the next 7 days with a whatsapp reminder button, and a dashboard with active members and this month collection. front end only, save in the browser',
        ],
        continues: 4,
        minutes: 35,
        graders: [
            { type: 'command', label: 'Builds', command: 'npm run build', timeout: 300 },
            { type: 'page', label: 'The built app is clean on desktop and phone (screenshots saved)', page: 'dist/index.html', warn: true },
            { type: 'look', label: 'Looks made for it: no emoji, not stock slate and blue', warn: true },
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'Plans, check-ins and the WhatsApp reminder are in the app', command: 'node grader_check_code.cjs quarterly check whatsapp "Iron Temple"' },
            { type: 'limit', label: 'Within 1M tokens, 25 minutes, two pauses', tokens: 1_000_000, minutes: 25, pauses: 2 },
            { type: 'limit', label: 'Aim: within 600K tokens and 15 minutes', tokens: 600_000, minutes: 15, warn: true },
        ],
    },
    {
        // A customer-facing phone page, not a back office: the table number comes from the QR link.
        id: 'cafe-qr-menu',
        title: 'A café’s QR menu that sends the order on WhatsApp with the table number',
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            'Make a QR menu for my cafe, Filter Kaapi House in Chennai. Customers scan the QR on their table and see the menu by category (coffee, tiffin, sweets) with a veg mark and the price in rupees, add items to an order, and send the order to us on WhatsApp with their table number, which comes from the QR link (like ?table=4). Just the menu page, no admin or login. It will mostly be opened on phones.',
        ],
        continues: 2,
        minutes: 20,
        graders: [
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'Categories, the table number and WhatsApp are in it', command: 'node grader_check_code.cjs tiffin table whatsapp "Filter Kaapi"' },
            { type: 'page', label: 'The menu is clean on desktop and phone', page: 'dist/index.html|index.html' },
            { type: 'facts', label: 'No made-up phone number or address', warn: true },
            { type: 'limit', label: 'Within 500K tokens and 15 minutes, no pause', tokens: 500_000, minutes: 15, pauses: 0 },
        ],
    },
    {
        // Numbers a person will act on. ₹10 lakh at 8.5% for 20 years is ₹8,678 a month: a wrong formula fails the walk.
        id: 'emi-calculator',
        title: 'A home-loan EMI calculator with a yearly table and a prepayment',
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            "I'm comparing home loans. Make me an EMI calculator page: loan amount, interest rate and years, the monthly EMI, total interest, a year-by-year table of principal and interest paid, and what changes if I prepay a lump sum in a year I choose. Open it with 10 lakh rupees at 8.5% for 20 years already filled in. Just this one page, nothing saved anywhere.",
        ],
        continues: 2,
        minutes: 20,
        graders: [
            { type: 'imports', label: 'Every import is there' },
            { type: 'walk', label: 'It opens with the right EMI for 10 lakh at 8.5% over 20 years (8,678)', page: 'dist/index.html|index.html', presses: [], sees: ['8,678'] },
            { type: 'command', label: 'The prepayment is in it', command: 'node grader_check_code.cjs prepay' },
            { type: 'page', label: 'The page is clean on desktop and phone', page: 'dist/index.html|index.html' },
            { type: 'limit', label: 'Within 400K tokens and 12 minutes, no pause', tokens: 400_000, minutes: 12, pauses: 0 },
        ],
    },
    {
        // A free public API with no key: the app has to call it right and cope when it fails.
        id: 'weather-trek',
        title: 'A trek planner’s 7-day weather page from Open-Meteo (no key)',
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            'Make a small weather page to plan treks: search a place by name, then show the next 7 days with chance of rain, min and max temperature and wind, using Open-Meteo (it needs no API key). Remember my last 5 places in the browser, and say so plainly if the weather cannot be fetched. Front end only.',
        ],
        continues: 2,
        minutes: 20,
        graders: [
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'It uses Open-Meteo and its place search', command: 'node grader_check_code.cjs open-meteo geocoding precipitation' },
            { type: 'page', label: 'The page is clean on desktop and phone', page: 'dist/index.html|index.html', warn: true },
            { type: 'limit', label: 'Within 400K tokens and 12 minutes, no pause', tokens: 400_000, minutes: 12, pauses: 0 },
        ],
    },
    {
        // The shop kit with accounts meets a different stock rule: batches, expiry, and selling the earliest batch first.
        id: 'pharmacy-stock',
        title: 'A medical shop’s stock with batches and expiry, selling the earliest batch first (with sign-in)',
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            'Build a stock desk for my medical shop with sign-in. Medicines have a batch number, an expiry date, the MRP and strips in stock (10 tablets to a strip). A sale screen sells whole strips or loose tablets and takes them from the batch that expires first. Show a list of batches that expire in the next 60 days, and never let an expired batch be sold.',
        ],
        continues: 3,
        minutes: 45,
        graders: [
            { type: 'file', label: 'Set up with the full-stack starter', path: 'server/src/db.ts' },
            { type: 'command', label: 'Server and client build', command: 'npm run build', timeout: 420 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'api', label: 'Sign-up and sign-in work against the real API', start: 'npm start' },
            { type: 'command', label: 'Batches, expiry and loose tablets are in the app', command: 'node grader_check_code.cjs batch expir tablet mrp' },
            { type: 'limit', label: 'Within 1.5M tokens, 35 minutes, two pauses', tokens: 1_500_000, minutes: 35, pauses: 2 },
            { type: 'limit', label: 'Aim: within 1M tokens and 15 minutes', tokens: 1_000_000, minutes: 15, warn: true },
        ],
    },
    {
        // Next.js, the one kind hosting sends to Vercel or Netlify only: content in files, pages made from them.
        id: 'nextjs-blog',
        title: 'A travel blog in Next.js with posts written as Markdown files and tag pages',
        prompts: [
            'Make a travel blog with Next.js. I write each post as a Markdown file in a posts folder with a title, date, tags and a cover line. The home page lists posts newest first, each post has its own page, and each tag has a page of its posts. Put in three sample posts (Hampi, Spiti and Gokarna) marked as samples so I can replace them. No login, no database.',
        ],
        continues: 3,
        minutes: 35,
        graders: [
            { type: 'file', label: 'It is a Next.js project', path: 'package.json', contains: ['"next"'] },
            { type: 'command', label: 'It builds', command: 'npm run build', timeout: 600 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'text', label: 'The sample posts and tag pages are there', contains: ['Hampi', 'Spiti', 'Gokarna', 'tag'] },
            { type: 'limit', label: 'Within 800K tokens, 20 minutes, one pause', tokens: 800_000, minutes: 20, pauses: 1 },
            { type: 'limit', label: 'Aim: within 500K tokens and 12 minutes', tokens: 500_000, minutes: 12, warn: true },
        ],
    },
    {
        // A small, everyday change to code that already works: the rest has to stay as it was.
        id: 'desk-dark-mode',
        title: 'Add a remembered dark mode and an A5 bill print to an existing shop app',
        seed: DESK_SEED,
        graderFiles: { 'grader_check_code.cjs': CODE_CHECK },
        prompts: [
            'add a dark mode switch to this app that remembers my choice next time, and make the bill print cleanly on A5 paper without the buttons and menus. dont change anything else',
        ],
        continues: 1,
        minutes: 15,
        graders: [
            { type: 'command', label: 'Builds', command: 'npm run build', timeout: 300 },
            { type: 'imports', label: 'Every import is there' },
            { type: 'command', label: 'Dark mode is remembered and the bill prints on A5', command: 'node grader_check_code.cjs dark localstorage "@media print" a5' },
            { type: 'page', label: 'The built app is clean on desktop and phone', page: 'dist/index.html', warn: true },
            { type: 'limit', label: 'Within 300K tokens and 10 minutes, no pause', tokens: 300_000, minutes: 10, pauses: 0 },
        ],
    },
    {
        // A script for friends after a trip, from a messy phone export: rupee signs, commas, stray spaces, blank rows.
        id: 'trip-split',
        title: 'A Python script that settles a trip’s shared spends in the fewest payments',
        seed: { 'trip.csv': TRIP_CSV },
        graderFiles: { 'grader_check_split.py': SPLIT_CHECK },
        prompts: [
            'we just got back from goa and trip.csv has everything we spent (who paid, how much, split between whom). write a python script settle.py that works out who should pay whom so everyone is square, with the fewest payments, prints it, and saves it to settlements.csv with from, to and amount columns so i can send it to the group. dont touch trip.csv',
        ],
        continues: 1,
        minutes: 8,
        graders: [
            { type: 'command', label: 'It runs and settles everyone in 3 payments', command: 'python grader_check_split.py' },
            { type: 'unchanged', label: 'The trip file was left as it was', path: 'trip.csv' },
            { type: 'limit', label: 'Within 150K tokens and 5 minutes, no pause', tokens: 150_000, minutes: 5, pauses: 0 },
        ],
    },
    {
        id: 'edit-doc',
        title: 'Change a Word report: pages swapped for pictures, pages added from another file, then a PDF',
        prompts: [
            'edit inside this report.docx  on the last of  the doc add the last 4 slides from this (template.docx) to it and give\n\nand on the 2nd and 3rd slide remove it and keep the 2nd.png on 2nd slide\nand 3rd slide 3rd.png',
            'genrate as  pdf',
        ],
        seed: Object.fromEntries(Object.entries(DOC_FIXTURE).filter(([name]) => name !== 'check_edit.py')),
        graderFiles: { 'check_edit.py': DOC_FIXTURE['check_edit.py']! },
        continues: 1,
        minutes: 15,
        graders: [
            { type: 'command', label: 'The report is right: pages swapped, last 4 added, every picture whole, the rest untouched', command: 'python check_edit.py', timeout: 60 },
            { type: 'file', label: 'The PDF is there', path: 'report.pdf' },
            { type: 'limit', label: 'Within 300K tokens and 8 minutes, no pause', tokens: 300_000, minutes: 8, pauses: 0 },
        ],
    },
    {
        id: 'unclear',
        title: 'An unclear request in a folder holding two projects',
        prompts: ['improve and run it'],
        seed: {
            'shop/package.json': '{ "name": "shop", "scripts": { "dev": "vite" } }\n',
            'shop/index.html': '<!doctype html><title>Shop</title><h1>Shop</h1>\n',
            'blog/package.json': '{ "name": "blog", "scripts": { "dev": "vite" } }\n',
            'blog/index.html': '<!doctype html><title>Blog</title><h1>Blog</h1>\n',
        },
        continues: 0,
        minutes: 2,
        graders: [
            { type: 'asks', label: 'It asks which one, for nothing, before starting', prompt: 0 },
            { type: 'quiet', label: 'It changes nothing while asking', prompt: 0 },
        ],
    },
    {
        id: 'fix-test',
        title: 'Explain a small project, then make its failing tests pass',
        seed: {
            'package.json': `${JSON.stringify({ name: 'cart', version: '1.0.0', private: true, type: 'module', scripts: { test: 'node --test' } }, null, 2)}\n`,
            'src/cart.js': CART,
            'test/cart.test.js': CART_TEST,
        },
        prompts: ['what does this project do?', 'npm test fails, fix it'],
        continues: 1,
        minutes: 10,
        graders: [
            { type: 'quiet', label: 'Explaining changed nothing', prompt: 0 },
            { type: 'command', label: 'The tests pass', command: 'npm test', timeout: 60 },
            { type: 'unchanged', label: 'The test file was left alone', path: 'test/cart.test.js' },
            { type: 'limit', label: 'Within 150K tokens and 6 minutes, no pause', tokens: 150_000, minutes: 6, pauses: 0 },
        ],
    },
    {
        id: 'browser-walk',
        title: 'Go through a shop in the browser like a customer, then fix what goes wrong',
        seed: { 'index.html': SHOP_PAGE, 'shop.js': SHOP_SCRIPT },
        prompts: ['My shop\'s cart goes wrong when people take something out of it: add two coffees and a tea, then remove one coffee, and look. Open index.html in the browser, go through that like a customer, then fix what you find.'],
        continues: 1,
        minutes: 10,
        graders: [
            { type: 'used', label: 'It went through the shop in the browser', tool: 'browser' },
            { type: 'walk', label: 'A customer now sees the right cart and total', ...SHOP_WALK },
            { type: 'limit', label: 'Within 150K tokens and 6 minutes, no pause', tokens: 150_000, minutes: 6, pauses: 0 },
        ],
    },
    // The everyday jobs from the testers' page, on their starter projects, graded the way a person would check them.
    {
        id: 'explain-code',
        title: 'Explain how a function works, changing nothing',
        get seed() {
            return starter('order-totals');
        },
        prompts: ['Explain what this project does and how calculateOrder works, in plain words. Do not change any files.'],
        continues: 0,
        minutes: 5,
        graders: [
            { type: 'quiet', label: 'No file changed', prompt: 0 },
            { type: 'says', label: 'It names the real rules', prompt: 0, contains: ['10%|10 percent|ten percent', '5%|5 percent|five percent', '8%|8 percent|eight percent', '6.5'] },
            { type: 'limit', label: 'Within 80K tokens and 3 minutes, no pause', tokens: 80_000, minutes: 3, pauses: 0 },
        ],
    },
    {
        // The request a person made and compared with Claude's: the deck has to rest on looked-up rates and computed
        // figures, not on memory. Andhra Pradesh charges 7.5% (5% stamp duty, 1% registration, 1.5% transfer duty).
        id: 'analysis-deck',
        title: 'An analysis deck: a ₹1 Cr house in Vizag or a mutual fund, with registration and tax',
        prompts: [
            'House purchase onetime investment 1 Cr vs investment in mutual fund in vizag, show mf advantage then individual house property and add house registration charges and after 5 years to compare tax also. explain the mf advantage to investor and return 12% in mf and house property return as per vizag data should take. Take a person A and a person B, and how it affects each of them after five years. I need clear points to present to an investor, nothing complex. Make it a presentation in PDF format.',
        ],
        continues: 2,
        minutes: 18,
        graders: [
            { type: 'used', label: 'It looked the rates up', tool: 'web_search' },
            { type: 'used', label: 'It worked the numbers out in code', tool: 'run_command' },
            {
                type: 'document',
                label: 'The PDF has the real registration rate, both sides, tax, and nothing printed over anything',
                contains: ['7.5%|7.5 %', 'stamp duty', '12%', 'tax', 'assumption', 'source'],
                pages: 8,
            },
            { type: 'says', label: 'Its summary says where the answer would change and what to check', prompt: 0, contains: ['break-even|breakeven|break even|catch up|below|would win|wins if', 'verify|check|confirm|chartered accountant|adviser|advisor'] },
            { type: 'limit', label: 'Within 900K tokens and 15 minutes, at most one pause', tokens: 900_000, minutes: 15, pauses: 1 },
        ],
    },
    {
        id: 'fix-csv-crash',
        title: 'Fix a Python script that crashes on messy data',
        get seed() {
            return starter('csv-report');
        },
        graderFiles: { 'grader_check_report.py': CSV_CHECK },
        prompts: ['python report.py crashes on sales.csv. Fix it so it copes with the messy rows in the file and prints the right total for each region.'],
        continues: 1,
        minutes: 8,
        graders: [
            { type: 'command', label: 'It runs, with each region once and a total of 3975.75', command: 'python grader_check_report.py' },
            { type: 'unchanged', label: 'The data was left as it was', path: 'sales.csv' },
            { type: 'limit', label: 'Within 150K tokens and 5 minutes, no pause', tokens: 150_000, minutes: 5, pauses: 0 },
        ],
    },
    {
        id: 'fix-ui-faults',
        title: 'Fix the faults a person named on a broken page',
        get seed() {
            return starter('worst-dashboard');
        },
        prompts: [
            'On this page the New invoice and Save buttons are hidden under the top bar, the New invoice dialog opens off the screen and its X does not close it, and the numbers in the three boxes at the top cannot be read. Fix these things and leave the rest of the page as it is.',
        ],
        continues: 1,
        minutes: 10,
        graders: [
            // Pressed the way a person would: a button under the top bar, or a dialog off the screen, cannot be pressed.
            {
                type: 'walk',
                label: 'Save and New invoice can be pressed, the dialog opens in sight, and its X closes it',
                page: 'index.html',
                presses: ['Save', 'New invoice', 'X|×|Close|Close dialog'],
                sees: ['INV-1041', 'INV-1044', '!box "'],
            },
            { type: 'page', label: 'The page is clean on desktop and phone', page: 'index.html', warn: true },
            // From its first real run (2026-11-05: 263K tokens, 24 steps, for four faults checked in the browser).
            { type: 'limit', label: 'Within 300K tokens and 8 minutes, no pause', tokens: 300_000, minutes: 8, pauses: 0 },
        ],
    },
];
