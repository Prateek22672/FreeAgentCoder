import type { Workspace } from '../workspace/types';
import type { Problem } from './diagnose';

/**
 * diagnose's security scan: mistakes that are wrong wherever they appear, found with no model. Only near-certain ones
 * count as problems, so a task is never held up by a guess: a key written in the code, a record looked up by its id
 * alone in an app with sign-in (any user reaches anyone's record by its id; check_api's second user found exactly this),
 * a password kept as it was typed, and CORS that lets any site use the sign-in cookie.
 */

interface Rule {
  /** Which files it reads. */
  files: RegExp;
  /** Only in an app with sign-in. */
  auth?: boolean;
  test: RegExp;
  message: (match: RegExpExecArray) => string;
}

export const SECRET_KEY = /(?<![\w-])(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{36,}|xox[baprs]-[A-Za-z0-9-]{20,}|AKIA[0-9A-Z]{16}|(?:sk|rk)_live_[0-9a-zA-Z]{24,})(?![\w-])/;

/**
 * A setting the build puts in the page every visitor downloads. Names that say they are secret only: a Supabase anon key
 * or a Firebase web key is public by design, so VITE_SUPABASE_ANON_KEY is left alone.
 */
export const PUBLIC_SECRET_SETTING = String.raw`(?:VITE|NEXT_PUBLIC|EXPO_PUBLIC|REACT_APP)_\w*?(?:SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|OPENAI|ANTHROPIC|GEMINI|GROQ|MISTRAL|STRIPE_SK)\w*`;
const publicSecret = (name: string) =>
  `${name} goes into the page every visitor downloads, so it is not secret there: keep the key on the server (no VITE_ or NEXT_PUBLIC_ prefix) and call it through your own API route.`;

const RULES: Rule[] = [
  {
    files: /\.(?:[cm]?[jt]sx?)$/,
    test: new RegExp(String.raw`\b(?:import\.meta\.env|process\.env)\.(${PUBLIC_SECRET_SETTING})`),
    message: (m) => publicSecret(m[1]!),
  },
  {
    files: /\.(?:[cm]?[jt]sx?|py|json)$/,
    test: SECRET_KEY,
    message: () => 'A secret key is written in the code: anyone who sees the code can use it. Move it to server/.env (in .gitignore), read it from process.env, and make a new key, as this one is no longer secret.',
  },
  {
    files: /\.(?:[cm]?[jt]s)$/,
    test: /\b(?:JWT_SECRET|SESSION_SECRET|secret)\s*[:=]\s*(['"`])(?!\1)[^'"`\n]{4,}\1/,
    message: () => 'A signing secret is written in the code: anyone can forge a sign-in with it. Read it from process.env (JWT_SECRET in server/.env), with a development default only when NODE_ENV is not production.',
  },
  {
    files: /[\\/]routes[\\/][^\\/]+\.[cm]?[jt]s$|[\\/]controllers[\\/][^\\/]+\.[cm]?[jt]s$/,
    auth: true,
    // An id from the request (the path, the query, the body), not the signed-in user's own (findById(res.locals.userId)).
    test: /\b[A-Z]\w*\.(findById|findByIdAndUpdate|findByIdAndDelete|findByIdAndRemove)\(\s*(?:req\.(?:params|query|body)\b|idParam\(|param\(\s*req|id\s*[,)])/,
    message: (m) => `${m[1]} looks a record up by its id alone: any signed-in user reaches anyone's record by its id. Filter by the owner too: findOne({ _id: id, owner: res.locals.userId }) (findOneAndUpdate, findOneAndDelete).`,
  },
  {
    files: /[\\/]models[\\/][^\\/]+\.[cm]?[jt]s$/,
    test: /^\s*password\s*:\s*\{\s*type\s*:\s*String/m,
    message: () => 'The model keeps a password as it was typed: store only a bcrypt hash (passwordHash), never the password itself.',
  },
  {
    files: /\.(?:[cm]?[jt]s)$/,
    test: /\bcors\(\s*\{[^}]*origin\s*:\s*(?:true|['"`]\*['"`])[^}]*credentials\s*:\s*true|\bcors\(\s*\{[^}]*credentials\s*:\s*true[^}]*origin\s*:\s*(?:true|['"`]\*['"`])/,
    message: () => 'CORS lets any site send requests with the sign-in cookie: give origin the client\'s own address (CLIENT_ORIGIN), never * or true.',
  },
];

const SKIP = /[\\/](?:node_modules|dist|build|\.next|coverage|\.git|\.freeagentcoder|\.data)[\\/]|\.(?:test|spec)\.[cm]?[jt]sx?$|\.d\.ts$|package-lock\.json$|\.env\.example$/;

/** Whether the server has sign-in: a requireAuth middleware, or a session or token library. */
async function hasAuth(ws: Workspace, files: string[]): Promise<boolean> {
  for (const file of files) {
    if (!/[\\/](?:middleware|routes|lib)[\\/]/.test(file)) continue;
    const text = await ws.readFile(file).catch(() => '');
    if (/\brequireAuth\b|jsonwebtoken|express-session|better-auth|passport/.test(text)) return true;
  }
  return false;
}

/** The problems found in a part's own files, one per rule and file, with the line. */
export async function securityScan(ws: Workspace, part: { dir: string; name: string }, files: string[]): Promise<Problem[]> {
  const own = files.filter((f) => !SKIP.test(f));
  const problems: Problem[] = [];
  // The part's own settings files, which the build reads for the page.
  for (const name of ['.env', '.env.local', '.env.production']) {
    const text = await ws.readFile(ws.join(part.dir, name)).catch(() => undefined);
    const m = text === undefined ? null : new RegExp(String.raw`^[ \t]*(${PUBLIC_SECRET_SETTING})[ \t]*=[ \t]*\S`, 'm').exec(text);
    if (m) problems.push({ part: part.name, stage: 'security', file: name, line: text!.slice(0, m.index).split('\n').length, message: publicSecret(m[1]!) });
  }
  const auth = await hasAuth(ws, own);
  for (const file of own) {
    const rules = RULES.filter((r) => r.files.test(file) && (!r.auth || auth));
    if (!rules.length) continue;
    const text = await ws.readFile(file).catch(() => undefined);
    if (text === undefined || text.length > 400_000) continue;
    for (const rule of rules) {
      const m = rule.test.exec(text);
      if (!m) continue;
      const at = m.index + (m[0].length - m[0].trimStart().length);
      const line = text.slice(0, at).split('\n').length;
      const rel = ws.relative(file);
      const base = ws.relative(part.dir);
      problems.push({ part: part.name, stage: 'security', file: base && rel.startsWith(`${base}/`) ? rel.slice(base.length + 1) : rel, line, message: rule.message(m) });
    }
  }
  return problems;
}
