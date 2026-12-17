import { Icon } from './icons.jsx';
import { account, signOut } from './saved.js';

const initials = (name) =>
  String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('');

/** Who is signed in and Sign out, at the foot of the side menu (a tab on a phone). Nothing in a desk kept in the browser. */
export function Account() {
  const user = account();
  if (!user) return null;
  return (
    <div className="desk-account">
      <span className="desk-account-mark" aria-hidden="true">
        {initials(user.name)}
      </span>
      <span className="desk-account-who" title={user.email}>
        <strong>{user.name}</strong>
        <small>{user.email}</small>
      </span>
      <button type="button" className="desk-account-out" onClick={signOut} title="Sign out">
        <Icon name="out" />
        <span>Sign out</span>
      </button>
    </div>
  );
}
