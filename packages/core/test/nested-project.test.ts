import { describe, expect, it } from 'vitest';
import { nestedProjectMistake } from '../src/node/toolchain-mistakes';

describe('a project is made in the open folder, not inside it under the same name (14 Nov)', () => {
  const cwd = '/Users/tester/test_fyx';

  it('refuses test_fyx/test_fyx', () => {
    expect(nestedProjectMistake('npm create vite@latest test_fyx -- --template react-ts --yes', cwd)).toMatch(/already in test_fyx/);
    expect(nestedProjectMistake('npx create-react-app Test_Fyx', cwd)).toMatch(/test_fyx\/test_fyx/);
    expect(nestedProjectMistake('cd /Users/tester/test_fyx && pnpm create vite test_fyx', cwd)).toBeDefined();
  });

  it('lets a project be made here, or in a sub-folder with its own name', () => {
    expect(nestedProjectMistake('npm create vite@latest . -- --template react-ts', cwd)).toBeUndefined();
    expect(nestedProjectMistake('npm create vite@latest client -- --template react-ts', cwd)).toBeUndefined();
    expect(nestedProjectMistake('npm install', cwd)).toBeUndefined();
  });
});
