import { describe, expect, it } from 'vitest';
import { windowsPaths, type ShellInfo } from '../src/node/shell';
import { serveMistake, toolchainMistake } from '../src/node/toolchain-mistakes';

const bash = { kind: 'bash', path: 'bash', label: 'Git Bash' } as unknown as ShellInfo;
const powershell = { kind: 'powershell', path: 'powershell', label: 'PowerShell' } as unknown as ShellInfo;

describe('a Windows path in Git Bash (21 Nov: "cannot access c:UsersLenovoOneDrive…")', () => {
  it('gives an unquoted drive path forward slashes', () => {
    expect(windowsPaths(bash, 'dir c:\\Users\\Lenovo\\OneDrive\\Desktop\\test_6.9', 'win32')).toBe('dir c:/Users/Lenovo/OneDrive/Desktop/test_6.9');
    expect(windowsPaths(bash, 'npx serve -l 8080 C:\\Users\\Lenovo\\site && echo ok', 'win32')).toBe('npx serve -l 8080 C:/Users/Lenovo/site && echo ok');
    expect(windowsPaths(bash, 'cd c:\\work\\app; npm run build', 'win32')).toBe('cd c:/work/app; npm run build');
  });

  it('leaves quoted paths, escaped spaces, other shells and other systems alone', () => {
    expect(windowsPaths(bash, 'dir "C:\\Users\\Lenovo\\My App"', 'win32')).toBe('dir "C:\\Users\\Lenovo\\My App"');
    expect(windowsPaths(bash, 'ls C:\\Users\\Lenovo\\My\\ App', 'win32')).toBe('ls C:/Users/Lenovo/My\\ App');
    expect(windowsPaths(powershell, 'dir c:\\Users\\Lenovo', 'win32')).toBe('dir c:\\Users\\Lenovo');
    expect(windowsPaths(bash, 'dir c:\\Users\\Lenovo', 'linux')).toBe('dir c:\\Users\\Lenovo');
    expect(windowsPaths(bash, "printf 'a\\nb' && grep -E 'x\\d' file", 'win32')).toBe("printf 'a\\nb' && grep -E 'x\\d' file");
  });
});

describe('serve -c given a folder (21 Nov: started four times, never served)', () => {
  it('is refused with the command that serves a folder, and the reminder that check_page opens a plain page', () => {
    const refused = serveMistake('npx serve -l tcp://0.0.0.0:8080 -c c:/Users/Lenovo/OneDrive/Desktop/test_6.9');
    expect(refused).toContain('npx serve c:/Users/Lenovo/OneDrive/Desktop/test_6.9 -l 8080');
    expect(refused).toContain('check_page opens the .html file from disk');
    expect(toolchainMistake('npx serve -c site', process.cwd())).toContain("serve's -c is its configuration file");
  });

  it('lets a real config file and a plain serve through', () => {
    expect(serveMistake('npx serve -c serve.json')).toBeUndefined();
    expect(serveMistake('npx serve dist -l 8080')).toBeUndefined();
    expect(serveMistake('npm run dev -- -c 3')).toBeUndefined();
  });
});
