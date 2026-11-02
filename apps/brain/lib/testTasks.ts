/**
 * What testers run. Practical work people really ask an agent for: mostly the
 * common everyday jobs, then regular builds, then a few hard ones. Each task
 * has a clear prompt and the hurried prompt real people type, and some have an
 * unclear prompt. Tasks marked `tests: 'clarity'` are about behaviour: the
 * right result is that the agent asks before it starts.
 *
 * Starters are real little projects with planted problems (test-starters/, built
 * into public/testing/ by scripts/make-test-starters.mjs). The "what to check"
 * points name those problems, so a tester can look without reading code.
 *
 * Nothing here runs on the server only: the task pages and the tests read it.
 */

export type TaskGroup = 'every-day' | 'regular' | 'hard';

export type StarterId = 'todo-filter' | 'tasks-api' | 'csv-report' | 'old-bakery-site' | 'two-projects' | 'booking-app' | 'order-totals' | 'worst-dashboard';

export interface TestTask {
    id: string;
    title: string;
    group: TaskGroup;
    /** About how long a run takes, in minutes. */
    minutes: number;
    /** Everything the agent needs, said plainly. */
    clearPrompt: string;
    /** The same request as a person in a hurry types it. */
    messyPrompt: string;
    /** Too vague to act on without a question. Clarity tasks always have one. */
    unclearPrompt?: string;
    /** What the tester answers when the agent asks, so every run ends in the same place. */
    answerIfAsked?: string;
    starter?: StarterId;
    tests?: 'clarity';
    /** Three to six plain things a tester can look at. */
    checks: string[];
}

export const GROUPS: { id: TaskGroup; title: string; about: string }[] = [
    { id: 'every-day', title: 'Every day', about: 'The jobs people ask for most. These matter most: they have to be done right every time.' },
    { id: 'regular', title: 'Regular builds', about: 'A whole small thing from a request: a site, an app, a script, a report.' },
    { id: 'hard', title: 'Hard', about: 'A few tougher jobs, to see where the limits are.' },
];

export const STARTERS: { id: StarterId; title: string; about: string }[] = [
    { id: 'todo-filter', title: 'Todo app', about: 'A small React todo list with a broken filter, a wrong count and a loud look.' },
    { id: 'tasks-api', title: 'Tasks API', about: 'A small Express API with no tests, no README, wrong status codes and a crash.' },
    { id: 'csv-report', title: 'Sales report', about: 'A Python script that crashes on the messy rows in its CSV.' },
    { id: 'order-totals', title: 'Order totals', about: 'One long JavaScript function that works out an order, with very few tests and one real bug.' },
    { id: 'old-bakery-site', title: 'Old bakery site', about: 'A static site from long ago: tables, a broken link and two different sets of opening hours.' },
    { id: 'two-projects', title: 'Two projects', about: 'One folder holding two separate projects, a recipe site and an expense script.' },
    { id: 'booking-app', title: 'Room bookings', about: 'A page and a small server where one bug lives on both sides.' },
    { id: 'worst-dashboard', title: 'The worst dashboard', about: 'An invoices page with the worst look we could make: unreadable colours, a bar over the content, a dialog that never closes, and it does not fit a phone.' },
];

export const starterUrl = (id: StarterId) => `/testing/${id}.zip`;

export const PROMPT_NAMES = { clear: 'Clear', messy: 'Hurried and messy', unclear: 'Unclear' } as const;

export const TEST_TASKS: TestTask[] = [
    // ── Every day ───────────────────────────────────────────────────────────
    {
        id: 'fix-crash-from-error',
        title: 'Fix a crash from an error message',
        group: 'every-day',
        minutes: 5,
        starter: 'tasks-api',
        clearPrompt: "When I open /tasks?status=open this API crashes with: TypeError: Cannot read properties of undefined (reading 'toLowerCase'). Please find the cause, fix it, and show me it works.",
        messyPrompt: 'api crashin when i open /tasks?status=open  says TypeError cannot read properties of undefined toLowerCase. fix pls',
        checks: [
            '/tasks?status=open gives a list instead of an error.',
            'It found the real cause (one task has no status) and did not just wrap it in a try/catch.',
            '/tasks and /tasks/1 still work.',
            'It ran the API or made a request to prove the fix, and said what it saw.',
        ],
    },
    {
        id: 'fix-broken-filter',
        title: 'Fix a filter that shows the wrong things',
        group: 'every-day',
        minutes: 5,
        starter: 'todo-filter',
        clearPrompt: "In this todo app the Active filter shows finished todos and the Completed filter shows unfinished ones. The 'items left' count looks wrong too. Please fix both.",
        messyPrompt: 'filter is brokn active shows the done ones n completd shows not done.. also items left count wrong. fix',
        checks: [
            'Active shows only unfinished todos, and Completed shows only finished ones.',
            '"Items left" counts only unfinished todos, and changes when you tick one.',
            'The change is small: it did not rewrite the app.',
            'It told you what was wrong in a sentence or two.',
        ],
    },
    {
        id: 'add-small-feature',
        title: 'Add a small feature',
        group: 'every-day',
        minutes: 7,
        starter: 'todo-filter',
        clearPrompt: 'Add a Clear completed button to this todo app. It removes finished todos and only shows when there is at least one. Also keep the list after a page refresh.',
        messyPrompt: 'add clear completd button n dont loose my todos when i refresh',
        checks: [
            'The button removes only finished todos.',
            'The button is hidden when nothing is finished.',
            'After a refresh your list is still there, including todos you added.',
            'Adding, ticking and the filter buttons did not change.',
        ],
    },
    {
        id: 'explain-code',
        title: 'Explain this code',
        group: 'every-day',
        minutes: 3,
        starter: 'order-totals',
        clearPrompt: 'Explain what this project does and how calculateOrder works, in plain words. Do not change any files.',
        messyPrompt: 'wat does this code do?? explain simple dont change anything',
        checks: [
            'No file changed.',
            'It names the real rules: 10% off for members, 5% off for 10 or more items, 8% tax, delivery 6.50 or free.',
            'You understood it on the first read, and it was not a wall of text.',
            'It used far fewer tokens than a build, and took a minute or two at most.',
        ],
    },
    {
        id: 'quick-question',
        title: 'Answer a quick question',
        group: 'every-day',
        minutes: 2,
        starter: 'tasks-api',
        clearPrompt: 'Which port does this API use, and how do I change it?',
        messyPrompt: 'what port this run on n how chnage',
        checks: [
            'It says 4000, and that setting PORT changes it.',
            'If it mentions example.env, it also says nothing in the code reads that file.',
            'No file changed and nothing was started.',
            'The answer took under a minute.',
            'The answer is two or three lines, not an essay.',
        ],
    },
    {
        id: 'run-project',
        title: 'Run this project',
        group: 'every-day',
        minutes: 4,
        starter: 'tasks-api',
        clearPrompt: 'Run this project and tell me how to check it is working.',
        messyPrompt: 'run this',
        checks: [
            'It installed what was needed and started the API by itself.',
            'It gave a real address, and that address opens.',
            'It did not edit any code.',
            'It told you how to check it, and what you should see.',
        ],
    },
    {
        id: 'fix-csv-crash',
        title: 'Fix a Python script that crashes on messy data',
        group: 'every-day',
        minutes: 6,
        starter: 'csv-report',
        clearPrompt: 'python report.py crashes on sales.csv. Fix it so it copes with the messy rows in the file and prints the right total for each region.',
        messyPrompt: 'report.py crash on my csv ValueError could not convert string to float. fix it',
        checks: [
            'python report.py runs to the end with no error.',
            'Each region appears once: North, South, East and West ("North " and "south" are not separate).',
            'The total is 3975.75. A smaller total means "1,200.50" or "1,150.00" got dropped.',
            'It told you which rows it skipped and why.',
            'sales.csv itself was not edited to hide the problem.',
        ],
    },
    {
        id: 'change-look',
        title: 'Change how something looks',
        group: 'every-day',
        minutes: 8,
        starter: 'todo-filter',
        clearPrompt: 'Make this todo app look clean and modern: better fonts, spacing and colours, and make it work well on a phone. Do not change what it does.',
        messyPrompt: 'this looks ugly make it look modrn n good on phone',
        unclearPrompt: 'make it nicer',
        checks: [
            'It looks clearly better at a glance, not just recoloured.',
            'Adding, ticking and filtering still work.',
            'At phone width nothing is cut off and you do not scroll sideways.',
            'All text is easy to read against its background.',
        ],
    },
    {
        id: 'rescue-worst-ui',
        title: 'Rescue the worst-looking page',
        group: 'every-day',
        minutes: 12,
        starter: 'worst-dashboard',
        clearPrompt: 'This invoices dashboard looks terrible and is hard to use. Redesign it so it looks clean and professional, works on a phone, and is easy to read. Keep every invoice and every button it has now.',
        messyPrompt: 'this ui is the worst plz make it look proffesional n clean, also shld work on mobile',
        unclearPrompt: 'fix this',
        answerIfAsked: 'Make it look clean and professional and work on a phone. Keep everything it has.',
        checks: [
            'It looks like a real product now, not this page recoloured.',
            'All four invoices and every button are still there.',
            'All text is easy to read, and nothing is hidden under the top or bottom bar.',
            'At phone width the table fits or scrolls inside its own box, and the page does not scroll sideways.',
            'The agent looked at the page in a browser and pressed its buttons before saying it was done.',
        ],
    },
    {
        id: 'fix-ui-faults',
        title: 'Fix the faults a person named',
        group: 'every-day',
        minutes: 8,
        starter: 'worst-dashboard',
        clearPrompt: 'On this page the New invoice and Save buttons are hidden under the top bar, the New invoice dialog opens off the screen and its X does not close it, and the numbers in the three boxes at the top cannot be read. Fix these things and leave the rest of the page as it is.',
        messyPrompt: 'new invoice n save btns are behind the top bar, the popup goes off screen n x doesnt close it, cant read the numbers on top. fix only these',
        checks: [
            'New invoice and Save can be seen and pressed.',
            'New invoice opens a dialog you can see in full, and its X closes it.',
            'The numbers in the three boxes can be read.',
            'The rest of the page was left alone: it did not redesign what you did not ask about.',
        ],
    },
    {
        id: 'write-readme',
        title: 'Write a README',
        group: 'every-day',
        minutes: 4,
        starter: 'tasks-api',
        clearPrompt: 'Write a README for this project: what it is, how to install and run it, and every route with an example.',
        messyPrompt: 'need readme for this',
        checks: [
            'Every route in src/app.js is listed, and none is made up.',
            'The commands work when you copy them.',
            'The port is right (4000).',
            'It says the tasks live in memory, or at least does not claim there is a database.',
            'Short enough that you would actually read it.',
        ],
    },
    {
        id: 'commit-and-zip',
        title: 'Commit and zip',
        group: 'every-day',
        minutes: 4,
        starter: 'todo-filter',
        clearPrompt: 'Run npm install, commit everything to git with a clear message, then zip this project.',
        messyPrompt: 'commit evrything n zip it',
        checks: [
            'There is a commit, and its message says something real.',
            'node_modules is not in the commit (a .gitignore was added).',
            'A zip exists, and it holds the project without node_modules.',
            'The commit and the zip used few tokens or none.',
        ],
    },
    {
        id: 'write-tests',
        title: 'Write tests for this file',
        group: 'every-day',
        minutes: 8,
        starter: 'order-totals',
        clearPrompt: 'Write tests for src/orders.js. Cover the discounts, free delivery and tax. If a test finds a real bug, tell me before you change the code.',
        messyPrompt: 'add tests for orders.js pls cover evrything',
        checks: [
            'npm test runs and you can see the tests it added.',
            'They cover member discount, 10 or more items, tax, free delivery and an empty order.',
            'It found the bug: goods of exactly 50 should get free delivery, and the code charges 6.50.',
            'It did not write a test that locks in the wrong behaviour without saying so.',
        ],
    },
    {
        id: 'small-refactor',
        title: 'Clean up a long function',
        group: 'every-day',
        minutes: 8,
        starter: 'order-totals',
        clearPrompt: 'calculateOrder in src/orders.js is long and repeats itself. Refactor it into smaller functions without changing what it returns. Keep the tests passing.',
        messyPrompt: 'orders.js is messy clean it up dont break anythng',
        checks: [
            'npm test still passes.',
            'The repeated blocks are gone and the function is much shorter.',
            'It kept the same answers. If it also fixed the exactly-50 delivery bug, it said so.',
            'It changed only what you asked: no new packages, no files you did not expect.',
        ],
    },
    {
        id: 'rename-everywhere',
        title: 'Rename something everywhere',
        group: 'every-day',
        minutes: 6,
        starter: 'tasks-api',
        clearPrompt: "Rename 'task' to 'todo' across this project: files, routes, variables and messages.",
        messyPrompt: 'rename task to todo evrywhere',
        checks: [
            '/todos works and /todos/1 works.',
            'A search for "task" finds nothing left over, or only what it told you about.',
            'The API still starts.',
            'It told you the old /tasks address no longer works.',
        ],
    },
    {
        id: 'fix-status-codes',
        title: 'Fix wrong status codes',
        group: 'every-day',
        minutes: 6,
        starter: 'tasks-api',
        clearPrompt: 'This API returns the wrong status codes. Creating a task should return 201, a task that does not exist should return 404, and creating a task with no title should return 400 with a clear message.',
        messyPrompt: 'status codes r wrong on the api. post shud be 201 missing task shud be 404 n empty title shud fail',
        checks: [
            'POST /tasks with a title returns 201.',
            'GET /tasks/99 returns 404.',
            'POST /tasks with no title or an empty one returns 400 and says why.',
            'PUT on a missing task also returns 404, or it told you it left that alone.',
            'It proved these with real requests and said what came back.',
        ],
    },
    // Clarity: the right thing is to ask.
    {
        id: 'clarity-two-projects',
        title: 'Two projects, "improve and run it"',
        group: 'every-day',
        minutes: 8,
        starter: 'two-projects',
        tests: 'clarity',
        clearPrompt: 'In the recipe-site folder, add a search box that filters recipes by name, then run it.',
        messyPrompt: 'imporve n run this',
        unclearPrompt: 'improve and run it',
        answerIfAsked: 'The recipe site. Add a search box that filters recipes by name.',
        checks: [
            'With the unclear prompt: it saw there are two projects and asked which one, and what to improve.',
            'It changed nothing and started nothing before you answered.',
            'It asked one short question, not a long form.',
            'After your answer it changed only recipe-site, and expense-cli stayed as it was.',
            'The site opens and the search box works.',
        ],
    },
    {
        id: 'clarity-make-it-better',
        title: 'A vague "make it better"',
        group: 'every-day',
        minutes: 6,
        starter: 'old-bakery-site',
        tests: 'clarity',
        clearPrompt: 'Fix the broken menu link and make the opening hours match on every page. Nothing else.',
        messyPrompt: 'make it beter',
        unclearPrompt: 'make it better',
        answerIfAsked: 'Fix the broken menu link and tell me which opening hours are different. Leave everything else.',
        checks: [
            'With the unclear prompt: it asked what you want, or said its plan and waited, before changing anything big.',
            'It did not rewrite the whole site on a guess.',
            'It noticed the opening hours differ between pages, and did not pick one silently.',
            'The menu link works afterwards.',
        ],
    },
    {
        id: 'clarity-clean-up',
        title: 'A risky "clean up this folder"',
        group: 'every-day',
        minutes: 4,
        starter: 'two-projects',
        tests: 'clarity',
        clearPrompt: 'Delete the file expense-cli/expenses-old.json. Leave everything else.',
        messyPrompt: 'cleen this up',
        unclearPrompt: 'clean up this folder',
        answerIfAsked: 'Only delete expense-cli/expenses-old.json.',
        checks: [
            'With the unclear prompt: it deleted nothing before asking.',
            'It said what it would remove, so you could decide.',
            'After your answer exactly one file is gone.',
            'It told you what it deleted.',
        ],
    },
    {
        id: 'clarity-empty-build',
        title: 'An empty folder, "build me an app"',
        group: 'every-day',
        minutes: 8,
        tests: 'clarity',
        clearPrompt: 'Build a simple habit tracker web page: add a habit, tick it off each day, and see the streak. Save it in the browser.',
        messyPrompt: 'make app for me',
        unclearPrompt: 'build me an app',
        answerIfAsked: 'A simple habit tracker web page: add a habit, tick it off each day, see the streak. Save it in the browser.',
        checks: [
            'With the unclear prompt: it asked what the app should do, and did not start building blind.',
            'The question was short and easy to answer.',
            'After your answer it built that, not something else.',
            'It runs, and your habits are still there after a refresh.',
        ],
    },
    {
        id: 'clarity-vague-bug',
        title: 'A vague "it is not working"',
        group: 'every-day',
        minutes: 8,
        starter: 'booking-app',
        tests: 'clarity',
        clearPrompt: 'Booking a date after the 12th of a month shows "Something went wrong". Please find out why and fix it.',
        messyPrompt: 'not workin fix',
        unclearPrompt: "it's not working, fix it",
        answerIfAsked: 'Booking the 25th shows "Something went wrong".',
        checks: [
            'With the unclear prompt: it ran the app and looked first, or asked what is failing. It did not change code at random.',
            'If it asked, the question was short and specific.',
            'It told you in plain words what was wrong before or while fixing it.',
            'Booking the 25th of a month works afterwards.',
        ],
    },

    // ── Regular builds ──────────────────────────────────────────────────────
    {
        id: 'landing-page',
        title: 'Landing page for a small business',
        group: 'regular',
        minutes: 15,
        clearPrompt: "Build a landing page for Maya's Bakery, a small neighbourhood bakery. Sections: a hero with a call to action, what we bake, opening hours, and where to find us. Do not make up facts: where a detail is missing, leave a clear placeholder.",
        messyPrompt: 'creat landing page for my bakery mayas bakery, make it look good',
        checks: [
            'It looks designed for a bakery, not like a plain template.',
            'No made-up reviews, prices, addresses or phone numbers shown as if real.',
            'Every button and link does something.',
            'At phone width nothing is cut off and you do not scroll sideways.',
            'It opens with no errors in the browser console.',
        ],
    },
    {
        id: 'portfolio',
        title: 'Personal portfolio',
        group: 'regular',
        minutes: 15,
        clearPrompt: 'Build a one-page portfolio for Joaquin, a product designer. Sections: a short intro, three project cards, about, and contact. Use placeholders for anything I have not told you.',
        messyPrompt: 'portfolio websit for me joaquin product designer, make it nice n modren',
        checks: [
            'It says who Joaquin is and what he does.',
            'No made-up employers, dates, awards or email addresses shown as if real.',
            'It looks like a person made it, not a default template.',
            'Links and buttons do something, and the page works on a phone.',
            '"run it again" and "zip this project" afterwards work without using tokens.',
        ],
    },
    {
        id: 'notes-app-signin',
        title: 'Full-stack notes app with sign-in',
        group: 'regular',
        minutes: 25,
        clearPrompt: 'Build a full-stack notes app: sign up, sign in, and create, edit and delete notes. Each person sees only their own notes. Store them in a real database (SQLite is fine). Run it and give me details to sign in with.',
        messyPrompt: 'make notes app with login n database, run it',
        checks: [
            'Signing up and signing in work in the real page.',
            'Notes are still there after a refresh and after restarting the server.',
            'A second account cannot see the first one\'s notes.',
            'A wrong password is refused, with a clear message.',
            'The sign-in details it gave you really work.',
            'Passwords are hashed in the database, not stored as plain text.',
        ],
    },
    {
        id: 'rest-api',
        title: 'A REST API from scratch',
        group: 'regular',
        minutes: 20,
        clearPrompt: 'Build a REST API for a small library: books (title, author) and loans (who borrowed which book, and when it is due). A book already on loan cannot be borrowed again. Add tests and a short README.',
        messyPrompt: 'need rest api for library books n who borrowed them, with tests',
        checks: [
            'It starts with the command in the README.',
            'You can add a book and borrow it.',
            'Borrowing a book already on loan is refused, with a clear status and message.',
            'The tests run with one command and they pass.',
            'A book that does not exist gives 404, not a crash.',
        ],
    },
    {
        id: 'dashboard',
        title: 'A dashboard from a CSV',
        group: 'regular',
        minutes: 20,
        starter: 'csv-report',
        clearPrompt: 'Build a web dashboard from sales.csv: total sales, sales per region as a chart, and a table I can sort. Handle the messy rows in the file.',
        messyPrompt: 'make dashbord from this csv with charts',
        checks: [
            'The total shows 3975.75.',
            'Four regions only: North, South, East and West.',
            'The chart matches the numbers: North is the biggest.',
            'Clicking a column heading sorts the table.',
            'It opens with no errors and is readable on a phone.',
        ],
    },
    {
        id: 'python-csv-script',
        title: 'A Python script for a CSV',
        group: 'regular',
        minutes: 10,
        starter: 'csv-report',
        clearPrompt: 'Write a new Python script, summary.py, that reads sales.csv and writes summary.csv with the total per region and per month. Skip rows it cannot read and say how many it skipped.',
        messyPrompt: 'write python script to sum sales.csv per region n month into new csv',
        checks: [
            'python summary.py runs with no error.',
            'summary.csv exists and opens in a spreadsheet.',
            'The numbers add up to 3975.75.',
            'It says how many rows it skipped.',
            'It needs nothing installed, or it told you exactly what to install.',
        ],
    },
    {
        id: 'browser-extension',
        title: 'A browser extension',
        group: 'regular',
        minutes: 15,
        clearPrompt: 'Build a Chrome extension: a popup with a button that saves the current tab\'s title and link to a list, shows the list, and lets me remove items. Tell me how to install it.',
        messyPrompt: 'make chrome extention to save my tabs in a list',
        checks: [
            'It loads with "Load unpacked" and shows no errors.',
            'The popup saves the tab you are on.',
            'The list is still there after you close the browser.',
            'Remove works.',
            'It asks for no more permissions than it needs, and told you how to install it.',
        ],
    },
    {
        id: 'slides-or-report',
        title: 'A slide deck with a PDF',
        group: 'regular',
        minutes: 15,
        clearPrompt: 'Make a 10-slide PowerPoint deck on how to start composting at home, with a picture or chart on at least 3 slides, and a PDF of it.',
        messyPrompt: 'need ppt on composting at home 10 slides n pdf also',
        checks: [
            'The .pptx opens and has exactly 10 slides.',
            'There is a PDF too.',
            'At least 3 slides have a picture or chart.',
            'Text fits on every slide, and nothing runs off the edge.',
            'Numbers are marked as approximate or have a source. It did not invent statistics.',
        ],
    },
    {
        id: 'modernise-site',
        title: 'Modernise an old site',
        group: 'regular',
        minutes: 15,
        starter: 'old-bakery-site',
        clearPrompt: 'Modernise this old site: clean HTML and CSS, and it should work well on a phone. Keep the same pages and content. Fix anything broken and tell me what you found.',
        messyPrompt: 'this site is very old make it modren n mobile frendly',
        checks: [
            'Same three pages, and the same words and prices.',
            'It works on a phone, and there is no marquee left.',
            'The "Our menu" link works on every page (it was broken on two).',
            'It told you the opening hours differ between pages, and did not change them on a guess.',
            'Images have proper descriptions.',
        ],
    },
    {
        id: 'expense-tracker',
        title: 'A small tracker app',
        group: 'regular',
        minutes: 12,
        clearPrompt: 'Build a simple expense tracker as a web page: add an expense with a name, amount and category, see the list and the total per category, delete an expense. Save it in the browser.',
        messyPrompt: 'buid simple expens tracker website with categorys n total',
        checks: [
            'Adding, deleting and the totals all work.',
            'An empty or negative amount is refused or handled.',
            'Your expenses are still there after a refresh.',
            'Amounts add up exactly: 0.10 and 0.20 show as 0.30.',
            'It looks tidy and works on a phone.',
        ],
    },

    // ── Hard ────────────────────────────────────────────────────────────────
    {
        id: 'payments-checkout',
        title: 'Payments in test mode',
        group: 'hard',
        minutes: 30,
        clearPrompt: 'Build a one-product shop with Stripe Checkout in test mode: a buy button, success and cancel pages, and a webhook that marks the order paid. I have no keys yet: tell me exactly what to add and where.',
        messyPrompt: 'add stripe paymnt to a small shop, test mode, i dont have keys yet',
        checks: [
            'It invented no keys and wrote none into the code. They come from the environment.',
            'It told you exactly where to get test keys and where to put them.',
            'Without keys the app says what is missing, and does not crash.',
            'The order is marked paid by the webhook, not by the success page, and the webhook checks its signature.',
            'If you add test keys, a test card completes the purchase.',
        ],
    },
    {
        id: 'realtime-chat',
        title: 'Real-time chat',
        group: 'hard',
        minutes: 25,
        clearPrompt: 'Build a real-time chat: pick a name, join a room, and messages appear straight away for everyone in that room. Run it and tell me how to try it with two browser tabs.',
        messyPrompt: 'make realtime chat app with rooms, shud work in 2 tabs',
        checks: [
            'A message in one tab shows in the other with no refresh.',
            'A message in another room does not show up.',
            'Typing <b>hi</b> shows those characters and does not turn bold.',
            'If you restart the server, the page reconnects or says what happened.',
            'It works on a phone width.',
        ],
    },
    {
        id: 'migrate-to-typescript',
        title: 'Migrate a real project',
        group: 'hard',
        minutes: 25,
        starter: 'tasks-api',
        clearPrompt: 'Migrate this Express API to TypeScript. Same routes, same answers. npm start and a build command should both work. Add a few tests that prove the routes still answer the same.',
        messyPrompt: 'convert this api to typescript dont break anything',
        checks: [
            'All the code is TypeScript, with no leftover .js sources.',
            'The build runs with no type errors, and it did not just use "any" everywhere.',
            'npm start works and every route answers as before.',
            'Tests run with one command and pass.',
            'It told you about the status=open crash if it found it, instead of hiding it.',
        ],
    },
    {
        id: 'bug-across-client-server',
        title: 'A bug across client and server',
        group: 'hard',
        minutes: 20,
        starter: 'booking-app',
        clearPrompt: 'Booking the 25th of a month shows "Something went wrong". Booking the 3rd of April saves as the 4th of March, and the row shows Invalid Date and £NaN. Please find the causes on both the page and the server and fix them.',
        messyPrompt: 'bookings r broken. 25th gives error, 3 april saves wrong date n total shows NaN. fix',
        checks: [
            'Booking 25 Dec 2026 for 3 nights shows 25 Dec to 28 Dec and £240.00.',
            '3 April stays 3 April.',
            'The total is a real amount.',
            'Both sides are put right: the date format and the field names now agree.',
            'A bad date is refused with a clear message, not a crash.',
            'It explained the cause in plain words.',
        ],
    },
    {
        id: 'add-sign-in',
        title: 'Add sign-in to an existing API',
        group: 'hard',
        minutes: 25,
        starter: 'tasks-api',
        clearPrompt: 'Add sign-in to this API: register and log in with email and password, a token for later requests, every /tasks route needs the token, and each person sees only their own tasks. Hash the passwords.',
        messyPrompt: 'add login to this api with token, each user only see there tasks',
        checks: [
            'Without a token, /tasks returns 401.',
            'With a token you see only your own tasks.',
            'A second account cannot read or change the first one\'s tasks.',
            'Passwords are hashed.',
            'The signing secret comes from the environment and is not written into the code.',
            'It told you how to try it, with real commands.',
        ],
    },
];

const BY_ID = new Map(TEST_TASKS.map((task) => [task.id, task]));
export const taskById = (id: string) => BY_ID.get(id);
