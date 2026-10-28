// The chat app: the page (public/) and the API it talks to. Start it with `npm run dev`, then open
// http://localhost:8000.
import 'dotenv/config';
import express from 'express';
import { fileURLToPath } from 'node:url';
import { ChatError, reply, status } from './llm.js';

export const app = express();
app.use(express.json({ limit: '1mb' }));

// Whether the chat has a model behind it, and which (demo mode until there is a key).
app.get('/api/health', (_req, res) => {
  res.json(status());
});

// The answer, streamed as plain text. A problem before the first word is a 502 with a plain message.
app.post('/api/chat', async (req, res) => {
  const messages = req.body?.messages;
  const valid = Array.isArray(messages) && messages.length > 0 && messages.length <= 200 && messages.every((m) => (m?.role === 'user' || m?.role === 'assistant') && typeof m.content === 'string');
  if (!valid) {
    res.status(422).json({ error: 'Send { "messages": [{ "role": "user", "content": "…" }] }.' });
    return;
  }
  const pieces = reply(messages);
  let first;
  try {
    first = await pieces.next();
  } catch (error) {
    res.status(error instanceof ChatError ? 502 : 500).json({ error: error.message });
    return;
  }
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  // Stop asking the model once the page has stopped listening (the Stop button, a closed tab).
  let gone = false;
  res.on('close', () => {
    gone = true;
  });
  if (!first.done) res.write(first.value);
  try {
    for await (const piece of pieces) {
      if (gone) break;
      res.write(piece);
    }
  } catch (error) {
    res.write(`\n\n(${error.message})`);
  }
  res.end();
});

app.use(express.static(fileURLToPath(new URL('./public', import.meta.url))));

// Started directly (npm run dev, npm start), not imported by the tests.
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const port = Number(process.env.PORT) || 8000;
  app.listen(port, () => console.log(`Chat running at http://localhost:${port}`));
}
