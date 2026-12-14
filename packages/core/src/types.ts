/**
 * Provider-neutral conversation types. Every provider adapter converts to and
 * from these, which is what lets one conversation hop between Groq, Gemini,
 * Claude, a local Ollama model, etc. without losing its history.
 */

export interface ToolCall {
  /** Our own id (9 alphanumerics, accepted by every provider). */
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Set when the model's arguments were not valid JSON; `args` is then `{}`. */
  argsError?: string;
  /**
   * Big arguments compaction took out of `args` for good (name and length), said in the call's result instead of in
   * the arguments: never sent to a provider as part of the call (see leftOutLine).
   */
  leftOut?: Record<string, number>;
}

/**
 * Data a provider needs echoed back verbatim on later requests to the SAME
 * provider+model (Gemini thought signatures, Claude thinking blocks). It is
 * dropped when the conversation moves to a different provider or when history
 * is compacted.
 */
export interface ProviderEcho {
  provider: string;
  model: string;
  data: unknown;
}

/** An image attached to a user message (screenshots and the like). */
export interface ImagePart {
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  /** base64, no data: prefix */
  data: string;
  name?: string;
}

export interface UserMessage {
  role: 'user';
  content: string;
  /**
   * Attachments. Vision models receive the images; text-only models get a
   * short placeholder naming them instead.
   */
  images?: ImagePart[];
  /** Injected by the harness (nudges, summaries) rather than typed by a person. */
  synthetic?: boolean;
  /**
   * Lines of this request that matter only until the project is set up, by how create_project set it up ("react",
   * "react:portfolio", "static", "next", "fullstack"). Once such a call has succeeded the request is sent without them:
   * a build brief's advice for other stacks and for setting up rode on every one of 50-70 requests (8 Dec).
   */
  setupLines?: Record<string, string[]>;
}

export interface AssistantMessage {
  role: 'assistant';
  content: string;
  toolCalls?: ToolCall[];
  /** Reasoning text streamed by thinking models, for display only. */
  reasoning?: string;
  /** "provider:model" that produced this message. */
  model?: string;
  /** Why generation stopped: "stop", "tool_use", "max_tokens", … */
  stop?: string;
  echo?: ProviderEcho;
}

export interface ToolMessage {
  role: 'tool';
  toolCallId: string;
  name: string;
  content: string;
  isError?: boolean;
}

export type Message = UserMessage | AssistantMessage | ToolMessage;

export interface JsonSchema {
  type?: string | string[];
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  items?: JsonSchema;
  enum?: unknown[];
  default?: unknown;
  minimum?: number;
  maximum?: number;
  additionalProperties?: boolean | JsonSchema;
}

export interface ToolSchema {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  /** Input tokens the provider served from its prompt cache (part of inputTokens). */
  cachedTokens?: number;
}

export interface Todo {
  content: string;
  status: 'pending' | 'in_progress' | 'completed';
}
