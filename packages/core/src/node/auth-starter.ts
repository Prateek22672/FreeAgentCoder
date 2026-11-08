/**
 * Sign-in for the full-stack starter, written once and tested, so no model
 * writes it from scratch again. A finance tracker built by hand reached the
 * user with sign-in that failed, then a blank dashboard; the fix took seven
 * turns. This is sign-up, sign-in, sign-out and "who am I" on the server
 * (scrypt-hashed passwords, a signed httpOnly cookie, JSON rate limits, node's
 * own crypto, nothing more to install), "Sign in with Google" that turns on
 * when GOOGLE_CLIENT_ID is set, and on the client an AuthProvider, sign-in and
 * sign-up pages, and RequireAuth for the signed-in pages.
 *
 * No backticks and no template placeholders in the files below: they are
 * written as they are.
 */

export const AUTH_SERVER_FILES: Record<string, string> = {
  'src/config.ts': String.raw`import 'dotenv/config';
import { z } from 'zod';

/** Every setting the server reads, checked once at start: a missing or wrong one stops it with a clear message. */
const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    MONGODB_URI: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined),
    CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
    // Signs the sign-in cookie. Development has its own; production must set one of 32 characters or more.
    SESSION_SECRET: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined),
    // Turns on "Sign in with Google": a Web OAuth client ID from Google Cloud Console (APIs & Services, Credentials).
    GOOGLE_CLIENT_ID: z
      .string()
      .trim()
      .optional()
      .transform((value) => value || undefined),
  })
  .refine((env) => env.NODE_ENV !== 'production' || (env.SESSION_SECRET ?? '').length >= 32, {
    path: ['SESSION_SECRET'],
    message: 'set it to 32 or more random characters in production',
  });

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment: ' + parsed.error.issues.map((issue) => issue.path.join('.') + ': ' + issue.message).join('; '));
  process.exit(1);
}

export const config = {
  ...parsed.data,
  SESSION_SECRET: parsed.data.SESSION_SECRET ?? 'development-only-session-secret-change-me',
};
`,
  'src/models/user.ts': String.raw`import mongoose from 'mongoose';
import type { PublicUser } from '../shared/api.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    // Empty for an account made with Google. Never sent to the client: select('+passwordHash') to read it.
    passwordHash: { type: String, select: false },
    googleId: { type: String, index: true, sparse: true },
  },
  { timestamps: true },
);

export const User = mongoose.model('User', userSchema);

/** What the client is told about a user: never the password hash. */
export function publicUser(user: { _id: unknown; name: string; email: string }): PublicUser {
  return { id: String(user._id), name: user.name, email: user.email };
}
`,
  'src/lib/session.ts': String.raw`import { createHmac, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { Request, Response } from 'express';
import { config } from '../config.js';

const scrypt = promisify(scryptCallback) as (password: string, salt: Buffer, keylen: number) => Promise<Buffer>;
const COOKIE = 'session';
const WEEK = 7 * 24 * 60 * 60 * 1000;

/** A password, salted and hashed with scrypt, as "salt:hash" in hex. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return salt.toString('hex') + ':' + hash.toString('hex');
}

export async function verifyPassword(password: string, stored: string | undefined | null): Promise<boolean> {
  const [salt, hash] = (stored ?? '').split(':');
  if (!salt || !hash) return false;
  const expected = Buffer.from(hash, 'hex');
  const actual = await scrypt(password, Buffer.from(salt, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const sign = (payload: string) => createHmac('sha256', config.SESSION_SECRET).update(payload).digest('base64url');

/** Signs the user in: an httpOnly cookie holding their id and when it expires, signed with SESSION_SECRET. */
export function startSession(res: Response, userId: string): void {
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: Date.now() + WEEK })).toString('base64url');
  res.cookie(COOKIE, payload + '.' + sign(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.NODE_ENV === 'production',
    maxAge: WEEK,
    path: '/',
  });
}

export function endSession(res: Response): void {
  res.clearCookie(COOKIE, { path: '/' });
}

/** The signed-in user's id, or undefined: a missing, changed or expired cookie is signed out. */
export function sessionUser(req: Request): string | undefined {
  const pair = (req.headers.cookie ?? '')
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(COOKIE + '='));
  const [payload, signature] = (pair ? decodeURIComponent(pair.slice(COOKIE.length + 1)) : '').split('.');
  if (!payload || !signature) return undefined;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return undefined;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    return data.sub && (data.exp ?? 0) > Date.now() ? data.sub : undefined;
  } catch {
    return undefined;
  }
}
`,
  'src/middleware/auth.ts': String.raw`import type { RequestHandler } from 'express';
import { sessionUser } from '../lib/session.js';
import { HttpError } from './errors.js';

/**
 * Lets only a signed-in user through, with their id in res.locals.userId. Every
 * record a user owns is read and written with it:
 *   tasks.use(requireAuth);
 *   tasks.get('/', async (_req, res) => res.json({ data: await Task.find({ owner: res.locals.userId }) } satisfies ListAnswer<Task>));
 */
export const requireAuth: RequestHandler = (req, res, next) => {
  const userId = sessionUser(req);
  if (!userId) {
    next(new HttpError(401, 'Sign in first.'));
    return;
  }
  res.locals.userId = userId;
  next();
};

/** At most max tries per address in windowMs, answered as JSON the client can show. */
export function rateLimit(max: number, windowMs: number): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      next();
      return;
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      res.status(429).json({ error: 'Too many tries. Wait a few minutes, then try again.' });
      return;
    }
    next();
  };
}
`,
  'src/routes/auth.ts': String.raw`import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { endSession, hashPassword, sessionUser, startSession, verifyPassword } from '../lib/session.js';
import { rateLimit } from '../middleware/auth.js';
import { HttpError } from '../middleware/errors.js';
import { validateBody } from '../middleware/validate.js';
import { publicUser, User } from '../models/user.js';
import type { MeAnswer, ProvidersAnswer, UserAnswer } from '../shared/api.js';

export const auth = Router();

// Enough for a person, and for testing by hand: 50 tries every 15 minutes from one address.
const tries = rateLimit(50, 15 * 60 * 1000);

const signUpBody = z.object({
  name: z.string().trim().min(1, 'Enter your name').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(8, 'Use at least 8 characters for the password').max(200),
});
const signInBody = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
});
const googleBody = z.object({ credential: z.string().min(20) });

auth.post('/signup', tries, validateBody(signUpBody), async (req, res) => {
  const { name, email, password } = req.body as z.infer<typeof signUpBody>;
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists. Sign in instead.');
  const user = await User.create({ name, email, passwordHash: await hashPassword(password) });
  startSession(res, String(user._id));
  res.status(201).json({ user: publicUser(user) } satisfies UserAnswer);
});

auth.post('/login', tries, validateBody(signInBody), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof signInBody>;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user || !(await verifyPassword(password, user.passwordHash))) throw new HttpError(401, 'Wrong email or password.');
  startSession(res, String(user._id));
  res.json({ user: publicUser(user) } satisfies UserAnswer);
});

auth.post('/logout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});

// Signed out answers { user: null } with 200: a 401 here would be an error in the console on every page load.
auth.get('/me', async (req, res) => {
  const userId = sessionUser(req);
  const user = userId ? await User.findById(userId) : null;
  res.json({ user: user ? publicUser(user) : null } satisfies MeAnswer);
});

/** Whether "Sign in with Google" is on, so the client shows Google's button only then. */
auth.get('/providers', (_req, res) => {
  res.json({ google: config.GOOGLE_CLIENT_ID ?? null } satisfies ProvidersAnswer);
});

/** "Sign in with Google": the ID token from Google's button, confirmed by Google, then the account found or made. */
auth.post('/google', tries, validateBody(googleBody), async (req, res) => {
  if (!config.GOOGLE_CLIENT_ID) throw new HttpError(501, 'Google sign-in is not set up: add GOOGLE_CLIENT_ID to server/.env.');
  const { credential } = req.body as z.infer<typeof googleBody>;
  const answer = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(credential));
  const token = (await answer.json().catch(() => ({}))) as { aud?: string; sub?: string; email?: string; email_verified?: string | boolean; name?: string };
  const verified = token.email_verified === true || token.email_verified === 'true';
  if (!answer.ok || token.aud !== config.GOOGLE_CLIENT_ID || !token.sub || !token.email || !verified) {
    throw new HttpError(401, 'Google could not confirm this sign-in. Try again.');
  }
  const email = token.email.toLowerCase();
  // Google has confirmed the address, so an account made earlier with it is the same person's.
  const user =
    (await User.findOne({ googleId: token.sub })) ??
    (await User.findOneAndUpdate({ email }, { $set: { googleId: token.sub }, $setOnInsert: { name: token.name || email.split('@')[0] } }, { new: true, upsert: true }));
  if (!user) throw new HttpError(500, 'Could not save the account. Try again.');
  startSession(res, String(user._id));
  res.json({ user: publicUser(user) } satisfies UserAnswer);
});
`,
  // Asked for an account to try the app, an agent added a route that made an admin with a fixed password, and the
  // account was gone at the next restart anyway. The local development database has one to sign in with instead.
  'src/lib/demo.ts': String.raw`import { User } from '../models/user.js';
import { hashPassword } from './session.js';

/** An account to try the app with, made only on the local development database (never when MONGODB_URI is set). */
export const DEMO_ACCOUNT = { name: 'Demo', email: 'demo@example.com', password: 'Demo-pass-123' };

export async function ensureDemoAccount(): Promise<void> {
  if (!(await User.exists({ email: DEMO_ACCOUNT.email }))) {
    await User.create({ name: DEMO_ACCOUNT.name, email: DEMO_ACCOUNT.email, passwordHash: await hashPassword(DEMO_ACCOUNT.password) });
  }
  console.log('Demo account (local development database only): ' + DEMO_ACCOUNT.email + ' / ' + DEMO_ACCOUNT.password);
}
`,
};

export const AUTH_CLIENT_FILES: Record<string, string> = {
  'src/lib/auth.ts': String.raw`import { createContext, useContext } from 'react';

import type { PublicUser } from '../shared/api';

/** The signed-in user: the server's own type, so both sides agree. */
export type User = PublicUser;

export interface Auth {
  user: User | null;
  /** True until the first check of the session has answered. */
  loading: boolean;
  signIn(email: string, password: string): Promise<void>;
  signUp(name: string, email: string, password: string): Promise<void>;
  signInWithGoogle(credential: string): Promise<void>;
  signOut(): Promise<void>;
}

export const AuthContext = createContext<Auth | null>(null);

/** Who is signed in, and how to sign in and out, on any page inside AuthProvider. */
export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside <AuthProvider>.');
  return auth;
}
`,
  'src/components/AuthProvider.tsx': String.raw`import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';
import type { MeAnswer, UserAnswer } from '../shared/api';
import { AuthContext, type User } from '../lib/auth';

/** Who is signed in, for every page: checked once on load, then kept up to date by sign-in, sign-up and sign-out. */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<MeAnswer>('/auth/me')
      .then((answer) => setUser(answer.user))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setUser((await api<UserAnswer>('/auth/login', { json: { email, password } })).user);
  }, []);
  const signUp = useCallback(async (name: string, email: string, password: string) => {
    setUser((await api<UserAnswer>('/auth/signup', { json: { name, email, password } })).user);
  }, []);
  const signInWithGoogle = useCallback(async (credential: string) => {
    setUser((await api<UserAnswer>('/auth/google', { json: { credential } })).user);
  }, []);
  const signOut = useCallback(async () => {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, loading, signIn, signUp, signInWithGoogle, signOut }), [user, loading, signIn, signUp, signInWithGoogle, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
`,
  'src/components/RequireAuth.tsx': String.raw`import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';

/** Shows its page only to a signed-in user; anyone else goes to sign in, and comes back here after. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <p className="mx-auto max-w-6xl px-5 py-24 text-ink/60" role="status">
        Loading…
      </p>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}
`,
  'src/components/GoogleButton.tsx': String.raw`import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api';
import type { ProvidersAnswer } from '../shared/api';

interface GoogleIdentity {
  accounts: {
    id: {
      initialize(options: { client_id: string; callback: (answer: { credential: string }) => void }): void;
      renderButton(element: HTMLElement, options: Record<string, unknown>): void;
    };
  };
}

const google = () => (window as unknown as { google?: GoogleIdentity }).google;

/** Google's own "Sign in with Google" button, shown only when the server has GOOGLE_CLIENT_ID. */
export function GoogleButton({ onCredential }: { onCredential: (credential: string) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(onCredential);
  const [clientId, setClientId] = useState<string | null>(null);

  useEffect(() => {
    latest.current = onCredential;
  });

  useEffect(() => {
    api<ProvidersAnswer>('/auth/providers')
      .then((answer) => setClientId(answer.google))
      .catch(() => setClientId(null));
  }, []);

  useEffect(() => {
    if (!clientId) return;
    const render = () => {
      const identity = google();
      if (!identity || !box.current) return;
      identity.accounts.id.initialize({ client_id: clientId, callback: (answer) => latest.current(answer.credential) });
      identity.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text: 'continue_with', width: 320 });
    };
    if (google()) {
      render();
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = render;
    document.head.appendChild(script);
  }, [clientId]);

  if (!clientId) return null;
  return <div ref={box} className="flex justify-center" />;
}
`,
  'src/pages/Login.tsx': String.raw`import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { GoogleButton } from '../components/GoogleButton';
import { useAuth } from '../lib/auth';

const FIELD = 'rounded-lg border border-ink/20 bg-transparent px-3 py-2 text-base focus:border-accent focus:outline-none';

/** Sign in with email and password, or Google when it is set up, then back to the page that asked for it. */
export function Login() {
  const { signIn, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const back = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (signInNow: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await signInNow();
      navigate(back, { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt(() => signIn(email, password));
  };

  return (
    <section className="mx-auto w-full max-w-sm px-5 py-20">
      <h1 className="text-3xl font-bold tracking-tight">Sign in</h1>
      <form onSubmit={submit} className="mt-8 grid gap-4" noValidate>
        <label className="grid gap-1.5 text-sm font-medium">
          Email
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={FIELD} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Password
          <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} className={FIELD} />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="rounded-lg bg-ink px-4 py-2.5 font-medium text-paper disabled:opacity-60">
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <div className="mt-4">
        <GoogleButton onCredential={(credential) => void attempt(() => signInWithGoogle(credential))} />
      </div>
      <p className="mt-6 text-sm text-ink/70">
        New here?{' '}
        <Link to="/signup" className="font-medium text-accent-text hover:underline">
          Create an account
        </Link>
      </p>
    </section>
  );
}
`,
  'src/pages/Signup.tsx': String.raw`import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { GoogleButton } from '../components/GoogleButton';
import { useAuth } from '../lib/auth';

const FIELD = 'rounded-lg border border-ink/20 bg-transparent px-3 py-2 text-base focus:border-accent focus:outline-none';

/** Create an account with a name, email and password (or Google), signed in straight after. */
export function Signup() {
  const { signUp, signInWithGoogle } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const attempt = async (create: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await create();
      navigate('/dashboard', { replace: true });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not create the account. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt(() => signUp(name, email, password));
  };

  return (
    <section className="mx-auto w-full max-w-sm px-5 py-20">
      <h1 className="text-3xl font-bold tracking-tight">Create an account</h1>
      <form onSubmit={submit} className="mt-8 grid gap-4" noValidate>
        <label className="grid gap-1.5 text-sm font-medium">
          Name
          <input name="name" autoComplete="name" required value={name} onChange={(event) => setName(event.target.value)} className={FIELD} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Email
          <input type="email" name="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} className={FIELD} />
        </label>
        <label className="grid gap-1.5 text-sm font-medium">
          Password
          <input type="password" name="password" autoComplete="new-password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} className={FIELD} />
          <span className="text-xs font-normal text-ink/60">At least 8 characters.</span>
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-600">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="rounded-lg bg-ink px-4 py-2.5 font-medium text-paper disabled:opacity-60">
          {busy ? 'Creating your account…' : 'Create account'}
        </button>
      </form>
      <div className="mt-4">
        <GoogleButton onCredential={(credential) => void attempt(() => signInWithGoogle(credential))} />
      </div>
      <p className="mt-6 text-sm text-ink/70">
        Have an account?{' '}
        <Link to="/login" className="font-medium text-accent-text hover:underline">
          Sign in
        </Link>
      </p>
    </section>
  );
}
`,
  'src/pages/Dashboard.tsx': String.raw`import { useAuth } from '../lib/auth';

/** The signed-in area, behind RequireAuth: replace it with the app's real dashboard. */
export function Dashboard() {
  const { user } = useAuth();
  return (
    <section className="mx-auto max-w-6xl px-5 py-16">
      <h1 className="text-3xl font-bold tracking-tight">Welcome, {user?.name}</h1>
      <p className="mt-2 text-ink/70">You are signed in as {user?.email}.</p>
    </section>
  );
}
`,
};

export const AUTH_MAIN_TSX = String.raw`import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { AuthProvider } from './components/AuthProvider';
import './index.css';
import './kit/kit.css';
import { router } from './router';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  </StrictMode>,
);
`;

export const AUTH_ROUTER_TSX = String.raw`import { createBrowserRouter } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { Dashboard } from './pages/Dashboard';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Signup } from './pages/Signup';

/** Every page of the app: add a route here and its component in src/pages/; wrap signed-in pages in <RequireAuth>. */
export const router = createBrowserRouter([
  {
    path: '/',
    element: <Layout />,
    children: [
      { index: true, element: <Home /> },
      { path: 'login', element: <Login /> },
      { path: 'signup', element: <Signup /> },
      {
        path: 'dashboard',
        element: (
          <RequireAuth>
            <Dashboard />
          </RequireAuth>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
`;

/** The router of a business site with accounts: the designed home page in its own frame, the account pages in the app's. */
export const AUTH_SITE_ROUTER_TSX = String.raw`import { createBrowserRouter } from 'react-router';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { SiteLayout } from './components/SiteLayout';
import { Dashboard } from './pages/Dashboard';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { NotFound } from './pages/NotFound';
import { Signup } from './pages/Signup';

/**
 * Every page of the app: the site's own pages (the home page) in SiteLayout, with its designed nav and footer, and the
 * account and signed-in pages in Layout. Add a route here and its component in src/pages/; wrap signed-in pages in
 * <RequireAuth>.
 */
export const router = createBrowserRouter([
  { element: <SiteLayout />, children: [{ path: '/', element: <Home /> }] },
  {
    element: <Layout />,
    children: [
      { path: '/login', element: <Login /> },
      { path: '/signup', element: <Signup /> },
      {
        path: '/dashboard',
        element: (
          <RequireAuth>
            <Dashboard />
          </RequireAuth>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
`;
export const AUTH_LAYOUT_TSX = String.raw`import { Link, NavLink, Outlet } from 'react-router';
import { site } from '../data/site';
import { useAuth } from '../lib/auth';

const YEAR = new Date().getFullYear();
const LINK = ({ isActive }: { isActive: boolean }) => (isActive ? 'text-accent-text' : 'text-ink/70 hover:text-ink');

/** The frame every page shares: a header with the navigation and the account links, the page, the footer. */
export function Layout() {
  const { user, signOut } = useAuth();
  return (
    <div className="flex min-h-svh flex-col">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <header className="border-b border-ink/10">
        <nav aria-label="Main" className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
          <Link to="/" className="font-semibold">
            {site.name}
          </Link>
          <ul className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {site.nav.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end className={LINK}>
                  {item.label}
                </NavLink>
              </li>
            ))}
            {user ? (
              <>
                <li>
                  <NavLink to="/dashboard" className={LINK}>
                    Dashboard
                  </NavLink>
                </li>
                <li>
                  <button type="button" onClick={() => void signOut()} className="text-ink/70 hover:text-ink">
                    Sign out
                  </button>
                </li>
              </>
            ) : (
              <>
                <li>
                  <NavLink to="/login" className={LINK}>
                    Sign in
                  </NavLink>
                </li>
                <li>
                  <Link to="/signup" className="rounded-lg bg-ink px-3 py-1.5 font-medium text-paper">
                    Create account
                  </Link>
                </li>
              </>
            )}
          </ul>
        </nav>
      </header>
      <main id="main" className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-ink/10 px-5 py-8 text-center text-sm text-ink/60">
        © {YEAR} {site.name}
      </footer>
    </div>
  );
}
`;

/** What the model is told about sign-in in a new full-stack project. */
export const AUTH_NEXT = [
  'Sign-in is done and tested; build on it, never write it again: POST /api/auth/signup, /api/auth/login and /api/auth/logout, GET /api/auth/me (server/src/routes/auth.ts, the User model in server/src/models/user.ts, passwords hashed with scrypt, a signed httpOnly cookie, 50 tries per 15 minutes answered as JSON). On the client, useAuth() from client/src/lib/auth.ts gives user, signIn, signUp and signOut; client/src/pages/Login.tsx and Signup.tsx are the forms; wrap every signed-in page in <RequireAuth> in client/src/router.tsx (Dashboard is the starter one).',
  "Every record a user owns: mount its router with router.use(requireAuth) (server/src/middleware/auth.ts) and read and write it with owner: res.locals.userId, so each user sees only their own. Give each record and each answer a type in server/src/shared/api.ts (the client imports them from client/src/shared/api.ts, which passes them on): a route ends res.json({ data: items } satisfies ListAnswer<Item>) and its caller reads (await api<ListAnswer<Item>>('/items')).data, as the sign-in routes and AuthProvider do. Then a page that reads an answer the wrong way does not build, instead of crashing after sign-in.",
  '"Sign in with Google" turns on by itself once server/.env has GOOGLE_CLIENT_ID (a Web OAuth client from Google Cloud Console, APIs & Services, Credentials, with http://localhost:5173 under Authorized JavaScript origins). Only the user can make that client: tell them these steps when they ask for Google sign-in; the code is already there.',
  'Before finishing, leave the app running (the root npm run dev): FreeAgentCoder signs up a test account and signs in through the form to check the signed-in pages.',
].join('\n');
