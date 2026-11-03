# Fyx on the desktop (experiment)

A small glass card at the top right when you open the laptop: what you finished since yesterday, a task left paused, projects with uncommitted work, and your to-dos, with **Anything to add?** to type or speak into. **Ctrl+Alt+Space** opens it as a bar from anywhere: "run packlight", "add a to-do: call the client", "search express cors", "open packlight", or any task for FreeAgentCoder.

## Run it

```
cd desktop/fyx
npm install        # once
npm start          # the real app, with your data
npm run demo       # the same card with sample data
npm test           # the card's logic
```

A Fyx mark appears in the system tray (by the clock; it may be under the ^ arrow). Click it for the card; right-click for the menu (Quit is there).

## What it understands

With a free Groq key (gear → Settings), what you type or say is read by an open model (gpt-oss on Groq's free tier) and turned into at most three of these, checked before anything runs: open an app (any app in your Start menu), open a folder or website, search the web, add a to-do, set a reminder at a time, tick off a to-do you say you finished, run or open a project, or send coding work to FreeAgentCoder. A greeting or a question gets an answer and nothing else. It never runs a command it made up. Without a key, plain rules do the clear cases.

Try: "open file explorer", "open my downloads and spotify", "remind me at 5 to call the client", "I have to study unit 3 tomorrow", "I finished the unit 3 study", "run packlight", "what time is it".

## Alive

- **The sphere:** Fyx itself in the widget and the bar, a glass sphere with light turning inside. It wakes when called, swells with your voice while it listens, turns fast while it thinks, and pulses with its own voice while it speaks. Tap it to talk, or to stop it talking.
- **Talk to me:** Settings → Talk to me. Three voices to choose from:
  - **This laptop** (default): Kokoro (open weights, Apache-2.0) runs on this computer: natural, no key, nothing leaves the laptop. About 330 MB, once, into `~/.freeagentcoder/voices`. Heart, Bella, Emma, Michael.
  - **Groq** (online): Orpheus on Groq with your Groq key, about 100 lines a day free. Groq asks the account's owner to accept the voice's terms once; Settings shows the link when it does.
  - **Gemini** (online): Gemini 3.8 Flash-Lite TTS with a Gemini key shared from FreeAgentCoder; the best with names and accents.
  An online voice hears what Fyx says, your to-dos too. When it can't speak (no key, out of free lines, terms not accepted), the laptop voice speaks instead, and an answer never changes voice halfway.
- **Your name, said right:** Kokoro's reader (eSpeak) can get a name wrong ("Joaquin"). Fyx asks the model once how your first name sounds ("wah-KEEN") and the laptop voice says it that way. Settings → Talk to me shows it: change it (syllables with hyphens, the loud one in capitals) or press Guess.
- **Desktop widget:** Settings → Desktop widget, or tray → Desktop widget. It sits in the top-right or bottom-right corner, above other windows: your greeting, the sphere, the Now tile with its focus timer, today's progress, Show it, and a line to ask (Large adds what's next). Its own buttons: settings, minimise (a small pill), and ⋯ for Small/Medium/Large, top or bottom, above other windows or not, hide for 1 hour, and close. When the card opens in the same corner, the widget steps aside until it closes.
- **The bar (Ctrl+Alt+Space):** one line to ask or tell, Desktop or VS Code, and **Today** to open the day's list right there.
- **Looks:** Settings → Look. Standard, Mono, Sunset, Liquid glass (your real wallpaper, blurred) and Glow (black with a violet beam, the widget's own look; the widget can follow the card's look instead).

## How it fits together

- **What it shows** comes from `~/.freeagentcoder/today.json`, written by the FreeAgentCoder extension (0.6.8-fyx build) after every task, and only once this app has made `~/.freeagentcoder/link.key`. Your to-dos are in `todos.json` beside it. Nothing leaves your computer except voice, which goes to Groq with your own key.
- **Work goes to VS Code** through `vscode://PrateekKoratala.freeagentcoder/ask?q=…`. A link carrying the secret in `link.key` is sent like a typed request; any other link (a web page could make one) only fills the chat box. A request for a project opens that project's window first.
- **When it appears by itself:** at sign-in, when the laptop wakes from sleep, and when you unlock after 15 minutes or more away; at most once every 30 minutes. Shown by itself, it leaves after a minute unless you reach for it.
- **Voice:** gear → paste a free Groq key (console.groq.com/keys) → Save, then the microphone button. It says when it is listening (with the sound it hears and a clock), stops by itself when you pause (it measures the room's noise first), and says when it stopped. The key is kept encrypted with Windows' own protection. Without a key, Win+H dictates into the box.
- **"Hey Fyx":** Settings → Listen for "Hey Fyx" (off by default). Windows' own offline recognizer listens for that phrase only; switching it on starts a check where you say it three times, which shows whether your microphone is heard and sets how sure it must be to your voice. Ordinary talk such as "hey, fix it" is told apart.

## Turn things off

Tray menu: **Show when I open the laptop**, **Start with my computer**, **Quit Fyx**. The same switches are under the gear.

## Not yet

An installer and signing, and macOS testing. The voice and its model make the experiment large on disk (Electron plus the model); a Tauri build would be small.

## Publishing a version

`npm run dist`, then `node scripts/publish-update.js --built out --notes "What changed"`. That puts the installer and the small update on the public repository's releases, signed with the key in `~/.freeagentcoder-release` (keep a copy of it: without it installed copies accept no new update). Testers see it on /testers, marked Latest, and installed copies update themselves. `--dry <folder>` only writes the files.

## How it is built

`ui/os.js` and `ui/stack.js` are FyxOS, what every screen and widget runs on: drawing only what changed, the springs, the stack. `lib/update.js` is the updater. `lib/mailSense.js` sorts mail by rules on this computer, and `test/inbox.test.js` is a whole inbox it must get right: a new rule only stays if that still passes.
