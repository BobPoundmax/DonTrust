import { Link } from 'react-router-dom';
import { DealStatus } from '@dontrust/shared';
import { Cell, Section } from '@telegram-apps/telegram-ui';
import type { DealDto } from '@dontrust/shared';
import {
  canAccessAcceptance,
  canAccessChat,
  canAccessDeliver,
  canAccessDeposit,
  canAccessDispute,
  isTerminalStatus,
} from '../lib/dealRoutes';

interface DealActionCellsProps {
  deal: DealDto;
  userId: string | undefined;
}

export function DealActionCells({ deal, userId }: DealActionCellsProps) {
  if (isTerminalStatus(deal)) {
    return null;
  }

  const isRenegotiation = deal.status === DealStatus.RENEGOTIATION;

  const actions: { to: string; label: string; subtitle: string; secondary?: boolean }[] = [];

  if (canAccessDeposit(deal, userId)) {
    actions.push({
      to: 'deposit',
      label:
        deal.status === DealStatus.DRAFT || deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT
          ? 'Lock escrow'
          : 'Lock deposit',
      subtitle:
        deal.status === DealStatus.DRAFT
          ? 'After you agree on terms'
          : deal.status === DealStatus.AWAITING_CUSTOMER_DEPOSIT
            ? 'Customer escrow'
            : 'Executor deposit',
    });
  }
  if (canAccessChat(deal) && !isRenegotiation) {
    actions.push({ to: 'chat', label: 'Chat', subtitle: 'Messages and files' });
  }
  if (canAccessDeliver(deal, userId)) {
    actions.push({ to: 'deliver', label: 'Deliver result', subtitle: 'Submit work for acceptance' });
  }
  if (canAccessAcceptance(deal, userId) && !isRenegotiation) {
    actions.push({ to: 'acceptance', label: 'Acceptance', subtitle: 'Review and payment' });
  }
  if (canAccessDispute(deal)) {
    actions.push({ to: 'dispute', label: 'Dispute', subtitle: 'View dispute and AI decision' });
  }

  const showChatSection = isRenegotiation && canAccessChat(deal);
  const hasActions = actions.length > 0;

  if (!showChatSection && !hasActions) {
    return null;
  }

  return (
    <>
      {showChatSection && (
        <Section header="Chat">
          <div className="list-section">
            <Link to={`/deals/${deal.id}/chat`} className="action-cell-secondary">
              <Cell subtitle="Messages and files">Chat</Cell>
            </Link>
          </div>
        </Section>
      )}
      {hasActions && (
        <Section header="Actions">
          <div className="list-section">
            {actions.map((action) => (
              <Link key={action.to} to={`/deals/${deal.id}/${action.to}`}>
                <Cell subtitle={action.subtitle}>{action.label}</Cell>
              </Link>
            ))}
          </div>
        </Section>
      )}
    </>
  );
}
