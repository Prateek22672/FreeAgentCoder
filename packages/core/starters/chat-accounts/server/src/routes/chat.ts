import { Router } from 'express';
import { z } from 'zod';
import { literal } from '../lib/title.js';
import { ChatError, reply, status, type Turn } from '../llm.js';
import { rateLimit, requireAuth } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { idParam, queryOf, validateBody } from '../middleware/validate.js';
import { Conversation, summary, titleFrom } from '../models/conversation.js';
import type { ChatStatusAnswer, ConversationDetail, ConversationSummary, ItemAnswer, ListAnswer } from '../shared/api.js';

const turnsOf = (messages: { role: string; content: string }[]): Turn[] => messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));

/** The signed-in user's own conversations: list (searched by what was said), open, delete. */
export const conversations = Router();
conversations.use(requireAuth);

const searching = z.object({ q: z.string().trim().max(100).optional() });

conversations.get('/', async (req, res) => {
  const { q } = queryOf(req, searching);
  const owner = String(res.locals.userId);
  const words = q ? new RegExp(literal(q), 'i') : undefined;
  const found = await Conversation.find(words ? { owner, $or: [{ title: words }, { 'messages.content': words }] } : { owner })
    .sort({ updatedAt: -1 })
    .limit(100)
    .select('title updatedAt');
  res.json({ data: found.map(summary) } satisfies ListAnswer<ConversationSummary>);
});

conversations.get('/:id', async (req, res) => {
  const found = await Conversation.findOne({ _id: idParam(req), owner: String(res.locals.userId) });
  if (!found) throw new HttpError(404, 'That conversation is gone.');
  res.json({ data: { ...summary(found), messages: turnsOf(found.messages) } } satisfies ItemAnswer<ConversationDetail>);
});

conversations.delete('/:id', async (req, res) => {
  const done = await Conversation.deleteOne({ _id: idParam(req), owner: String(res.locals.userId) });
  if (!done.deletedCount) throw new HttpError(404, 'That conversation is gone.');
  res.status(204).end();
});

/** Asking: the question and the answer are saved in the conversation, and the answer is streamed as it is written. */
export const chat = Router();
chat.use(requireAuth);

chat.get('/status', (_req, res) => {
  res.json(status() satisfies ChatStatusAnswer);
});

const asked = z.object({
  conversationId: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  message: z.string().trim().min(1, 'Type a message').max(8000),
});

chat.post('/', rateLimit(30, 60_000), validateBody(asked), async (req, res) => {
  const { conversationId, message } = req.body as z.infer<typeof asked>;
  const owner = String(res.locals.userId);
  const found = conversationId ? await Conversation.findOne({ _id: conversationId, owner }) : null;
  if (conversationId && !found) throw new HttpError(404, 'That conversation is gone.');

  const pieces = reply([...turnsOf(found?.messages ?? []), { role: 'user', content: message }]);
  // A problem before the first word is answered as a plain error, so nothing half-made is saved.
  let first: IteratorResult<string, void>;
  try {
    first = await pieces.next();
  } catch (error) {
    throw new HttpError(error instanceof ChatError ? 502 : 500, error instanceof Error ? error.message : 'No answer.');
  }

  const conversation = found ?? new Conversation({ owner, title: titleFrom(message) });
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('X-Conversation-Id', String(conversation._id));
  // Stop asking the model once the page has stopped listening (the Stop button, a closed tab).
  let gone = false;
  res.on('close', () => {
    gone = true;
  });
  let answer = '';
  try {
    if (!first.done) {
      answer += first.value;
      res.write(first.value);
    }
    for await (const piece of pieces) {
      if (gone) break;
      answer += piece;
      res.write(piece);
    }
  } catch (error) {
    const note = `\n\n(${error instanceof Error ? error.message : 'The answer stopped.'})`;
    answer += note;
    res.write(note);
  }
  conversation.messages.push({ role: 'user', content: message }, { role: 'assistant', content: answer.trim() || '(no answer)' });
  await conversation.save();
  res.end();
});
