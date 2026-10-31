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

## How it fits together

- **What it shows** comes from `~/.freeagentcoder/today.json`, written by the FreeAgentCoder extension (0.6.8-fyx build) after every task, and only once this app has made `~/.freeagentcoder/link.key`. Your to-dos are in `todos.json` beside it. Nothing leaves your computer except voice, which goes to Groq with your own key.
- **Work goes to VS Code** through `vscode://PrateekKoratala.freeagentcoder/ask?q=…`. A link carrying the secret in `link.key` is sent like a typed request; any other link (a web page could make one) only fills the chat box. A request for a project opens that project's window first.
- **When it appears by itself:** at sign-in, when the laptop wakes from sleep, and when you unlock after 15 minutes or more away; at most once every 30 minutes. Shown by itself, it leaves after a minute unless you reach for it.
- **Voice:** gear → paste a free Groq key (console.groq.com/keys) → Save, then the microphone button. It is kept encrypted with Windows' own protection. Without a key, Win+H dictates into the box.

## Turn things off

Tray menu: **Show when I open the laptop**, **Start with my computer**, **Quit Fyx**. The same switches are under the gear.

## Not yet

"Hey Fyx" (a wake word, off by default, heard on this computer only), an installer and signing, reading answers aloud, and macOS testing.
