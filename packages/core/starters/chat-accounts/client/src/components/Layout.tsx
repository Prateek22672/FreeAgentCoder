import { Link, Outlet } from 'react-router';
import { site } from '../data/site';
import { useAuth } from '../lib/auth';

/** The frame every page shares: a slim header with who is signed in, and the page filling the rest. */
export function Layout() {
  const { user, signOut } = useAuth();
  return (
    <div className="flex h-svh flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-ink/10 px-4 py-3">
        <Link to="/" className="font-heading text-lg font-semibold">
          {site.name}
        </Link>
        {user ? (
          <div className="flex items-center gap-4 text-sm">
            <span className="hidden text-ink/60 sm:inline">{user.name}</span>
            <button type="button" onClick={() => void signOut()} className="text-ink/70 hover:text-ink">
              Sign out
            </button>
          </div>
        ) : (
          <nav aria-label="Account" className="flex items-center gap-4 text-sm">
            <Link to="/login" className="text-ink/70 hover:text-ink">
              Sign in
            </Link>
            <Link to="/signup" className="rounded-lg bg-accent px-3 py-1.5 font-medium text-on-accent">
              Create account
            </Link>
          </nav>
        )}
      </header>
      <main id="main" className="min-h-0 flex-1 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
}
