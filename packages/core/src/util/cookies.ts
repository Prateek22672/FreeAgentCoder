/**
 * Session cookies stay out of the chat (CROCS). Release check run 9 saved curl's cookie jar to /tmp/e2e-cookies.txt
 * while testing a sign-in, then ran `cat /tmp/e2e-cookies.txt`, which sent a live session to the model. A cookie jar
 * is never printed, its values are hidden in command output, and the jars a task named are removed when it ends.
 */

/** The first line curl writes in a cookie jar. */
export const CURL_JAR_HEADER = /^# (?:Netscape )?HTTP Cookie File/;

/** Extensions a cookie jar may have; a file called cookies.ts or cookie.js is code, never a jar. */
const JAR_EXTENSION = /^(?:|\.txt|\.jar|\.dat|\.cookies?)$/i;

const unquote = (token: string) => token.replace(/^(['"])(.*)\1$/, '$2');

/** curl's cookie-jar files a command names: `-c file` and `--cookie-jar file`, and `-b file` / `--cookie file` when it is a file. */
export function cookieJarsIn(command: string): string[] {
  const jars = new Set<string>();
  for (const match of command.matchAll(/(?:^|\s)(-c|--cookie-jar|-b|--cookie)(?:\s+|=)("[^"]*"|'[^']*'|[^\s;&|]+)/g)) {
    const file = unquote(match[2]!);
    // "-b 'sid=abc'" sends a cookie; it is not a file.
    if (!file || ((match[1] === '-b' || match[1] === '--cookie') && file.includes('='))) continue;
    if (file === '-' || file.startsWith('-')) continue;
    jars.add(file);
  }
  return [...jars];
}

/** A word in a command that names a cookie jar: "cookies.txt", "/tmp/e2e-cookies.txt", "cookie-jar". */
function namesJar(token: string): boolean {
  const name = unquote(token).split(/[\\/]/).pop() ?? '';
  if (!/cookie/i.test(name)) return false;
  const ext = /\.[^.]+$/.exec(name)?.[0] ?? '';
  return JAR_EXTENSION.test(ext);
}

const PRINTS = /^(?:cat|type|more|less|head|tail|bat|strings|xxd|od|nl|grep|egrep|rg|findstr|awk|sed|get-content|gc|select-string|sls)$/i;
const SEARCHES = /^(?:grep|egrep|rg|findstr|awk|sed|select-string|sls)$/i;

/**
 * Why a command may not run: it prints a cookie jar into the chat. Checked per part of a pipeline or a list of
 * commands, so `curl -c jar.txt ... && echo ok` still runs.
 */
export function cookieReadMistake(command: string): string | undefined {
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    const words = part.trim().split(/\s+/);
    const tool = (words[0] ?? '').replace(/^.*[\\/]/, '');
    if (!PRINTS.test(tool)) continue;
    const args = words.slice(1).filter((word) => !word.startsWith('-'));
    // grep "cookie" src: the first word after a search tool is what it looks for, not a file.
    if (SEARCHES.test(tool)) args.shift();
    const jar = args.find(namesJar);
    if (jar) {
      return `${unquote(jar)} holds a signed-in session (a cookie), so its contents never go into the chat. To check that sign-in worked, use what a request with it returns instead, e.g. curl -s -b ${unquote(jar)} http://localhost:PORT/api/me shows who is signed in.`;
    }
  }
  return undefined;
}

/**
 * Command output with cookie values hidden and their names kept, so a check still shows that a cookie was set:
 * the lines of a cookie jar, Set-Cookie headers, and the Cookie header `curl -v` prints.
 */
export function hideCookies(output: string): string {
  if (!/cookie|\t(?:TRUE|FALSE)\t/i.test(output)) return output;
  return output
    .replace(/^((?:#HttpOnly_)?[^\t\n]+\t(?:TRUE|FALSE)\t[^\t\n]*\t(?:TRUE|FALSE)\t\d+\t[^\t\n]+\t)[^\n]*$/gm, '$1[value hidden]')
    .replace(/^(\s*[<>]?\s*set-cookie:\s*[^=;\s]+=)[^;\n]*/gim, '$1[hidden]')
    .replace(/^(\s*>\s*cookie:\s*)[^\n]*/gim, '$1[hidden]');
}
