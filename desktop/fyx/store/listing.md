# Fyx: Microsoft Store listing (draft)

Written from what the code does today (0.8.67). Fyx is **not** an offline voice assistant: only the "Hey Fyx" wake word
runs offline. What you say goes to Groq's speech model to become text, and questions go to an AI model online. The
natural voice that reads answers aloud runs on the PC once downloaded.

## Product name

Fyx

(If "Fyx" can't be reserved: "Fyx: Desktop Assistant". The package's `displayName` must then match; see STORE.md.)

## Category

Productivity (secondary: Utilities & tools)

## Short description

A desktop assistant for Windows. Ask by typing or talking, keep reminders and to-dos, and see your day on a desktop widget
and a dynamic island at the top of your screen. Answers come from AI models; your mail is sorted on your PC.

## Description

Fyx is a small AI sidekick that lives on your Windows desktop.

Press Ctrl+Alt+Space from any app and ask. Type, or press the mic and talk. Fyx can answer a question, set a timer, add a
reminder ("call Maya tomorrow at 5pm"), open an app by its everyday name, or search the web. You stay in your app: the
bar never takes over your screen.

At the top of your screen, the island shows what's on right now: a timer, the song that's playing with play and pause,
your next to-do, the time and the weather. Point at it to open it, scroll on it to switch, and move away to close it.

On your desktop, the widget shows your day: what's next, your to-dos and what came in. It stays behind your apps and is
still there when you press Win+D.

Connect Gmail if you like. Fyx reads it on your PC and works out what matters (an exam, a deadline, an interview) without
sending your mail to any AI. Ask "anything tomorrow?" and it answers from your own mail and notes.

Fyx can read its answers aloud in a natural voice that runs on your PC (a one-time 156 MB download, with progress and a
Cancel). Until then it uses Windows' own voice. Say "Hey Fyx" to call it hands-free if you turn that on; the wake word
is heard by Windows' offline speech recognizer.

If you code, Fyx works with FreeAgentCoder, a free AI coding extension for VS Code. It shows how a task is going from any
app, lets you Allow or Deny a step, and sends a part of your screen to fix. That part is optional: everything else works
without VS Code.

Good to know:
- Answers come from AI models and can be wrong. Every answer has a Report button.
- It works with no account and no key on a free daily allowance. Your own free Groq or Gemini key lifts the limit.
- Voice to text uses Groq's speech model online. Mail, to-dos and reminders are kept on your PC.
- The ask bar and the island stay out of screenshots, recordings and screen sharing (on by default, one switch in
  Settings).

Privacy policy: https://brain-rho-roan.vercel.app/privacy

## Product features (one per line, up to 20)

- Ask anything from any app with Ctrl+Alt+Space, typed or spoken
- A dynamic island at the top of the screen: timer, music, to-dos, weather
- A desktop widget that stays behind your apps and survives Win+D
- Reminders and to-dos from plain words ("call Maya tomorrow at 5pm")
- Open apps by what you call them, and search the web
- Gmail digest worked out on your PC: deadlines, exams and interviews found for you
- "Hey Fyx" wake word, recognised offline by Windows
- A natural voice that runs on your PC, or Windows' own voice
- Report any AI answer as wrong, harmful or offensive
- The bar and the island stay out of screenshots, recordings and screen sharing
- Themes and colours taken from your wallpaper
- Works with FreeAgentCoder in VS Code (optional): task progress, Allow/Deny, show it the screen
- No account needed: a free daily allowance, or your own free API key

## Search terms (7 allowed)

1. desktop assistant
2. AI assistant
3. dynamic island
4. desktop widget
5. voice assistant
6. AI sidekick
7. reminders

## Screenshots (shot list, desktop, 1920x1080 or larger, demo data only)

Use `npm run demo` or the snapshot modes (`--snapshot <file> --mode <name>` with `FYX_TEST_HOME` set), never the owner's
real mail or to-dos. For screenshots of the real screen, first turn off Settings > "Exclude Fyx from screenshots and
screen recordings", or the bar and the island come out missing.

1. **The island open at the top** over a clean wallpaper: a song playing, a 25-minute timer and the next to-do. Caption:
   "What's on, at the top of your screen."
2. **The ask bar with an answer** (`--mode bar-report`): a question answered, with the quiet Report link. Caption: "Ask
   from any app, typed or spoken."
3. **The desktop widget** on the wallpaper, medium size, with to-dos and what's next. Caption: "Your day, on the
   desktop."
4. **A reminder added from plain words** (`--mode answer`). Caption: "Reminders from plain words."
5. **The mail digest** with demo mail (an exam tomorrow, an interview link). Caption: "Your mail, sorted on your PC."
6. **Settings → Voice** with the laptop voice and "Hey Fyx". Caption: "Talk to it, and hear it answer."
7. **The first run** (`--mode setup-alone`). Caption: "Set up in 30 seconds."
8. (Optional) **FreeAgentCoder's task on the island** while another app is in front (`--mode agent`). Caption: "Coding
   with FreeAgentCoder? Follow it from anywhere."

## Age rating (IARC questionnaire answers)

- Violence, fear, sexuality, gambling, drugs, alcohol, tobacco, crude humour, bad language: **No** to all.
- Users interact with each other or share content with other users: **No**. There's no chat between people and no
  social features.
- Shares the user's location with other users: **No**. A city typed for the weather goes only to the weather service
  (Open-Meteo).
- Digital purchases: **No**.
- Unrestricted internet or web browsing inside the app: **No**. Links open in the person's own browser.
- AI-generated content: **Yes**. Fyx writes text answers with AI models. Answers are labelled as AI and can be reported.
- Collects personal information: Gmail is optional and read on the PC. No account and no name are collected (see the
  privacy policy).

The expected outcome is an "everyone"-type rating (PEGI 3 / ESRB E), but the questionnaire decides.

## Notes for certification

Fyx is a desktop assistant. FreeAgentCoder (a VS Code extension) is optional, and nothing needs VS Code to test.

**How to test without VS Code:**
1. Start Fyx. A short setup appears (about 30 seconds). Choose "Yes, talk to me" or "No, text only", then Next, Next,
   Done. Fyx then sits in the tray, as a widget on the desktop, and as an island at the top of the screen.
2. Press **Ctrl+Alt+Space** in any app. Type "what is the tallest mountain in Africa" and press Enter. An AI answer
   appears with a small **Report** link under it; Report opens a form (reason and optional note) that sends only when
   Send is pressed.
3. Type "remind me in 2 minutes to stretch". A Windows notification appears two minutes later. "Add a to-do: buy milk"
   adds a to-do, shown on the widget and in the tray's Today card.
4. Type "set a timer for 1 minute": the island at the top counts down.
5. Click the tray icon for Today's card; its gear opens Settings. Right-click the tray icon for the widget and floating
   button switches, Start with my computer, Listen for "Hey Fyx", and Quit Fyx.

The ask bar and the island are left out of screenshots and screen recordings by default, so a captured screen may not
show them even though they're on the monitor. To capture them, turn off Settings > "Exclude Fyx from screenshots and
screen recordings".

No account, key or sign-in is needed. Answers use a free daily allowance served by our site. Coding requests ("build me
a login page") say that this needs FreeAgentCoder in VS Code and offer a link; that's expected, not an error.

**What the microphone is for:** only voice requests. It turns on when the person presses the mic button in the bar or
widget, or, if they switch on "Hey Fyx" in Settings (off by default), Windows' own offline speech recognizer listens for
that phrase. What is said after it goes to Groq's speech-to-text service to become text. Recordings are not stored.

**Network use:** AI answers and speech to text (through https://brain-rho-roan.vercel.app, or straight to Groq or Gemini
with the person's own key). Weather from Open-Meteo, only after a city is entered. The optional voice model (156 MB,
from huggingface.co, only when the person asks for it). Gmail over IMAP, only if the person connects it with an App
Password.

**Why runFullTrust:** Fyx is an Electron desktop app. It needs full trust for its desktop widget, its global keyboard
shortcut, its tray icon, and Windows' speech recognizer for the optional wake word.

**Starting with Windows:** a startup task, on by default (as with the installed version), switchable in Fyx's Settings
and in Windows' Settings > Apps > Startup.

**Updates:** come only from the Store. The Store build has no self-updater and downloads no code.

Privacy policy: https://brain-rho-roan.vercel.app/privacy
