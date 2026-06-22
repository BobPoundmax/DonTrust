import { NavLink } from 'react-router-dom';
import { statusLabel } from '../lib/statusLabels';

export { statusLabel };

const tabs = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/deals/new', label: 'Create', end: false },
  { to: '/invites', label: 'Invites', end: false },
  { to: '/history', label: 'History', end: false },
] as const;

export function NavLinks() {
  return (
    <nav className="main-nav" aria-label="Main navigation">
      {tabs.map(({ to, label, end }) => (
        <NavLink
          key={to}
          to={to}
          end={end}
          className={({ isActive }) => `main-nav-tab${isActive ? ' active' : ''}`}
        >
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
