import type { DealDto } from '@dontrust/shared';
import { InviteDeepLink } from './InviteDeepLink';
import { resolveInviteLink } from '../lib/inviteLinks';

interface DealInvitePanelProps {
  deal: DealDto;
}

export function DealInvitePanel({ deal }: DealInvitePanelProps) {
  const inviteLink = resolveInviteLink(deal);

  return (
    <>
      <p>
        @{deal.executorUsername} hasn&apos;t started Don Trust yet. Share this link — they tap
        Start, then accept the deal in Invites.
      </p>
      {inviteLink ? (
        <InviteDeepLink url={inviteLink} label="Invite link" />
      ) : (
        <p className="hint-text">Invite link is temporarily unavailable. Try again later.</p>
      )}
    </>
  );
}
