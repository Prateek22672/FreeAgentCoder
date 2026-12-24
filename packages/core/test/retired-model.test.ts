import { describe, expect, it } from 'vitest';
import { classify, errorFromResponse, isOverloaded } from '../src/providers/errors';

describe('a retired model is known as gone, not as a rejected request (NVIDIA, 28 Nov)', () => {
  it("reads NVIDIA's long end-of-life message as model_not_found", () => {
    // The shape of NVIDIA's reply for Nemotron 3 Super: 96 characters between "model" and "no longer available", so the
    // old 80-character window missed it and the model was cooled and retried 53 times out of 54.
    const message =
      'The model nvidia/nemotron-3-super-120b-a12b requested by your account has reached its end of life on 2026-10-03 and is no longer available.';
    expect(classify(400, '', message.toLowerCase())).toBe('model_not_found');
    expect(classify(410, '', 'this model was retired on 2026-11-01')).toBe('model_not_found');
  });

  it('reads a model that is down as busy, not as a rejected request (NVIDIA and OpenRouter, 21 Dec)', async () => {
    const words = "Function id '948fe171-ce7a-4332-8bc0-5e14e90259f9': DEGRADED function cannot be invoked";
    const nvidia = await errorFromResponse(new Response(JSON.stringify({ status: 400, title: 'Bad Request', detail: words }), { status: 400 }), 'nvidia');
    expect(nvidia.kind).toBe('server');
    expect(isOverloaded(nvidia)).toBe(true);
    const openrouter = await errorFromResponse(new Response(JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw: words, provider_name: 'Nvidia' } } }), { status: 400 }), 'openrouter');
    expect(isOverloaded(openrouter)).toBe(true);
    // What the provider behind it said is kept, so a real refusal can be read in the log.
    const refused = await errorFromResponse(new Response(JSON.stringify({ error: { message: 'Provider returned error', code: 400, metadata: { raw: 'messages: field required' } } }), { status: 400 }), 'openrouter');
    expect(refused.kind).toBe('bad_request');
    expect(refused.message).toContain('field required');
  });

  it("reads Cohere's invalid tool generation as a malformed tool call, tried once more", () => {
    expect(classify(400, '', 'your request resulted in an invalid tool generation. Try updating the messages or tool definitions')).toBe('bad_tool_call');
  });

  it('still reads an ordinary bad request as one', () => {
    expect(classify(400, '', 'messages: field required')).toBe('bad_request');
  });
});
