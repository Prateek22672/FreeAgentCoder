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

- **The orb:** the mark at the top wakes when Fyx is called, its aura moves with your voice while it listens, turns while it thinks, and pulses with its own voice while it speaks; the card's edge glows the same way. Tap it to talk, or to stop it talking.
- **Talk to me:** Settings → Talk to me → Get the voice. Kokoro (open weights, Apache-2.0) runs on this computer: natural, no key, nothing leaves the laptop. About 330 MB, once, into `~/.freeagentcoder/voices`. Fyx greets you when the laptop opens ("Hey Prateek, how was your day? …") and answers out loud, sentence by sentence (the first words in about two seconds on an i5 laptop). Four voices: Heart, Bella, Emma, Michael.
- **Desktop widget:** Settings → Desktop widget. The time, today's progress, the Now card with its focus timer, what's next, Show it, and a line to ask. Small, Medium or Large, or drag its corner; always on top if you like. Tray → Desktop widget turns it on or off.
- **Liquid glass:** Settings → Look. Your real wallpaper, blurred behind clear, bright surfaces; text turns dark on a light wallpaper.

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
