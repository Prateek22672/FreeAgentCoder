# Changelog

## 0.6.7 — in progress

### Added

- **It keeps going while you are away.** A long task asks once at the start: "Want me to keep going on my own if you step away?" Say yes and it gives the routine OKs itself (installing, writing files, running the build), while anything risky (deleting files, git push, a deploy, anything outside the project) still waits for you. Its header shows **On my own · 3 allowed**, with the steps it allowed in the tooltip; click it to have it ask again. **Always for long tasks** skips the question next time. In the notification for a waiting OK, **Allow all for this task** does the same from another window.
- **It picks up again when your keys are back.** When every key has hit its limit, the task no longer just stops: it says when it will carry on ("I'll pick this up again on my own at 10:13 PM (in 13 min): Gemini · Gemini 2 is free again") and does so 15 seconds after the first key is free, with **Continue now** and **Don't** in the meantime; and a task that pauses at its token limit goes on by itself five seconds later while it is making progress (it changed files or passed a check in that part), up to three times per request, so you never have to press Continue on a task that is getting somewhere; one that changed nothing stops and says why instead. The pause itself reads "Paused after 512K tokens. Nothing is lost." It does this up to six times before waiting for you, and the **Auto Resume** setting turns it off. The task reads "Paused for key limits" instead of "Failed".
- **Explains like a teammate.** When it finds a problem it says what happened, why, and what it is doing about it, in plain words, explains a technical term the first time, and ends with one "Want me to…?" when there is a natural next step instead of a list.
- **The plan stays in sight.** Once a task's plan scrolls up out of view, a slim bar at the top of the chat says where the task stands ("Step 3 of 4 · Update PricingCard for yearly prices"), with the plan's progress along its edge, and turns green with "Plan done" when every step is. Click it to see every step without losing your place; **Show in chat** goes back to the plan itself. Before, checking the plan meant scrolling back up past everything the task had done since.
- **MCP servers in Settings.** A new **MCP servers** section shows each connected server with whether it works right now: a green dot and how many tools it has, or the exact problem ("It needs the token GITHUB_TOKEN"). Connect any of the checked servers from the same page, **Reconnect** one that stopped working (a new token, a new sign-in), or **Remove** it with the token it used. A project's own `.mcp.json` servers are listed too.
- **The project at a glance.** The home screen shows the open project in one line: its name, git branch, and what it is built with (React · TypeScript · Express · MongoDB).
- **Changes summed up.** A finished task's file list says the whole change in its title ("8 files changed · +52 −7"), and a long list shows its first five with **Show 3 more**.
- **Sites with more varied, better type.** A library of 179 font families that any site may use (139 from Google Fonts, 40 from Fontshare: Satoshi, General Sans, Zodiak, Clash Display, Switzer and more), each with the weights and italics it really has. Every design direction keeps its own fonts as one choice and has four to seven alternatives in the same character, so two sites in one direction need not share a typeface; the same request keeps its fonts. Every font address was checked live with both services. A portfolio keeps its direction's fonts (its starter is measured for them), and a brief that names its own fonts gets those.
- **Keys you can tell apart.** A key added without a name is called after its provider ("Gemini 1", "Gemini 2", "Groq 1"), and keys an earlier version called "Key 1", "Key 2" are renamed the same way; names you typed stay. Settings → API Keys starts with how many keys you have (hover it for each provider's count).

### Fixed

- **No more `npx tsc` downloading the wrong package.** Run where TypeScript is not installed, `npx tsc` fetches an old, unrelated package also named tsc ("This is not the tsc command you are looking for"); a real task did that at the project root. It is now refused before it runs, with the folders that do have TypeScript ("`cd packlight/client && npx tsc --noEmit`, or `npm run build --prefix packlight/client`").
- **"link?" answered at once, with the app's own link.** Fyx started PackLight and said nothing about where: its dev script runs the API and the page together, the API's "listening on port 4000" came first, and the start stopped waiting there. Then "link?" went to a model for two minutes, was sent back twice as "Nothing was built", and ended "Not finished". Now a dev script waits for the page's own address (Vite's and Next's "Local:" line, up to 20 seconds) and that address wins over the API's; "link?" finds the app among the servers running on your computer when the chat did not start it; and running the project counts as done once the app is being served, however it got started.
- **Deleting what you asked for: no second OK, and Undo brings it back.** "delete the current packlight zip" made a new zip (Fyx saw "zip"), and "delete that zip folder" then stopped for an OK on `rm -f packlight.zip` and took a minute. Now Fyx deletes what you name at once, with no model ("delete the zip" is the only zip there, or the one you named), and never zips when you said delete. A plain delete of named files or folders in the project, by Fyx or the agent, moves them to a trash folder outside the project instead of destroying them, needs no OK in Auto and Auto-edit (Ask mode still asks, as for any file change), and is listed with the task's changes as "1 file deleted", so **Undo changes** puts them back exactly, zips and whole folders too. Deletes with wildcards, of `.git`, of a parent folder or chained with other commands still ask, as before. Also, "remove unused imports" no longer runs `npm uninstall unused imports`: Fyx removes a package only when the project has it, or the request says package.
- **A full-stack app does its main job first, and proves it.** PackLight was delivered with sign-in working and no way to create a trip: the trip form sent "2026-06-15" while the server wanted a full date-time, so every save failed and the form said nothing. The full-stack guide now starts from the product: the brief's main jobs are the plan, each built end to end before polish, sign-in comes ready from the starter and is never rewritten, and extras wait. The starter's server gets `fields.date`, `fields.number` and `fields.text`, which take values the way forms send them and answer "Pick a date" or "This field is required"; forms show the server's message. Before finishing, the agent creates the main record through the API exactly as the form sends it, then signs in and does the main action through the screens, and is done only when the new item shows. When it works, it offers what comes next, such as moving the data and sign-in to Supabase (or Firebase, Neon, MongoDB Atlas).
- **No more checking the same page over and over: it uses the app instead.** On a real PackLight task the agent loaded the sign-in page and the home page more than 30 times, each "no errors", and spent over 3M tokens across four pauses: each check opens a new browser, signed out, so it never got past sign-in, and could not click. A check repeated with nothing done since (no file edited, no command run) is now refused, with how to go further. And a check can use the app like a person: `page.fill('Email', …)`, `page.click('Sign in')`, `page.waitFor('Your trips')`, `page.text()` find fields by their label and buttons by their text, type the way React forms hear it, and say what is on the page when something is missing ("Buttons and links on the page: Sign in"). A scripted check runs once, at the desktop size, with time for its waits (run twice, a sign-up script signed up twice).
- **"hi" is answered at once, and a short message is never turned into a task.** A greeting took 18 to 25 seconds, because it waited on a model, and "ji" was read as "Open the folder at c:\…\zip-chore" and the agent ran `code .`. Greetings, thanks, "how are you", "who are you" and "bye" (in Hindi too: namaste, ji, kaise ho, shukriya) are now answered on your computer in an instant, with no tokens, and the reply knows your project and a task left paused ("Hi! The last task here, "Build PackLight", stopped before it finished. Want me to pick it up?"). A yes to what the agent offered is the request itself: after "Want me to add sign-out too?", "yes", "haan" or "ok do it" adds it, "no" leaves it, and "yes" after a pause continues the task. A short first message the request reader ties to nothing it says gets "What would you like me to do?" instead of a made-up task. Greetings no longer name a chat or fill Recent chats on their own, and the note when Fyx hands a request to Auto is one short line.
- **Quick work goes to the models that answer quickly for you.** The order every install was sent put Gemini's Flash-Lite first for quick questions, explanations and chores; on one key it took 18 to 25 seconds a reply (and 68 seconds for a three-step chore) while NVIDIA answered in 4. FreeAgentCoder now times each small request on your computer, and a provider that has been slow lately moves behind the quick ones for quick work (still ahead of the free router and trial keys), and is trusted again once it is quick, or after six hours. Builds keep the strongest model first, however long it takes.
- **A full-stack brief starts from the starter again.** A brief that opened "Act as a full-stack developer. Build a fully functional web application called PackLight" and went on "the core problem this app solves…" was read as a change to existing code, so the project setup tool was not offered. The agent made up `npm create @freeagentcoder/create-project`, it failed, and it wrote all 24 files by hand, pausing at 1M tokens. Now the opening of a request decides, the model's own reading of the request counts too, and a made-up starter package is refused with the right next step.
- **Fewer tokens on every step.** Plans replaced by a newer one are no longer resent in full (a full-stack task resent seven plans of about 1,100 characters each, every step). References are given only when they really fit: three words in common ("core", "based", "workflow") gave that brief an ASP.NET CRM blueprint and a recruiting site's design. A blueprint built on another stack now needs a request that names it, and when the brief gives its own colours, those win over a design's palette.
- **Long tasks no longer burn a million tokens at a time.** The same full-stack task paused at 1M tokens, and after Continue paused again at 1M (31K tokens a step), without finishing. Every step now resends less: old small edits, files and command output are trimmed too (on that real conversation, what each step resends fell from about 21,500 tokens to 14,500), and next to the full-stack playbook the web one keeps only what the client needs. Package installs get five minutes (a fresh `npm install` was stopped at two, just as it finished). When one model at a provider has just been too busy to answer, its other models get a shorter wait (four busy Gemini models took nearly three minutes before the first reply). A plan nobody has updated since the last reminder gets a nudge to mark the finished steps, so the plan you watch keeps moving.
- **A command that never ends no longer hangs the task, and Stop always works.** Under Git Bash on Windows, `npm run seed` started an in-memory database and never exited; stopping it ended only the shell (npm runs as a script there, in a new Windows process whose parent is gone), so the run showed "Running" for 53 minutes, Stop did nothing, and two seeds with their databases were still running hours later, after VS Code was restarted. Each command's whole process group is now stopped at its time limit, on Stop and when a background server is stopped; a stopped run comes back within seconds whatever it started; and a command that has ended returns even if something it started still holds its output, with a note saying so. A seed now stops any in-memory database it started and exits.
- **A dev-server app's page is checked at its address.** The page of a Vite or similar app (its index.html loads /src/main.tsx) is always blank opened as a file: a task checked it that way five times and hunted a bug that was not there. check_page now says to check the dev server's address instead. A run report no longer says "no Chrome or Edge found" when the page simply was not checked in a browser.
- **The chat's name in the header.** The tab already says FreeAgentCoder, so the panel's header now shows which chat you are in: "New chat" on the home screen, then the chat's first request (never a greeting), cut to fit; click it for all your chats. The home screen shows the mark beside the name on one line.
- **Recent chats at the top of the home screen.** Right under the project, a task left paused comes first with **Pick up**, then the last three chats (this project's first), each one click away, with **All chats** for the rest; the suggestions for something new follow.
- **A hand-built full-stack app speaks one language.** The server sent `{ trips }` while the page expected a list, so the dashboard stayed blank and crashed on the first new trip; and sign-up did not sign the user in. The full-stack guide now sets one answer shape (`{ data }`, and `{ user }` for sign-in) and has sign-up sign the new user in.
- **A file written on one line is caught.** Code whose line breaks arrive as the two characters `\n` is refused with the reason, so the next try is right. A real task wrote its API client that way three times.
- **Calmer while it works.** Model switches read in words ("Switched model 2 times · now NVIDIA · nemotron-3-ultra") with a neutral icon. When a key runs out of today's requests, the note says what really happens: your other keys carry on, then the free trial, and the key comes back by itself when its limit resets (it used to say the task pauses). How a task is run (the method, the estimate, the references) is one quiet line, "Building · about 10 to 20 minutes", with the details inside. A long pasted brief is folded to its opening with **Show all**, and changed files read as their name, then their folder ("authController.ts  packlight/server/src/controllers").

## 0.6.6 — The Marketplace page, fixed

### Fixed

- **The pictures on the Marketplace page load again.** 0.6.5's page showed six broken images: they were loaded from a repository that is not public. They now come from the public one, [FreeAgentCoder-Codeloft](https://github.com/Prateek22672/FreeAgentCoder-Codeloft), and so do the page's links and the issue tracker.

### Changed

- **A new gallery for what 0.6.5 added.** Sign-in checked with a test account, the time estimate and the notification when a task needs your OK, the dev servers running now with Open and Stop, and the welcome screen for an empty folder, each shown in the real panel, with the FreeAgentCoder mark. The 28-second tour closes the gallery.

## 0.6.5 — Sign-in that works, servers you can see, and no stalling

### Added

- **Sign-in that works the first time.** A full-stack project now starts with sign-in already written and tested: sign-up, sign-in, sign-out, "who is signed in", pages only signed-in people see, passwords hashed, a secure session cookie and limits on repeated tries, with nothing extra to install. "Sign in with Google" is there too and turns on when you add a Google client ID. Before a task on an app with sign-in may finish, FreeAgentCoder signs up a test account and signs in through the app's own form in a hidden browser; if the page behind it breaks, the agent is sent back with the exact error. On a real finance tracker whose dashboard went blank after sign-in, which took seven turns and 4.8M tokens to fix by hand, this found `transactions.filter is not a function` in nine seconds. The report says plainly what is implemented, what is configured and what is verified ("Google sign-in: implemented, not configured yet").
- **See what is running, and stop it in one click.** A green "running" button at the top of the chat shows the dev servers on this computer with their address and project, each with **Open** and **Stop**, and the home screen lists them too. "What's running?" or "running ports" gets the list straight away, with no AI model.
- **Copy works like everywhere else.** Select anything in the panel (a reply, a step, the home screen, words in the message box) and press Ctrl+C or right-click Copy: it is copied. Before, the selection showed but nothing reached the clipboard. Ctrl+A in the empty message box selects the conversation. "Give this chat history into a .txt" saves all of it, every request, reply and step, as chat-history.txt in an instant (before, the agent wrote 61 lines of its own notes).
- **Told when it needs you, and how long it will take.** When VS Code is not the window in front, your system shows a notification when a task needs your OK (and VS Code offers **Allow** and **Deny** right there), and when a long task finishes, pauses or stops. While a task waits for you, the status bar says so. Each task starts with an estimate ("about 10 to 20 minutes"), from your own past tasks once there are a few; past it, the agent is told to finish what works and say what is left instead of trying again for another half hour. Turn the notifications off with `freeagentcoder.notifyWhenAway`.
- **MCP servers.** **FreeAgentCoder: Connect an MCP server** adds one of 14 checked servers: Playwright, Chrome DevTools, Context7 docs, Cloudflare docs, GitHub, Supabase, Vercel, Netlify, Firebase, Cloudflare, Sentry, Stripe, Linear and Notion. Ones that need an account open the browser to sign in once; a GitHub token goes to VS Code's secret storage, never into settings. A server starts only when a task uses it, and the agent sees one tool for all of them, so they cost nothing on other tasks. A project's own `.vscode/mcp.json` or `.mcp.json` is read too, and starts only after you allow it. **FreeAgentCoder: MCP servers** shows how each one is doing.
- **Skills.** Write how you want a kind of job done once, in a `SKILL.md` (the same files Claude Code reads) in the project's `.freeagentcoder/skills/` or `.claude/skills/`, or in your home folder. The agent sees one line per skill and reads a whole skill only when the task is that job.
- **Know-how for the platforms you ship to.** When a task uses GitHub, Vercel, Netlify, Cloudflare, Supabase, Firebase, Render, Railway, MongoDB Atlas, Google sign-in or Stripe, the agent gets that platform's login check, exact commands, where the settings go, and the mistake it is known for (an Express API on a static host, a single-page app with no rewrite, tables without row-level security).
- **Updates you will not miss.** When a newer version is out, a card at the top of the panel says so, with **Update** and **What's new**, until you update or dismiss it. After an update, a card says what is new in it for a week, or until you close it. Before, each was a notification in the corner that was gone in seconds.
- **A method for sign-in work.** "Add Google login" and apps with accounts get their own method: keep the sign-in a project has, list what it needs from outside first, build the whole flow, and test it signed in and signed out before calling it done.
- **A portfolio that is designed before the agent writes a line.** `create_project` with the portfolio starter writes a finished site: the nav with its phone menu, a hero with the name set to fit its column, selected work with crafted panels for each project, about, experience on a timeline and a contact sheet with a working form, all built from the design kit and checked in a browser at desktop and phone widths. It comes in the look of the direction chosen for the request (seven of them, from Editorial index to Acid console), and every word on it lives in `src/data/site.ts`, the one file the agent fills with the person's own details. Before, a test portfolio was hand-written from scratch: its menu sat open over the hero on phones, its social icons showed as SVG code, its project titles were cut off inside their cards and its main button became a dot.
- **A welcome screen made for you and your project.** It was the same six buttons for everyone, with "Run the website locally" and "Test my project" even in an empty folder. Now an empty folder offers what FreeAgentCoder does best (a designed portfolio, a full-stack app set up in one step, a landing page, a presentation, a page from a screenshot); a project gets what fits it (run it with no AI model, check it, fix it, explain it, and its own stack's next step); and once you have been using it, a task that paused comes first ("Pick up: …", which reopens that chat), what you do most moves up, and a request you make again and again is one click away. What it remembers stays on this computer.
- **"Open the link", "run it again", "stop the server on port 5173".** These now run on your machine with no AI model: opening a running app's preview (or starting it first), starting the dev server for "can you run again", "run it" or "restart the server", and freeing the ports you name. Before, "can you run again" and "open lick" went to a model and cost 150K tokens each.

### Fixed

- **Never every program at once.** To free a port and a database file its own server held, a task ran `taskkill /F /IM node.exe` five times, which stops every Node.js program on the computer: your other servers, editor tools and assistants. Such commands are now refused before you are even asked, with what to do instead. The agent could not stop its own servers because a "Continue" in a chat reopened from the welcome screen ran as a quick task without that tool; quick tasks have it now, and a reopened chat carries on at the level it was working at.
- **A sign-in route is not "missing".** Checking `/api/auth/login` with a plain page fetch (a GET) answered 404, and the agent took the route to be missing for most of a million tokens. The answer now says the route may only take POST, with the server's own words and the curl command to send instead.
- **A blank page is checked in the browser first.** Debugging "the screen is blank after logging in" now starts by opening the page signed in and reading the browser's error, before reading code.
- **"links?" answered at once.** A one-word question about the running app went to a model, and its answer was then sent back twice as "nothing was built yet". The address now comes straight back with no model, and an answer like that is not mistaken for unfinished work.
- **Every part of a request is kept.** "Why is the dashboard blank, and also give me admin credentials" lost its second half: the request reader dropped the credentials as unsafe. A test or admin account for your own app is part of the work now.
- **No saved sign-ins left in your project.** The agent's curl checks left cookies.txt files holding a live session token in the project, and the zip carried them. They are removed when the task ends, and zips leave them out.
- **The right database file.** A task queried `server/dev.db` with sqlite3, read "no such table: User" and rebuilt the database twice, because Prisma's `file:./dev.db` is relative to `prisma/schema.prisma`: the data was in `server/prisma/dev.db`. Such a query is now pointed at the file Prisma really uses.
- **"Stop the server on port 5173" finds it.** Vite listens on IPv6 only, which the port check did not look at, so a running server could look free and stay running.
- **Zips that open, without your secrets.** A project zip stored every file as "./client/…", which Windows shows as an empty archive ("there is no files inside the new2.zip?"), and it held the earlier zips and server/.env with the app's secrets. Now a zip opens to one folder named after the project, leaves out .env files, earlier .zip files and FreeAgentCoder's own folder (and says so), and "new2 zip" (the folder's own name) or a plain "make a zip" is done on your machine with no model.
- **A full-stack app gets the full-stack setup.** "Create the whole fullstack project" was not read as a new build, so the one-step setup was never offered and thirty files were written by hand. It is now, and a request that builds something and then runs it gets a build's budget instead of a run's, which had paused the build every 300K tokens, five times.
- **No app that cannot load.** A task that leaves an import of a file it never wrote (App.tsx importing a Settings page that did not exist, which opened on Vite's "Failed to resolve import" screen) is sent back to write it, and the agent hears about it right after the write.
- **Errors in plain words.** The full-stack setup's API client reads a plain-text answer as text, so a rate limit says "Too many tries. Wait a minute, then try again." instead of "Unexpected token 'T', "Too many r"... is not valid JSON", and sign-in limits are generous enough to test with.
- **Questions are answered, not run.** "Still how much time to complete the project and run it locally" started the dev server; a question now goes to the agent. Failed edits are told apart by their own message, not by a line of code they quote (eight different ones were taken for "the same error" and stopped the task).
- **One port, and the old server stopped first.** Every "run it" landed on a new port (5175, then 5176) while old dev servers kept 5173 and 5174, and the link offered was 5173, where another app answered. FreeAgentCoder now remembers the dev servers it starts, in every window and chat, and before a new one starts it stops its own earlier server on the port that one wants. A program it did not start is left running and named, and "stop the server on port 5173" frees the port when you say so. The link given is always the address the server printed.
- **"Run it" is no longer refused after a redesign.** Starts that worked were counted as failures once the agent stopped them to rebuild, so the next "run it" was refused ("started 4 times and has not worked") and the agent spent 154K tokens reading files instead. Only starts that never served count now.
- **No more stop at the first edits.** Writing five files of the new project without reading them was counted as "the same error 5 times", which ended a portfolio task after five steps with "an unexpected error". A mistake now counts once per step, the files `create_project` writes can be replaced straight away, and a refusal to change an unread file hands its content over so the next try works. A deliberate stop now says what it stopped for.
- **Run, done once and free.** Starting a dev server through Fyx ran twice (a completion check was taken for a new request), was charged an estimate of 82K tokens for steps that used no model, and pointed to "for example http://localhost:5173". It runs once now, costs nothing, and gives the real address.
- **Links in bold.** A reply's "**http://localhost:5173**" was opened as "localhost:5173**" (ERR_INVALID_URL); markdown and punctuation around an address are left out.
- **Hosting without guesswork.** The agent checks the host's login first and asks you to log in once when it is needed, instead of trying Vercel, Netlify, Surge and Cloudflare in turn. A made-up credential such as `--token=test` or `test@test.com` is refused.
- **Pages that look broken are caught.** The browser check now reports code printed as text (an icon kept as an SVG string) and text cut off at the top or bottom of a card, and the agent hears at once when it uses the design kit the wrong way: the plain-HTML kit's attributes in a React page, `data-lucide` icons with no lucide script, or the kit's own classes restyled.

- **Styles that silently did nothing.** In Tailwind CSS 4, CSS outside a layer beats every Tailwind class, and a test portfolio's stylesheet began with `* { margin: 0; padding: 0 }`: every `p-6`, `mb-16` and `px-3` did nothing, so the cards had no padding and the headings sat on the grid. Every build, type check and lint passed, and the agent spent over a million tokens blaming its button component. Now, when the agent writes a stylesheet in a Tailwind 4 project, it is told at once which rules outside a layer cancel the classes (a reset on `*`, or rules on `a`, `h1`, `button` and other elements), with the line and the fix. The browser check also measures the page: when most spacing classes come out as zero, the page is reported as broken and the agent goes back to fix it.
- **The right setup for "craete a portfolio".** A request typed with a typo ("craete", "biuld", "creat") was not read as a new build, so the one-step project setup was never offered: the agent ran `create-vite` by hand, added Tailwind by hand, and had no design kit. Typos are read now, and when the setup tool is on offer, a `create-vite`, `create-next-app` or `create-react-app` run by hand is refused with what to use instead.
- **A long chat no longer costs a fortune.** Every step of a task sends the conversation so far, and a nine-turn chat about one portfolio (a build, "continue", "css did not applied"…) sent all nine turns each time: 36K to 47K tokens a step, 5.9M tokens in all. Now, when a new turn starts, the turns before the last one fold into one short note: what was asked, which files were written, the commands that ran and how the last reply ended. A follow-up still has the turn it carries on in full. Replayed on that chat, the last turns start from 3K to 11K tokens instead of 17K to 39K.
- **No design for a phone parking app on a website.** A downloaded design is now matched by what it is about, not by its stack: "a portfolio website in react and tailwind with best ui" shared "react", "tailwind" and "ui" with a smart-parking mobile app and got its vehicle tiles and slot grids. Designs made for phone apps are no longer given to websites.
- **A connection that drops for a moment.** When three different providers cannot be reached one after another, the connection on this computer is down, not theirs. FreeAgentCoder now waits for it and starts again from the strongest model, instead of walking through all twelve models in seconds and building the site on the weakest free one.
- **Fewer wasted steps.** An install such as `npm install -D @tailwindcss/vite` was taken for a dev server (its name ends in "vite"), sent to the background and checked five times in a row; installs run in the foreground again, and checking a quiet background process now waits for its next output. Every failed build was called "the same error twice", because each starts with the same `> app@0.0.0 build` line; the error is now read from the compiler's own message (`error TS6133`), so only a real repeat triggers the "find the root cause" step.
- **Screenshots are looked at again.** A lesson learned from one correction ("never claim to view or interpret images; ask the user to describe them") stopped every later screenshot of a broken page being read. Lessons that would stop the agent doing its job are no longer learned from corrections, and one already stored is no longer applied (it stays in Settings → Memory to remove).
- **No more fix-loops on pages that already work.** The browser check could not see content that appears as you scroll: its hidden browser draws no frames, so the page's scroll observers never fired, a fade-in was read frozen at its start, and a closed phone menu counted as invisible text. A working portfolio was reported "71% of the page text stays invisible", and the agent spent fifteen steps and most of a 508K-token task fixing nothing. Now the check runs scroll observers on a timer, finishes fades before it measures, ignores closed menus and dialogs, and scrolls past `scroll-behavior: smooth` instantly.
- **No made-up facts on a real person's site.** A model told "real facts only" still wrote "TechCorp Solutions, 2022 — 2024", "StartupXYZ", "15+ client projects" and a city into the portfolio of someone who gave only their name, and another named the owner "Alex Chen, Senior Frontend Engineer" with jobs at Vercel, Stripe and Airbnb, "5k+ weekly downloads" and "$2M+ in monthly transactions". Now, after a portfolio, CV or personal site is built, FreeAgentCoder reads the whole site and sends the agent back once with the details that appear nowhere in what the user said or attached in the chat (year ranges and "since 2009", employers and schools, roles, stock names, counted claims, percentages and money, places, phone numbers in any grouping, including Indian mobiles such as +91 98200 12345, and emails). Each becomes a marked placeholder in the same place; every section, card and its design stays. A site built over several turns ("continue") is checked as a whole.

### Added

- **The design kit for plain HTML sites.** `create_project` kind `static` sets up `index.html`, `css/style.css` and the kit (`css/kit.css`, `js/kit.js`) in an instant, with nothing to install and no build: headlines that rise line by line, reveals, a staggered list, a marquee, count-ups, the site's nav with its full-screen phone menu, image frames that zoom in, a timeline, stacked sections, a sideways track and an enquiry form that checks itself, all switched on by attributes, all still visible if the script never runs. The agent writes only the page and its styles, instead of hundreds of lines of reveal, nav and menu scripts it then had to debug step after step. New websites start this way; React stays for sites with app state.

### Changed

- New projects start with a neutral accent instead of indigo, the colour of every generic AI site, until the design direction sets its own.

## 0.6.4 — Websites that look designed, and fast again when Gemini is busy

### Added

- **Websites designed from finished sites, not a template.** Every website now follows one complete design direction: exact fonts, palette, type sizes, layout, surfaces, texture, motion and what to avoid, distilled from real, finished sites. There are 13: Quiet luxury, Studio dark, Editorial light, Glass dark, Cinema, Warm catalogue, Bright and friendly, Monochrome app, and five made for portfolios (Acid console, Editorial index, Kinetic poster, Swiss split and Playable paper). The direction is chosen by who the site is for and how it should feel: an architect, a restaurant, a developer or "minimal" and "dark" each get the looks made for them, and two people who ask for "a portfolio" get different sites instead of the same navy page with an indigo button and a purple glow.
- **A design kit in every new React project.** New sites come with polished, tested pieces the agent composes instead of reinventing: headlines that rise line by line, scroll reveals, a marquee, pinned scroll scenes, sections that deal over one another, a sideways work track, photos that zoom and drift with the scroll (and crafted panels when there are no photos), the site's own navigation with a full-screen phone menu, a timeline, and an enquiry form that checks its fields and thanks the person. All dependency-free, typed, and switched off for people who ask for reduced motion.
- **Rules every site is held to.** No centred hero with a pill badge, no row of stat cards, no gradient text or icons in coloured circles, one idea per section taken from its content, and real facts only: a portfolio never gets made-up years, clients, numbers or testimonials (the 0.6.4 test portfolio had "3 years experience, 12 projects delivered"); with few facts it gets fewer, richer sections.

### Fixed

- **No more ten-minute "Thinking…".** Google's newest Gemini models (3.8 Flash and 3.7 Flash) are under heavy demand: they send nothing for one to three minutes, or answer "high demand". A task waited two minutes for each step, moved to another model, then went back to the busy one on the very next step, so a small website took ten minutes or more. Now a model that has not started answering within half a minute to a minute, while another can take over, is skipped, and a busy model is set aside for ten minutes (longer if it stays busy) for every key that uses it, and stays set aside after a restart of VS Code. Measured on a real key: the first step about a minute and a half, the next ones about three seconds, instead of four minutes each.
- **Clear notices.** A switch now says why, for example "47s with no reply: busy at the provider", instead of "network error".
- **Screenshots read even when Gemini 3.8 is busy.** The screenshot reader now falls back to Gemini 3.6 Flash on the same key.
- **The right design for a portfolio.** A portfolio was sometimes given a design made for another topic ("Premium commerce", or a luxury real estate design from the library). When no design fits by topic, the agent now picks one of its general styles, the one that matches a word of the request ("portfolio", "dashboard", "store").
- **The free trial skips busy models too.** When a model sends nothing in time or says it is overloaded, the free trial sets it aside for ten minutes for every user and runs the same keys on an older Gemini model, instead of waiting a minute on each key.
- **Complex work goes to NVIDIA and the free trial before a Cohere trial key.** The model order learned across all users could lift Cohere (a trial key of about 1,000 calls a month) to straight after Gemini, and it always pushed the free trial to the very end. So whenever Gemini was busy, every complex step went to Cohere, which on 20 October looped on an edit that changed nothing until the task stopped. A learned order now only moves up providers with a generous free allowance; Cohere, Mistral, the free trial and the free router keep their places, so the next in line after Gemini is NVIDIA (measured: first word in about a second).
- **An edit that changes nothing says what to do next.** The model is told the file already reads that way and to move on, instead of only "nothing would change", which a model answered with the same edit until the task was stopped.
- **No more "0 of 4 passed" for a finished page.** A plain HTML, CSS and JavaScript project has no build or tests, so the quality report now says so and shows the browser check it passed, instead of four "Skipped" checks.
- **The browser check stops crying wolf.** A marquee, a sideways track, a masked headline or an image frame clips on purpose, so it is no longer reported as cut-off content; clipping is reported only when it hides text someone should read.
- **A slow page is named as slow.** When a page has not finished loading after 40 seconds (usually a web font or CDN file that is slow or blocked), the check says that, instead of "the browser returned nothing".

### Also added

- **New projects set up in one step, and proven to build.** A new React app, full-stack app or Next.js site is now set up by FreeAgentCoder itself from a known-good starting point: the official scaffolder (so versions are current), then the same tested configuration every time (Tailwind CSS 4, React Router, an Express and MongoDB API wired to the client, one command to run both), checked with a real build before the model writes a line. Setting this up by hand took the model five to ten slow steps and was where builds broke most often. Tested against the real npm registry: React 39 s, full-stack 77 s, Next.js about 4 minutes, each one building. In a folder that already has your editor files or a README, those are kept.
- **Every page checked on a phone too.** The browser check now loads each page at a desktop window and at a phone's width (390 px) at the same time, and reports text that runs off the screen or spills over what is beside it (a name running into the card next to it), a main heading below the first screen, and a missing viewport tag. It also flags what a quality audit flags first: no page title, description or language, images without alt text, and buttons or links with no name a screen reader can read.
- **Running apps checked in the browser, not only fetched.** A React, Vite or Next.js app on a dev server is now loaded in the browser through a small local relay that adds the checks to its pages (its live reload passes through), so the agent sees the app's real errors and layout at both widths. Before, an app was only fetched as raw HTML, which never runs it.

- **Full-stack apps (MERN and others).** A request for a MERN, MEAN, PERN or full-stack app, or a React or Vue frontend with an Express or Node backend, now follows a full-stack guide: one project with client/ and server/, a root script that runs both, the client calling /api through the dev server's proxy (no CORS), a typed Express API with validation and one error handler, MongoDB from MONGODB_URI (or a built-in development database when you have none, so it runs with nothing to install), sign-in with hashed passwords and an httpOnly cookie, seed data, and a real check that the API and the database answer.
- **Stronger React and Next.js structure.** Pages with React Router, data hooks with loading, empty and error states, validated forms; Next.js with the App Router and Server Components; Vue, Svelte and Angular with their own conventions. Projects are created with commands that never stop to ask a question nobody can answer.

## 0.6.3 — Does the work, every time

### Fixed

- **No more "Done" with nothing built.** When Gemini sent a broken tool call (its "malformed function call"), the reply was taken as the answer, so a request like "create a portfolio website" could end with only a plan, or with nothing at all. Now that attempt is retried and then handed to the next model, a reply that only lays out a plan is sent back to start the work, and a task that should build something cannot finish until it has done something. If it truly could not, the end card says "Not finished: nothing was built" instead of "Done".
- **Tailwind CSS 4 set up right.** `npx tailwindcss init` only exists in Tailwind 3; it is now stopped before it runs, with the steps that work for Tailwind 4 and Vite, instead of minutes of retries.
- **Nothing invented about you.** A portfolio or profile uses only what you gave and what is in the project; anything missing becomes a marked placeholder, and the reply says which ones to fill.
- **Brand icons that exist.** GitHub, LinkedIn and X logos are drawn as small SVGs, since lucide-react no longer has them.
- **Stronger models for big tasks.** Complex work tries the free trial's models before a Cohere trial key.

### Added

- **Ask about FreeAgentCoder and your own setup.** Questions like "how many prompts do I have left?", "which key should I add next?", "why did you stop?" or "what is CROCS Security?" are now answered from your own live numbers (your keys and their limits, today's usage, warnings, key suggestions and recent problems, read on your computer) and the matching part of this guide, ending with exactly where to act in Settings. Before, they got a general answer.

### Changed

- **Mistral is marked Optional, not a free tier.** Its free plan works only after a phone check (until then a key gets 0 requests), allows about 1 request a second and may use your requests for training, so FreeAgentCoder no longer lists it among the free providers or suggests it. A Mistral key you already use keeps working. The free setup is Gemini, Groq, NVIDIA and OpenRouter.

## 0.6.2 — Reads every file

### Added

- **Presentations made by a real deck builder.** Decks are laid out from 16 tested layouts (cards, timeline, steps, big number, chart, gallery, quote and more), 8 themes and 85 built-in icons, then checked slide by slide and exported to PDF in the same step. Slips in the outline (a gallery written as a list, a timeline as "1956: text") are put right instead of refused, so the agent no longer falls back to writing a Python script.
- **Better-matched photos.** Pictures now come from Pexels, Pixabay and Unsplash first, searched through the FreeAgentCoder site so no photo key is needed (only the search words are sent), then from Wikimedia Commons and Openverse. Several pictures come in one step.
- **The version in Settings.** The Settings header shows the version you are running and when it was built.

### Improved

- **Understands what you mean.** A quick first look works out what you are asking for and what you expect to get (a deck, a document, a running app) before the agent starts. A request to make something is never answered with "done, the same way as last time": Fyx only learns real chores.
- **Nothing extra in your folder.** Only what you asked for goes where you asked: pictures are kept under `.freeagentcoder/images/` and report build scripts under `.freeagentcoder/scripts/`. A python-pptx script is refused unless you asked for a script.
- **Apps that really run.** SDKs FreeAgentCoder installed are used first, one server runs on one port, and the agent stops after three failed starts instead of looping. The link is given only once the app answers, with an **Open ↗** button beside it, and the preview appears by itself when a slow app (Flutter) is ready.
- **A task is never cut off halfway by the free trial's limit.** When the daily allowance runs out in the middle of a task, that task carries on until it is finished; the limit applies from the next task.
- **The free trial backs up your own keys.** With keys of your own, the trial now waits at the end of the line for everyone, so a task carries on when every one of your keys is out for the moment.
- **Done means done.** Checks count only if they ran after the last change, and a reply that claims success with nothing to show for it is sent back.
- **Fewer tokens for decks.** A deck task gets only the six tools it needs and fetches every picture in one call.
- **Word documents read completely.** Numbered lists keep their numbers (1., 2., a., iv.), links keep their address, pictures and charts are named with their description, and page headers, footers and comments are included.
- **PowerPoint charts and Excel formulas.** A chart's data comes through as a table, and a formula whose result was never saved (a workbook written by a script) shows the formula.
- **New formats.** OpenDocument (.odt, .ods, .odp from LibreOffice and Google Docs), EPUB books, ZIP archives (the file list plus the text of the files inside), e-mail (.eml, with its attachments listed), and the old Office formats read properly by their structure: .doc, .xls (with dates and formula results), .ppt slide by slide, and Outlook .msg.
- **The plan as a live workflow.** A task's plan shows as numbered steps joined by a line: finished steps turn green, the current one pulses, and Done lights up when every step is checked.
- **The file picker accepts everything the reader reads**, including code files, notebooks and e-mail; before, some could only be dragged in.

## 0.6.1 — Learns from everyone

### Added

- **CROCS Security by FreeAgentCoder.** Keys, tokens, passwords and private keys in files, command output and attachments are now masked before anything is sent to a model; the real values stay in your files, and an edit that would overwrite one is refused. A new **Learn more** popup (the 🛡 CROCS link under the chat, or **FreeAgentCoder: CROCS Security** in the Command Palette) explains in plain words what stays on your computer, what reaches the AI provider you chose, and your sharing choice, with the switch right there.
- **A welcome for this update, with a gift.** The first time you open 0.6.1 (or install it fresh), a short popup shows what is new and offers 300K bonus tokens, free, used automatically when your own keys or the day's free trial run out so a task can carry on. The bonus is a gift: it does not depend on what you choose about sharing.
- **Learning shared across users, if you choose.** A card on the welcome screen asks once. "OK, start using the agent" turns sharing on; "Close" leaves it off. When it is on, the general lessons from your corrections, errors that keep coming back, how each task ended, and Fyx chores you taught (as patterns, with names replaced) are sent. Your code, files and prompts never are. Names, paths and secrets are stripped on your computer first, and "See exactly what is sent" shows the queue. Change it any time in Settings → Learning.
- **Lessons from other users.** Rules learned from other users' corrections, reviewed before they ship, come back in the daily download. Up to three that fit your request and project are added to it, so a mistake fixed once is avoided everywhere.
- **Models ranked by real results.** Once there are enough finished tasks, providers that succeed most often for each kind of task are tried first. The free router and the trial still come last.
- **Shared Fyx chores.** Chores other users taught Fyx (zipping a folder, starting a dev server) run for you with no AI model. Running a command still asks your permission.
- **Thumbs up or down after a task**, with a reason for a thumbs down, so we see what goes wrong across every task.

### Improved

- **Knows how good projects in 11 domains are built.** Landing pages, dashboards, online stores, portfolios, blogs and docs, sign-up and login, chat and real-time apps, mobile apps (Expo), browser games, machine-learning apps, and booking systems: each new build starts from how strong open-source projects in that domain structure their routes, data, APIs and screens, and from the details that separate a professional result from a beginner one. Eight built-in design systems (dark product, clean light, warm editorial, bold portfolio, friendly consumer, data-dense dashboard, premium commerce, native mobile) mean even an offline install designs with a point of view.
- **Talks like a teammate.** Replies are warm and natural and match how you write (relaxed if you are, formal if you are, your language if it is not English), say sorry when something went wrong and what was done about it, and never pad. Error messages got the same treatment.
- **A little glow when you send.** A ring of colour sweeps once around the chat box from the send button and fades, so every prompt feels received. With reduced motion turned on in your system, it is a short fade instead.
- **Decks, documents and PDFs that look finished.** A new check opens every .pptx, .docx and .pdf the agent makes and reports what a reader would notice: empty "Click to add" placeholders, pictures or text running off a slide, text too long for its box or too small to read, near-empty or crowded slides, blank paragraphs used as spacing, leftover placeholder text and blank pages. The agent fixes each one and checks again. Slides are designed from a real palette and grid with a headline that makes the point, and Word documents get proper headings, spacing and page numbers.
- **Real photos in documents.** The agent finds freely licensed photos on Wikimedia Commons and Openverse, puts them in your deck or page, and lists their credits. When none fits, it leaves a clearly labelled frame saying what image belongs there and tells you which slides need one.
- **Catches pages that look empty.** The page check now scrolls through a page like a visitor and reports text that never becomes visible (usually a scroll animation that never runs), so the agent fixes it before calling the page done.
- **Tells you how long is left.** On a long task, a friendly line under the status says what is happening and roughly how much longer it will take, from the plan's progress so far.
- **Every new site or app is designed, not plain.** Anything new with a screen, even a small one, now starts from one of the design references in the library: the closest by topic, otherwise one for the same platform (web or mobile), varied so sites do not all look alike. Before, small builds and requests that matched no reference got none and came out as a bare page.
- **Simple questions and small talk cost far less.** "hi", "thanks" or "." now takes about 250 tokens instead of 2,200, and a general question usually well under 1,000 instead of 7,000+: they get a short friendly answer from a tiny prompt with only the last couple of exchanges, not the coding agent's whole setup. "Explain my project" starts with an overview of the project, so it answers in one or two steps.
- **Tools that fit the task.** Explaining code uses only reading tools; a new build does not search the project first. Tool descriptions are shorter, which saves tokens on every step.
- **Cleaner answers from some models.** Citation marks like 【3†source】 become plain file:line references.

## 0.6.0 — Knows more, wastes less

### Added

- **A reference library.** Complex tasks now start from how strong solutions of that kind are built: blueprints (an ASP.NET Core CRM with central audit and per-user data, role-based backends) and design references (the visual systems of real sites). The library is kept on our site, grows from the admin page, and is downloaded once a day; matching happens on your computer, so nothing about your request is sent.
- **Current library documentation.** A new library_docs tool looks up up-to-date documentation and examples for any library (from Context7), sending only the library name and the topic. The agent checks an API before guessing, and when a library rejects a call.
- **A code map for existing projects.** The first step of a complex task lists the files the rest of the project uses most, with their main definitions, so the agent opens the right files first instead of exploring.
- **Settings → Learning** replaces Memory. It shows what FreeAgentCoder has learned from your tasks (lessons from your corrections and chores Fyx now does itself), how much it saved, and your corrections week by week, so you can see whether each task goes better than the last. Forget anything with one click.
- **Edits by line number.** The agent can now replace lines 40-55 instead of retyping the old text exactly, which removes most "old_string was not found" retries. Numbers are only trusted while they still point where they did.
- **NVIDIA as a free provider.** A free key from build.nvidia.com adds Nemotron 3 Ultra (with Nemotron 3 Super and GLM 5.3 behind it) for complex tasks, right after Gemini, and Nemotron 3 Super and 3.5 Lightning for quick ones. Keys starting nvapi- are recognised when pasted.
- **Building from a requirements document.** Attach a spec (PDF, Word) and FreeAgentCoder works like an engineer delivering against it: a REQUIREMENTS.md checklist before any code, the stack the document names, shared security and validation built first, demo logins per role, every acceptance step checked with real commands, and an EXPLAIN.md mapping each requirement to the code.
- **Proven structures for common projects.** For ASP.NET Core business apps and role-based backends, the task now starts from how strong solutions are put together (central audit logging, one row-level access filter, validation on client and server). A .NET playbook checks the SDK and requires dotnet build to pass.
- **Documents and presentations.** Requests for slides, PDFs and reports now follow a proven recipe: one build script, correct colours for python-pptx and matplotlib, paths that work from any folder, a PDF without LibreOffice, and a check of every slide.

### Improved

- **Every Gemini model on your key is used before work moves elsewhere.** Google's free limits are per model, so when Gemini 3.8 Flash is busy or out of quota, Gemini 3.7, 3.6, 3.5 and 2.5 Flash carry on on the same key. Groq has a second model too. Gemini's token use now shows in Usage (it was missing, which made it look unused).
- **A repeated error gets fixed at its cause.** When the same error comes back (even with other steps in between), the next steps go to the strongest model you have, with an instruction to find the root cause and fix every place it comes from, instead of patching one line at a time. If it still comes back five times, the task stops instead of burning tokens.
- **Stronger models first on big tasks.** OpenRouter's free router, which hands each request to whichever free model is idle, is now the last resort for every task, after Groq and Cohere.
- **Fewer pauses.** A task that is still changing files or running commands successfully carries on past the token limit, up to twice it, instead of stopping halfway. Tasks that are only going round in circles still pause.
- **No more stalls over optional tools.** A Python project no longer stops to ask about uv or poetry: it uses them if installed and python -m venv otherwise.
- **Python on Windows prints any character.** Scripts that print arrows or emoji no longer crash with UnicodeEncodeError.
- **New projects start clean.** A request to make something new no longer attaches unrelated files from the folder that happen to share its words.

## 0.5.1 — Always where you left it

### Added

- **FreeAgentCoder on the left activity bar.** Its icon is always there, so the chat is one click away even when the right sidebar is closed.
- **Open in a tab.** The FreeAgentCoder button at the top right of every editor opens the chat as an editor tab beside your code. Drag it wherever you like; **VS Code reopens it after a restart**, exactly where it was.
- The left view, the right sidebar and the tab all show the same live chat, so you can switch between them mid-task.
- **FreeAgentCoder in the status bar**, bottom right: one click opens the chat.
- **No doubt that it installed.** A new install opens the chat on the left and says where FreeAgentCoder lives from now on; the Get Started guide shows all three places instead of the Command Palette.

## 0.5.0 — It sees what your editor sees

### Added

- **Edits come back with the editor's errors.** After each change, the agent is told the type, lint and syntax errors your editor now finds in that file — only the ones the change introduced — so it fixes them at once instead of finding out at the end, or never. An edited file is shown in a preview tab without taking your focus, since language servers only check open files. It costs nothing when there are no errors. `freeagentcoder.editorErrorsAfterEdit` turns it off.
- **A `get_problems` tool.** The agent can ask for the editor's errors in one file or across the project, which is much faster than running a full type check or build.
- **Fix with FreeAgentCoder.** Every error in the editor has a **Fix with FreeAgentCoder** quick fix (the light bulb, or Ctrl+.). It sends the error, with its file and line, as a task. If a task is already running, the request waits in the chat input instead.
- **Ask FreeAgentCoder About This.** Right-click a selection to put a reference to those lines (`src/app.ts:12-20`) in the chat input, ready for your question.
- **@-mention files.** Type `@` in the chat to pick a project file. Mentioned files go with your request already read, so the agent starts on them without spending a step (and a resend of the whole conversation) reading them first.

### Changed

- **Long files are read with a map.** A long file is read 500 lines at a time, and the first page starts with an outline of the whole file (its functions, classes and types, with line numbers), so the agent reads the part it needs next instead of paging through.
- Command output sent to the model is capped at 8,000 characters, keeping the start and the end, where the errors usually are.

## 0.4.2 — Small builds stay small

### Fixed

- **A small build no longer turns into a big one.** Asked for something like a browser game, the agent used to set up Vite, React, Tailwind and a test runner first, one small step at a time, and could use hundreds of thousands of tokens before writing any of the game. It now picks the simplest stack that does the job well: something that runs in a browser with no backend is plain HTML, CSS and JavaScript, written in a few steps, in its own folder (`index.html`, `css/`, `js/`). A framework is used when you name one or the app needs one.
- **The agent is no longer sent back to pass a check that cannot exist.** A task could be refused its finish until a "build or tests" check passed, even for a project with nothing to build, which sent the agent off to add a build system. A check is now required only when the project has the build or test it names.
- **Continue keeps the task's method and checks.** The Continue button used to restart the work as a quick task on the fast models.
- Token counts are right on OpenAI keys, which reported none before.

### Added

- **Web pages are run before they are called done.** A page can read well and still crash on its first line, and a model cannot tell without running it. When a task writes or changes a plain web page, FreeAgentCoder now loads it in a hidden browser (Chrome, Edge, Brave or Chromium already on your computer), and any error — with its file and line — goes back to the agent to fix before it may finish. A page that loads cleanly costs no extra tokens. The agent can also run the same check itself, mid-task. `freeagentcoder.checkPages` turns it off; with no such browser installed it is skipped.
- **A preview when the task ends.** A web page the agent made, or a dev server it left running, opens beside your code, and every finished task that made one has an **Open preview** button. A plain page is served from your own computer only (127.0.0.1), so its scripts load as they would on a real site; nothing leaves your machine. `freeagentcoder.openPreview` turns the automatic opening off.
- **A token limit per task.** A task pauses after 500,000 tokens and asks before going on, so one runaway task cannot use up a day's free allowance or a paid key. Nothing is lost: press **Continue**. `freeagentcoder.taskTokenLimit` changes the limit; `0` turns it off.

### Changed

- **Small tasks use far fewer tokens.** Measured on a typical small fix, the same steps now cost about 65% less:
  - Each request carries a lighter copy of the conversation: long tool output is cut to what is worth reading (keeping the start and the end), and a file read is dropped once the file has been read again or changed.
  - A quick task is offered only the tools it needs and asks the model to think less, so the fixed cost of every request fell from about 4,100 to 2,700 tokens. The instructions were rewritten to say the same in fewer words, and the Python section is sent only for Python projects.
  - A new request unrelated to the previous one no longer resends that task's output.
  - Quick tasks are handed the likely relevant files up front, so they spend fewer steps looking.
  - Old output is trimmed in batches rather than on every step, so the providers' prompt caches keep working.
- **A stuck model is stopped instead of burning tokens.** Five identical calls in a row, or six steps in a row where everything failed, end the task with an explanation (after advice to change approach at the third). A cut-off reply is told to be concise rather than to continue, and nudges reset whenever the agent makes progress.
- **Edits that are nearly right are applied.** When an edit differs from the file only by trailing spaces, curly quotes or dashes, or the same indentation on every line, and exactly one place fits, it is applied and the reply says so, instead of costing a retry.
- **The plan is finished.** A task that stops with open items in its plan is sent back once to finish them or say why not, and every few steps the agent is reminded where it is.
- Token estimates learn from what each provider reports, so compaction starts at the right time.
- **Settings are easier to move around.** A clear **Back** and **Done** at the top (Esc works too), the sections as a rail of icons down the left instead of a strip that scrolled sideways, and on the API Keys page your own keys come first, with the explanations after them.
- **Installing opens FreeAgentCoder.** After an install or a reinstall the panel and the Get started guide open on their own, instead of nothing appearing until you found the side bar.
- **Long tasks cost less.** Old command output and file contents the agent no longer needs are dropped from the conversation much earlier, so each step of a long task resends less. The most recent work is always kept in full.

## 0.4.1 — Test lab

- **FreeAgentCoder: Run a Test Task**, for the project's own testing. With a lab token from the admin page, it runs a fixed test task in the open folder and sends its numbers and conversation to the Test lab. Hidden unless `freeagentcoder.labToken` is set.

## 0.4.0 — Specialists, and a Plans page

### Added

- **Specialists.** Before a task starts, FreeAgentCoder works out what kind of work it is and follows the method that suits it. **Debugging** reproduces the problem before fixing it and proves the fix with a test. **Refactoring** runs the tests before and after and changes no behaviour. **Interface design** matches the project's existing components and checks phone width. **Data and ML** fixes seeds, holds data out and reports a baseline. **Building** works end to end with nothing faked. **Explaining** answers from the code and changes nothing. Each has a finish line the agent must meet before reporting done, and a short request that is really one of these is given the time it needs. You'll see the method named at the top of the task.
- Specialists can be improved without a new release: once a day the extension checks the project's site for updated instructions. It is a plain request that sends nothing about you or your project, and **freeagentcoder.specialistUpdates** turns it off.
- **Plans**, in Settings and as **FreeAgentCoder: Plans**. It shows the free tier you are on — your own keys, and the providers that give one away with no card — and, only if one has been switched on, a paid tier for when your free limits run out, with its price, its weekly quota and a button to get a licence. The page asks the project's site for this only when you open it; the free tier still makes no calls of its own. Where paid requests would go is said plainly: through FreeAgentCoder's server, unlike the free tier.

- **Fyx: everyday tasks in seconds, with no tokens.** Zipping or unzipping a folder, git (status, pull, push, commit with your message, branches, clone, fork), installing or adding packages, running your project's dev server, build or tests (including a project one folder down), creating, moving and copying files, and counting lines or sizes are now done on your machine without an AI model. Zipping a project folder used to take minutes and thousands of tokens; Fyx does it in under a second, and leaves out node_modules and .git unless you ask. Every command still asks the usual permission. Fyx learns as you go: a short request the AI agent finished with a single command is done by Fyx the next time. Anything else goes to the agent as before. `freeagentcoder.fyx` turns it off.
- **A short note after each update** says what is new, and a small note says when a newer version is out, with a button to update.
- **Keys are checked with a real request when you add them.** A key whose account needs billing or an active plan is refused with the reason, instead of failing in the middle of a task.
- **A free trial, so the first task works with no key.** Until you add a key of your own, tasks run on a daily allowance on the project's keys: about two or three real tasks a day. Those requests go through FreeAgentCoder's server, and the panel says so when they do. Add your own free key and the trial steps aside; `freeagentcoder.freeTrial` turns it off.

### Changed

- **Cohere is a new free provider.** Its trial key needs no card and allows 1,000 calls a month at 20 a minute, on Command A+. Cohere does not allow trial keys for production or commercial work, and the extension says so where you add one. It is the last free provider tried, because the monthly allowance runs out quickly.
- **Simpler key setup: Gemini, Groq and OpenRouter.** These three give free keys that work straight away. Mistral and Cohere stay as optional extras, and Mistral's free plan is explained (it must be chosen, with a verified phone number). **Cerebras is removed**: its free keys stopped working.
- **Cerebras is no longer offered as a free provider anywhere.** Some places still described it as free after 0.3.1. It is now listed with the paid providers, is never tried in the free rotation, and keys you already saved keep working.

## 0.3.1 — Honest about Cerebras

### Fixed

- **Cerebras is no longer described as a free tier**, because it is not one any more. Their documentation now says there is no permanently free tier: it is $5 of credits that need a card and expire after 30 days. The extension said otherwise in several places, which meant following its advice led to a payment wall. The providers that still need no card are Gemini, Groq, Mistral and OpenRouter.

### Changed

- The one-time question about sending anonymous counts now comes after your **first** task rather than the third. Someone who tries it once and moves on is exactly who it is worth hearing from.
- **"Get a free key" buttons** now pass through a redirect on the project's site, which counts only the provider and the day, so it is possible to tell how many people reach the point of getting a key. The provider's own address is still shown beside the button as a direct link, and the redirect never blocks the way through.

## 0.3.0 — Work on tasks from Project Brain

### Added

- **Anonymous counts, if you say yes.** Asked once, after a few tasks, and off until then: how many keys you have and which providers, how many tasks ran and how they ended, and short causes such as `gemini:daily-limit`. Never code, prompts, file names or keys. The question is skipped entirely when VS Code's own telemetry is off, and **FreeAgentCoder: Anonymous Usage Data** shows exactly what would be sent, and turns it off again.
- **Screenshots are read on your computer.** A text reader runs locally and pulls the text out of a screenshot — an error, a stack trace, a terminal, a block of code — with no API request at all, so your free limits go to the coding instead. It downloads about 6 MB the first time and works offline after that. A vision model is asked only when an image holds little readable text, or when what matters is the layout rather than the words. Turn it off in **Settings → Overview**.
- Anything read locally is marked as such in the prompt, with a warning that a reader gets capitals, quotes and spacing wrong, so the agent looks names up in your project instead of trusting the spelling.
- **Project Brain handoff.** Plan a change on the Project Brain website, click **Work on this in VS Code**, and FreeAgentCoder opens with the plan written into the chat: the goal, the files involved, and the steps in order. Nothing runs until you read it and press Send, and every edit still follows your permission mode.
- The handoff checks the open folder: if it is not the repository the task was planned for, FreeAgentCoder says so before you send.
- Task links are validated before anything is shown: malformed links, unknown versions, oversized content and file paths outside the project are refused.

## 0.2.0 — Checked work, clear limits, easy to find

### Added

- **Right side bar.** FreeAgentCoder now opens in the right side bar, next to your code.
- **Get started guide.** Opens right after install and shows where FreeAgentCoder is, how to add keys and how to ask for a first task. Reopen it with **FreeAgentCoder: Get Started**.
- **Test my project.** Runs the project's own type check, lint, tests and build, and explains every failure in plain words with a fix. Also available as **FreeAgentCoder: Test My Project**.
- **Checked before done.** Complex tasks that change code must pass one of the project's own checks after their last edit before they can finish. Checks are detected for Node.js, Python, Flutter/Dart, Rust, Go, .NET and Java.
- **Project layout map** given to complex tasks at the start of a chat.
- **Health** in Settings: every job FreeAgentCoder routes to its own models, and each key and model's status, requests, failures, response time and last error.
- **Limit warnings before a task starts** when today's remaining limits look too small, with an Add a key button.
- **Savings** in Overview: what your free-key usage would have cost on a paid model.
- **Recommended key setup** with a direct, underlined link for each free provider, and a clear note to get one key per account.

### Changed

- Daily limits are recognized: the key is set aside until it resets, the next key takes over, and the task no longer waits pointlessly for a limit that resets hours later.
- A conversation too large for every model is summarized and the task continues.
- Errors show a plain-language title and next step, with technical details folded away. Key and limit problems appear as warnings, not failures.
- The chat panel opens faster: pdf.js is loaded only when a PDF is attached.
- New orange brand color throughout the chat panel, buttons, switches and icon.
- Adding a key: "Get a free Gemini key" (named for the selected provider) is a clear full-width button, a pasted key selects its provider automatically, and a Paste button reads the clipboard in one click.
- Marketplace description and keywords use the terms people search for, plus screenshots and a support link.

### Fixed

- The "Get a free key" and "Save key" buttons showed overlapping, cut-off text: updating a button's label replaced its icon instead.

## 0.1.1 — Easier to find

### Changed

- The Marketplace name is now "Free Agent Coder — Free AI Coding Agent", with a clearer description and keywords, so the extension turns up for searches like "free ai agent", "coding agent" or "free agent coder". The extension id and all commands are unchanged.

## 0.1.0 — First public release

### Added

- Chat panel with formatted Markdown replies, a live plan, grouped file exploration, inline diffs, live command output, approval cards and one-click undo.
- API key manager: named keys per provider, verified before saving and encrypted in VS Code Secret Storage, with test, rename, disable and remove.
- Automatic failover across keys and providers, with cooldowns for models that keep failing.
- Auto routing: fast models for quick tasks, the strongest models for complex work, or pin any model.
- Usage for each key (today, this window, last 30 days) and provider-reported quota with low-quota warnings.
- Project stack detection, Python and ML guidance, and Jupyter notebooks read as clean cells.
- Manual, Auto-edit and Auto permission modes.
- Senior mode for complex builds: an environment check, stack playbooks (Flutter, web, Node.js API, Python backend, machine learning), required quality checks and a quality report.
- Always asks before system-wide installs, global packages, or changes to shell profiles and PATH.
- A warning when a complex task falls back to a weak model, and each key's last error in Settings.
- Chat history, saved on your computer only after you say yes. Reopen, search and delete past chats from the new History button.
- Automatic recovery: when every model is rate-limited or the connection drops, the task waits and resumes by itself instead of stopping.
- Instant local code search: a `search_code` tool, plus the most relevant files attached to complex tasks. No API calls, no quota used.
- "Limits across your keys": provider-reported limits added up across all your keys, with suggestions on when and which keys to add.
- A local error log in Settings → Logs, with what was fixed automatically, and Copy diagnostics with keys and personal paths removed.
- Redesigned Settings with tabs and a clearer settings icon.
- Attachments: paste, drop or attach screenshots, PDFs (including scanned), Word, PowerPoint, Excel and long text. A vision model reads images and scanned pages first; very long documents are summarized and saved for the agent to read.
- Correction mode: "Point out a fix" under each reply, or describe what's wrong. Each point is fixed with the smallest change and verified separately.
- Memory: lessons learned from your corrections (or "remember that …") are followed in future tasks, and can be reviewed, added or deleted in Settings → Memory.
- Overview: prompts left today from provider-reported limits, project status, 7-day efficiency and on/off switches for every feature.
- Clearer notices that API keys stay on your device, encrypted in VS Code Secret Storage.
