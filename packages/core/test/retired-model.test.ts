import { describe, expect, it } from 'vitest';
import { classify } from '../src/providers/errors';

describe('a retired model is known as gone, not as a rejected request (NVIDIA, 28 Nov)', () => {
  it("reads NVIDIA's long end-of-life message as model_not_found", () => {
    // The shape of NVIDIA's reply for Nemotron 3 Super: 96 characters between "model" and "no longer available", so the
    // old 80-character window missed it and the model was cooled and retried 53 times out of 54.
    const message =
      'The model nvidia/nemotron-3-super-120b-a12b requested by your account has reached its end of life on 2026-10-03 and is no longer available.';
    expect(classify(400, '', message.toLowerCase())).toBe('model_not_found');
    expect(classify(410, '', 'this model was retired on 2026-11-01')).toBe('model_not_found');
  });

  it('still reads an ordinary bad request as one', () => {
    expect(classify(400, '', 'messages: field required')).toBe('bad_request');
  });
});
