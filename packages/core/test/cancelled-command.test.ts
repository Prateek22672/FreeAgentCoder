import { describe, expect, it } from 'vitest';
import { gaveUp } from '../src/node/shell';

describe('a command that gave up at a question is not a success (14 Nov)', () => {
  it('reads "Operation cancelled" with exit 0 as nothing done', () => {
    expect(gaveUp('\n◇  Current directory is not empty. Remove existing files and continue?\n│  No\n└  Operation cancelled\n', 0)).toBe(true);
    expect(gaveUp('Operation canceled by user', 0)).toBe(true);
    expect(gaveUp('Scaffolding project in /Users/tester/test_fyx...\n\nDone. Now run:\n  npm install', 0)).toBe(false);
    // A failure is already a failure.
    expect(gaveUp('└  Operation cancelled', 1)).toBe(false);
  });
});
