import { describe, expect, it } from 'vitest';
import { deletesProject, PermissionPolicy } from '../src/agent/permissions';

describe('the project folder is never deleted (14 Nov: a task deleted its own folder five times)', () => {
  const mac = '/Users/tester/test_fyx';
  const win = String.raw`C:\Users\Lenovo\OneDrive\Desktop\new-test`;

  it('refuses to delete the project folder or a folder above it, in every mode', () => {
    for (const mode of ['ask', 'auto-edit', 'auto'] as const) {
      const policy = new PermissionPolicy(mode);
      const verdict = policy.evaluate({
        kind: 'exec',
        command: `rm -rf ${mac} && mkdir -p ${mac} && cd ${mac} && npm create vite@latest . -- --template react-ts`,
        outsideProject: false,
        projectRoot: mac,
      });
      expect(verdict.action).toBe('deny');
    }
    expect(deletesProject(`rm -rf ${mac}/`, mac)).toBe(true);
    expect(deletesProject('rm -rf /Users/tester', mac)).toBe(true);
    expect(deletesProject('rm -rf ..', mac)).toBe(true);
    expect(deletesProject(`Remove-Item -Recurse -Force "${win}"`, win)).toBe(true);
    expect(deletesProject('rmdir /s /q C:/Users/Lenovo/OneDrive/Desktop/new-test', win)).toBe(true);
    expect(deletesProject(String.raw`rd /s /q C:\Users\Lenovo\OneDrive\Desktop`, win)).toBe(true);
  });

  it('still lets a task delete what is inside the project, asked as before', () => {
    expect(deletesProject(`rm -rf ${mac}/test_fyx`, mac)).toBe(false);
    expect(deletesProject('rm -rf dist node_modules', mac)).toBe(false);
    expect(deletesProject(`rm ${mac}/notes.txt`, mac)).toBe(false);
    expect(deletesProject(String.raw`Remove-Item -Recurse "C:\Users\Lenovo\OneDrive\Desktop\new-test\1-dash-gram\dist"`, win)).toBe(false);
    const policy = new PermissionPolicy('auto');
    expect(policy.evaluate({ kind: 'exec', command: 'rm -rf dist', outsideProject: false, projectRoot: mac }).action).toBe('ask');
  });
});
