import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { jarLocation, ProcessRegistry } from '../src/node/shell';
import { cookieJarsIn, cookieReadMistake, hideCookies } from '../src/util/cookies';

const JAR = '# Netscape HTTP Cookie File\n# https://curl.se/docs/http-cookies.html\n\n#HttpOnly_localhost\tFALSE\t/\tFALSE\t0\tsid\ts%3AeyJhbGciOiJIUzI1NiJ9.secret\n';

describe('session cookies stay out of the chat (run 9 sent one to the model)', () => {
  it('refuses a command that prints a cookie jar, and says what to do instead', () => {
    // The command from run 9.
    expect(cookieReadMistake('cat /tmp/e2e-cookies.txt')).toContain('never go into the chat');
    expect(cookieReadMistake('curl -s -c cookies.txt http://localhost:4000/api/login && cat cookies.txt')).toContain('cookies.txt');
    expect(cookieReadMistake('Get-Content .\\cookie-jar')).toBeDefined();
    expect(cookieReadMistake('type C:\\temp\\cookies.dat')).toBeDefined();
  });

  it('lets code named after cookies, and commands that only use a jar, run', () => {
    expect(cookieReadMistake('cat src/lib/cookies.ts')).toBeUndefined();
    expect(cookieReadMistake('head -20 server/cookie.js')).toBeUndefined();
    expect(cookieReadMistake('curl -s -b cookies.txt http://localhost:4000/api/me')).toBeUndefined();
    expect(cookieReadMistake('grep -rn "cookie" src')).toBeUndefined();
  });

  it('finds the jars a command names, and not cookies sent by value', () => {
    expect(cookieJarsIn('curl -s -c /tmp/e2e-cookies.txt -X POST http://localhost:4000/api/login')).toEqual(['/tmp/e2e-cookies.txt']);
    expect(cookieJarsIn('curl --cookie-jar "my jar.txt" -b "my jar.txt" http://x')).toEqual(['my jar.txt']);
    expect(cookieJarsIn("curl -b 'sid=abc' http://x")).toEqual([]);
  });

  it('hides cookie values in output and keeps their names', () => {
    const out = hideCookies(`${JAR}\n< HTTP/1.1 200 OK\n< Set-Cookie: sid=s%3Asecret; Path=/; HttpOnly\n> Cookie: sid=s%3Asecret\n{"ok":true}`);
    expect(out).not.toContain('secret');
    expect(out).toContain('Set-Cookie: sid=[hidden]; Path=/; HttpOnly');
    expect(out).toContain('sid\t[value hidden]');
    expect(out).toContain('{"ok":true}');
    expect(hideCookies('Exit code: 0\nall good')).toBe('Exit code: 0\nall good');
  });

  it('places Git Bash paths on Windows', () => {
    expect(jarLocation('/tmp/e2e-cookies.txt', 'C:\\proj', 'win32')).toBe(path.join(tmpdir(), 'e2e-cookies.txt'));
    expect(jarLocation('/c/Users/me/jar.txt', 'C:\\proj', 'win32')).toBe('C:\\Users\\me\\jar.txt');
  });

  const dir = mkdtempSync(path.join(tmpdir(), 'fac-jars-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('removes the jars a task named when it ends, and only files curl wrote', () => {
    const jar = path.join(dir, 'e2e-cookies.txt');
    const notes = path.join(dir, 'cookies.txt');
    writeFileSync(jar, JAR);
    writeFileSync(notes, 'my own notes about cookies');
    const registry = new ProcessRegistry();
    registry.noteCookieJars(['e2e-cookies.txt', 'cookies.txt'], dir);
    expect(registry.removeCookieJars()).toEqual(['e2e-cookies.txt']);
    expect(existsSync(jar)).toBe(false);
    expect(readFileSync(notes, 'utf8')).toBe('my own notes about cookies');
    // Once removed, the list starts again.
    expect(registry.removeCookieJars()).toEqual([]);
  });
});
