import { Link } from 'react-router-dom';
import { Button } from '@telegram-apps/telegram-ui';

export function NavLinks() {
  return (
    <div className="nav-row">
      <Link to="/">
        <Button size="s" mode="bezeled">
          Dashboard
        </Button>
      </Link>
      <Link to="/deals/new">
        <Button size="s" mode="bezeled">
          Create
        </Button>
      </Link>
      <Link to="/invites">
        <Button size="s" mode="bezeled">
          Invites
        </Button>
      </Link>
      <Link to="/history">
        <Button size="s" mode="bezeled">
          History
        </Button>
      </Link>
    </div>
  );
}

export function statusLabel(status: string): string {
  return status.replace(/_/g, ' ');
}
