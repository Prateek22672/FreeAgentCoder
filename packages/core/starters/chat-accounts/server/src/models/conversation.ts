import mongoose from 'mongoose';
import type { ConversationSummary } from '../shared/api.js';

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true },
  },
  { _id: false },
);

const conversationSchema = new mongoose.Schema(
  {
    // The signed-in user it belongs to: every read and write names it, so no one sees another's.
    owner: { type: String, required: true, index: true },
    title: { type: String, required: true },
    messages: { type: [messageSchema], default: [] },
  },
  { timestamps: true },
);

export const Conversation = mongoose.model('Conversation', conversationSchema);

export { titleFrom } from '../lib/title.js';

/** A conversation as the side list shows it. */
export function summary(c: { _id: unknown; title: string; updatedAt?: unknown }): ConversationSummary {
  return { id: String(c._id), title: c.title, updatedAt: new Date((c.updatedAt as Date | undefined) ?? Date.now()).toISOString() };
}
