import { useState } from 'react';
import { DESK } from './config.js';
import { Icon } from './icons.jsx';
import { signIn } from './saved.js';
import './desk.css';

/**
 * The first screen of a desk with accounts: the app's name and what it keeps on a band in the design's own colours,
 * and the form to sign in or make an account beside it (above it on a phone). Signed in, the page reloads into the desk.
 */
export default function SignIn({ problem = '' }) {
  const [making, setMaking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(problem);

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    const said = await signIn({ name: making ? String(form.get('name') ?? '') : undefined, email: String(form.get('email') ?? ''), password: String(form.get('password') ?? '') });
    if (said) {
      setError(said);
      setBusy(false);
    }
  }

  return (
    <div className="desk-sign">
      <section className="desk-sign-band">
        <div className="brand">
          <Icon name={DESK.icon ?? 'store'} size={22} />
          <span>{DESK.name}</span>
        </div>
        <div className="desk-sign-words">
          <h1>{DESK.about || DESK.name}</h1>
          <p>{making ? `Make an account to start your ${DESK.name} desk.` : `Sign in to open ${DESK.name}.`}</p>
          <ul>
            <li>
              <Icon name="check" /> Saved to your account, on every computer and phone
            </li>
            <li>
              <Icon name="check" /> Only you see what you keep
            </li>
          </ul>
        </div>
      </section>
      <main className="desk-sign-side">
        <form className="card desk-sign-form" onSubmit={submit}>
          <h2>{making ? 'Create an account' : 'Sign in'}</h2>
          {making ? (
            <label>
              Your name
              <input name="name" autoComplete="name" required maxLength={80} />
            </label>
          ) : null}
          <label>
            Email
            <input name="email" type="email" autoComplete="email" required />
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete={making ? 'new-password' : 'current-password'} required minLength={making ? 8 : 1} />
          </label>
          {error ? (
            <p className="desk-problem" role="alert">
              {error}
            </p>
          ) : null}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? 'One moment…' : making ? 'Create account' : 'Sign in'}
          </button>
          <p className="muted">
            {making ? 'Have an account? ' : 'New here? '}
            <button
              type="button"
              className="desk-link"
              onClick={() => {
                setMaking(!making);
                setError('');
              }}
            >
              {making ? 'Sign in instead' : 'Create an account'}
            </button>
          </p>
        </form>
        {import.meta.env?.DEV && !making ? (
          <p className="muted desk-sign-demo">
            On this computer the app has a demo account: demo@example.com, password Demo-pass-123.
          </p>
        ) : null}
      </main>
    </div>
  );
}
