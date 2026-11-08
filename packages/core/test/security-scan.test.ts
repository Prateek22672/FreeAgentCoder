import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalWorkspace } from '../src/node/local-workspace';
import { securityScan } from '../src/node/securityScan';

let dir: string | undefined;
afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

/** Scans a server folder with these files; the problems as "file:line message". */
async function scan(files: Record<string, string>): Promise<string[]> {
  dir = await mkdtemp(path.join(tmpdir(), 'scan-'));
  const at = path.join(dir, 'server');
  const paths: string[] = [];
  for (const [name, text] of Object.entries(files)) {
    const file = path.join(at, name);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, text);
    paths.push(file);
  }
  const found = await securityScan(new LocalWorkspace(dir), { dir: at, name: 'server' }, paths);
  return found.map((p) => `${p.file}:${p.line} ${p.message.split(':')[0]}`);
}

const AUTH = { 'src/middleware/auth.ts': 'export const requireAuth = () => {};\n' };

describe('security scan: mistakes that are wrong wherever they are', () => {
  it('finds a key written in the code, and leaves one read from the environment alone', async () => {
    expect(
      await scan({
        'src/lib/ai.ts': `import OpenAI from 'openai';\n\nexport const ai = new OpenAI({ apiKey: 'sk-proj-${'a1B2c3D4'.repeat(5)}' });\n`,
        'src/lib/mail.ts': 'export const key = process.env.RESEND_API_KEY;\n',
      }),
    ).toEqual(['src/lib/ai.ts:3 A secret key is written in the code']);
  });

  it('finds a signing secret in the code, not one from the config', async () => {
    expect(await scan({ 'src/lib/session.ts': "const JWT_SECRET = 'supersecret123';\n", 'src/config.ts': 'JWT_SECRET: z.string().min(32),\n' })).toEqual([
      'src/lib/session.ts:1 A signing secret is written in the code',
    ]);
  });

  it("finds a record reached by its id alone in an app with sign-in, never the signed-in user's own", async () => {
    expect(
      await scan({
        ...AUTH,
        'src/routes/notes.ts': [
          "notes.get('/:id', async (req, res) => {",
          '  const note = await Note.findById(req.params.id);',
          '  res.json({ data: note });',
          '});',
          "notes.delete('/:id', async (req, res) => {",
          '  await Note.findByIdAndDelete(idParam(req));',
          '});',
        ].join('\n'),
        'src/routes/auth.ts': "auth.get('/me', async (_req, res) => {\n  const user = await User.findById(res.locals.userId);\n});\n",
      }),
    ).toEqual(['src/routes/notes.ts:2 findById looks a record up by its id alone']);
  });

  it('leaves lookups by id alone in an app with no sign-in, where every record is everyone\'s', async () => {
    expect(await scan({ 'src/routes/posts.ts': 'const post = await Post.findById(req.params.id);\n' })).toEqual([]);
  });

  it('finds a password kept as typed, and CORS open to every site with the cookie', async () => {
    expect(
      await scan({
        'src/models/user.ts': "const userSchema = new mongoose.Schema({\n  email: { type: String },\n  password: { type: String, required: true },\n});\n",
        'src/app.ts': "app.use(cors({ origin: '*', credentials: true }));\n",
        'src/models/account.ts': 'const s = new mongoose.Schema({ passwordHash: { type: String, select: false } });\n',
      }),
    ).toEqual(['src/models/user.ts:3 The model keeps a password as it was typed', 'src/app.ts:1 CORS lets any site send requests with the sign-in cookie']);
  });

  it('finds a secret the build puts in the page, and leaves keys that are public by design', async () => {
    expect(
      await scan({
        '.env': 'VITE_SUPABASE_ANON_KEY=eyJhbGci\nVITE_API_URL=http://localhost:4000\nVITE_OPENAI_API_KEY=sk-123\n',
        'src/lib/ai.ts': 'const key = import.meta.env.VITE_GEMINI_KEY;\nconst url = import.meta.env.VITE_SUPABASE_URL;\n',
      }),
    ).toEqual(['.env:3 VITE_OPENAI_API_KEY goes into the page every visitor downloads, so it is not secret there', 'src/lib/ai.ts:1 VITE_GEMINI_KEY goes into the page every visitor downloads, so it is not secret there']);
  });

  it('never reads tests, built output or dependencies', async () => {
    expect(
      await scan({
        'src/lib/ai.test.ts': `const key = 'sk-proj-${'a1B2c3D4'.repeat(5)}';\n`,
        'dist/lib/ai.js': `const key = 'sk-proj-${'a1B2c3D4'.repeat(5)}';\n`,
        'node_modules/x/index.js': `const key = 'sk-proj-${'a1B2c3D4'.repeat(5)}';\n`,
      }),
    ).toEqual([]);
  });
});
