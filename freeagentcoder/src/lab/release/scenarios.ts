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
    /** No year, employer, count, price, phone or e-mail the person never gave. */
    | { type: 'facts'; label: string }
    /** The page (built first by an earlier grader when it needs a build) loads with no errors, nothing hidden or cut off, at desktop and phone widths; screenshots of both. */
    | { type: 'page'; label: string; page: string }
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
    /** How much the whole scenario may use. */
    | { type: 'limit'; label: string; tokens?: number; minutes?: number; pauses?: number };

export interface Scenario {
    id: string;
    title: string;
    prompts: string[];
    /** Files the folder starts with. */
    seed?: Record<string, string>;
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

export const SCENARIOS: Scenario[] = [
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
];
