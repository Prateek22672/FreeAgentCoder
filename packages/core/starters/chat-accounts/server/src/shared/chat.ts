/** A conversation in the side list: GET /api/conversations answers ListAnswer<ConversationSummary>. */
export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

/** One conversation with what was said: GET /api/conversations/:id answers ItemAnswer<ConversationDetail>. */
export interface ConversationDetail extends ConversationSummary {
  messages: { role: 'user' | 'assistant'; content: string }[];
}

/** GET /api/chat/status. */
export interface ChatStatusAnswer {
  demo: boolean;
  provider: string | null;
  model: string | null;
}
