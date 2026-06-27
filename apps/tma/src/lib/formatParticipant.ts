export function formatParticipant(
  user?: { username?: string | null; firstName?: string | null } | null,
): string {
  if (user?.username) return `@${user.username}`;
  if (user?.firstName) return user.firstName;
  return '—';
}

export function formatExecutorLabel(deal: {
  executor?: { username?: string | null; firstName?: string | null } | null;
  executorUsername: string;
}): string {
  if (deal.executor) {
    const label = formatParticipant(deal.executor);
    if (label !== '—') return label;
  }
  return deal.executorUsername ? `@${deal.executorUsername}` : '—';
}
