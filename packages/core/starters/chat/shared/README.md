# __NAME__

__DESCRIPTION__

An AI chat: a small server that keeps the API key and streams the model's answers, and a chat page.

## Run it

__SETUP__

Then open http://localhost:8000.

## Give it a model

Until there is a key, the chat runs in **demo mode** and says so in every answer. Put one free key in `.env`:

- Groq (fast, free): https://console.groq.com/keys
- Google Gemini (free): https://aistudio.google.com/apikey

```
LLM_API_KEY=your-key-here
```

Restart the server. The provider is recognised from the key, and the server picks the provider's current model
itself (set `LLM_MODEL` to choose one). The key never leaves the server.

## Make it yours

- **What it says and how:** `prompt.md` (its personality and rules, sent to the model before every conversation).
- **Its name, greeting and suggestions:** `public/index.html`.
- **Its look:** the colours and fonts at the top of `public/chat.css`.

## Check it

__TEST__
