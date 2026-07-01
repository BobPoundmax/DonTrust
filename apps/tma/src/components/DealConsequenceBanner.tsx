import { DealStatus } from '@dontrust/shared';
import {
  atomicToBigInt,
  formatAtomicAmount,
  getDeadlineState,
  getSettlementDeadline,
  type DealSettlementProps,
} from '../lib/dealSettlement';

type DealConsequenceBannerProps = DealSettlementProps;

function consequenceForCustomer(
  props: DealConsequenceBannerProps,
  settlementPassed: boolean,
): string {
  if (props.remainderRequested) {
    return 'If you do nothing, your remainder request keeps Claim payment blocked. Resolve it by paying, cancelling the request, or moving to dispute.';
  }

  if (props.status === DealStatus.GRACE_PERIOD) {
    return settlementPassed
      ? 'If you do nothing, the executor can Claim payment now because the settlement deadline has passed.'
      : 'If you do nothing before the settlement deadline, the executor can Claim payment for the remaining vault balance.';
  }

  if (props.status === DealStatus.AWAITING_ACCEPTANCE) {
    return 'If you do nothing, the unpaid balance moves toward settlement. Review the result, pay, request the remainder, or open a dispute before Claim payment becomes available.';
  }

  if (props.status === DealStatus.RENEGOTIATION) {
    return 'If you do nothing, the executor keeps the choice to accept your lower payment proposal or open a dispute.';
  }

  if (props.status === DealStatus.ACTIVE) {
    return 'If you do nothing, work continues until the deadline. After delivery, any unpaid balance enters the settlement window.';
  }

  return 'If you do nothing, no settlement action is required yet. Keep the deadline visible and use chat if terms change.';
}

function consequenceForExecutor(
  props: DealConsequenceBannerProps,
  settlementPassed: boolean,
): string {
  if (props.remainderRequested) {
    return 'If you do nothing, Claim payment stays blocked by the customer remainder request until it is cancelled, paid, or resolved in dispute.';
  }

  if (props.status === DealStatus.GRACE_PERIOD) {
    return settlementPassed
      ? 'If the customer does nothing, you can Claim payment now for the remaining vault balance.'
      : 'If the customer does nothing until the settlement deadline, you can Claim payment for the remaining vault balance.';
  }

  if (props.status === DealStatus.AWAITING_ACCEPTANCE) {
    return 'If the customer does nothing, wait through the settlement window. Claim payment becomes available only if there is no remainder request or dispute.';
  }

  if (props.status === DealStatus.RENEGOTIATION) {
    return 'If you do nothing, the lower payment proposal remains pending. Accept it or dispute the amount when ready.';
  }

  if (props.status === DealStatus.ACTIVE) {
    return 'If you do nothing, the customer waits for delivery. Submit the result before the work deadline to start acceptance and settlement.';
  }

  return 'If you do nothing, no settlement action is available yet. Watch the work deadline and keep evidence in chat.';
}

export function DealConsequenceBanner(props: DealConsequenceBannerProps) {
  if (props.status === DealStatus.COMPLETED || props.status === DealStatus.CANCELLED) {
    return null;
  }

  const vaultBalance = atomicToBigInt(props.vaultBalanceNano);
  const vaultBalanceLabel = formatAtomicAmount(props.vaultBalanceNano, props.currency);

  if (vaultBalance !== null && vaultBalance <= 0n) {
    return (
      <p className="deal-warning-banner deal-warning-banner--info">
        If you do nothing, there is no remaining vault balance to settle.
      </p>
    );
  }

  if (props.status === DealStatus.DISPUTED) {
    return (
      <p className="deal-warning-banner deal-warning-banner--info">
        If you do nothing, settlement waits for the dispute outcome. A peaceful full payment can still close the deal.
      </p>
    );
  }

  const settlementDeadline = getSettlementDeadline(
    props.deadline,
    props.gracePeriodDays,
    props.onChainDeadline,
    props.settlementDeadlineAt,
  );
  const settlementState = getDeadlineState(settlementDeadline, Date.now());
  const consequence =
    props.role === 'customer'
      ? consequenceForCustomer(props, settlementState.overdue)
      : consequenceForExecutor(props, settlementState.overdue);

  return (
    <p className="deal-warning-banner deal-warning-banner--info">
      {consequence}
      {vaultBalanceLabel ? ` Remaining vault balance: ${vaultBalanceLabel}.` : ''}
    </p>
  );
}
