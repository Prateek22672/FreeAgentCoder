# Privacy and security

**CROCS Security by FreeAgentCoder** is how we build it: keep your data on your computer, send a model only what a task needs, and make any sharing your choice. Open it any time from the 🛡 **CROCS** link at the bottom of the chat, or **FreeAgentCoder: CROCS Security** in the Command Palette.

- **Local-first.** Chats (if you choose to save them), settings, lessons and the error log are stored by VS Code on your computer. No account, and no FreeAgentCoder server keeps your work.
- **Keys in your keychain.** API keys live in VS Code Secret Storage (Windows Credential Manager, macOS Keychain or Linux Secret Service), never in files or logs.
- **Only what the task needs.** A model sees your request and the files the agent opens for it, not your whole workspace.
- **Secrets hidden from the model.** API keys, tokens, passwords, connection-string passwords and private keys found in files, command output and attachments are replaced with `[secret hidden by CROCS]` before they are sent. Your files keep the real values, and an edit that would overwrite one is refused.
- **Encrypted connections.** With your own keys, requests go over HTTPS straight from VS Code to the provider of the key in use. On the free trial they pass through FreeAgentCoder’s server on the way, which counts them and keeps nothing they say.
- **Sharing is optional.** Help make it smarter for everyone by sharing what it learns (general lessons, how tasks went and, if you say yes to it, a short title of each; never chats, code, files or keys), or don't: everything works the same. Change it any time in Settings → Learning.

CROCS Security is our own approach, not an external certification. Secret masking catches common formats and can miss unusual ones, and providers process what they receive under their own terms (some free tiers may use requests to improve their models).

## The detail

- **Secrets are masked before they leave.** API keys (Google, OpenAI, Anthropic, Groq, NVIDIA, OpenRouter, GitHub, GitLab, Slack, Stripe, Hugging Face, AWS access key ids), JWTs, private key blocks, passwords inside connection strings, and literal values of settings named like `PASSWORD`, `SECRET`, `TOKEN` or `API_KEY` are replaced with `[secret hidden by CROCS]` in file contents, command output, mentioned files and attachments before they are sent to any model. The files themselves are not changed, and an edit that would write the placeholder over a real secret is refused. This catches common formats, not every possible one.
- **Your API keys stay on your device.** They're stored encrypted in VS Code's Secret Storage (your operating system's keychain: Windows Credential Manager, macOS Keychain or Linux Secret Service), are never uploaded to FreeAgentCoder or anyone else, and are sent only to the provider each key belongs to when you run a task. They're never shown again after you save them.
- No account and no sign-up. With your own keys, nothing goes through a FreeAgentCoder server.
- Attachments are saved in your project's `.freeagentcoder/` folder, which is git-ignored automatically. Lessons learned from your corrections are stored on this computer only, and you can review or delete them in Settings → Learning.
- **The free trial.** Until you add a key of your own, tasks run on FreeAgentCoder's free trial: a daily allowance on the project's keys. Those requests, including the code and prompts they contain, go through FreeAgentCoder's server to the provider and are not stored there; only counts are kept, against a random id made for the trial. Add your own key and the trial steps aside; turn it off with the `freeagentcoder.freeTrial` setting.
- With your own keys, your prompts and code are sent only to the providers whose keys you add, directly from your editor (with GitHub Copilot, to GitHub through VS Code). Their terms apply, and some free tiers may use requests to improve their models, so check a provider's data policy before working on sensitive code.
- Chat history is saved only if you agree, and only on your computer. Turn it off or delete saved chats any time in Settings → History.
- Errors are logged locally in Settings → Logs. **Copy diagnostics** removes API keys, tokens and your username from paths before copying.
- Reading images on this computer downloads the reader once (about 6 MB) from a public CDN, and checks it against a fixed checksum before running it. Your image is never part of that: it is read on your machine and never uploaded.
- **Nothing is collected unless you say yes.** The welcome card asks when you start and, if you said no, once more after each new release, never in between. **OK** turns sharing on, and says so right above the button; **No thanks** leaves it off, and the question is never asked if you have turned telemetry off in VS Code. With sharing on, FreeAgentCoder sends anonymous counts (how many keys you have and which providers, how many tasks ran and how they ended, short causes for failures such as `gemini:daily-limit`, requests and tokens used) and what it learns: general lessons from your corrections, recurring error patterns, instant-chore patterns with names replaced by placeholders, one word for what each task was about (such as `shop`, `login` or `dark-mode`, worked out on your computer from a fixed list), and your answers to **Did this work?** with the reasons you pick. If you say yes to titles, a short title of each task goes with how it went, such as `Add a dark mode to my shop`: it is made on your computer from a list of everyday words, so names, numbers, links and files are left out as `…` (a name that is itself an everyday word, typed in small letters, can look like any other word). If you type a note under **Did this work?**, it is sent when you press Send; the chat's own title goes only if you tick its box, which is never ticked for you. Titles and notes are deleted after 180 days. Names, paths and secrets are removed on your computer first, and lessons are reviewed before they are shared with other users. Never your chats, code, file or project names, keys, or anything identifying you or your machine. **See exactly what is sent** (in the welcome card, CROCS Security and Settings → Learning) shows the queue, and Settings → Learning turns titles, or all sharing, off at any time.
- Once a day the extension fetches updated **specialist instructions** — how debugging, building, design and other kinds of work are approached — from the project's site. The same plain download also says which version is newest, so you get one small note when an update is out. It sends nothing about you or your project. Turn off the instructions with the `freeagentcoder.specialistUpdates` setting.
- **Photos for documents and pages.** When the agent adds a real image to a deck, document or site, it asks the project's site for a stock photo (Pexels, Pixabay or Unsplash, searched with the site's keys), then Wikimedia Commons and Openverse, with a few words describing the picture. It downloads a freely licensed one into your project and prints its credit. Only those search words are sent, with the random install id the free trial uses so the site's photo allowance is shared fairly.
- The **Plans** page asks the project's site whether a paid tier exists, only when you open it.
- FreeAgentCoder has no account system and no server that holds your work.

## Safe by default

| Mode | Does without asking |
| --- | --- |
| Manual | Reads files |
| Auto-edit (default) | Reads and edits files |
| Auto | Reads and edits files, runs commands |

- Risky commands, such as deleting files, `git push` or deploys, always ask first.
- Commands that could wipe a disk are always blocked.
- Before a command deletes folders or throws away changes, a checkpoint is saved and you are told what you would lose.
- One Undo for everything: press Undo or type "undo", then choose the last task, an earlier point, or only some files. An undo can itself be undone.

## Reporting a security problem

Please do not open a public issue. Open a [private security advisory](https://github.com/Prateek22672/free-agent-coder/security/advisories/new) instead.
