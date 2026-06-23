import { buildBotInviteLink, type DealDto } from '@dontrust/shared';

const botUsername = import.meta.env.VITE_TELEGRAM_BOT_USERNAME ?? '';

export function resolveInviteLink(deal: DealDto): string | null {
  return deal.botStartLink ?? buildBotInviteLink(botUsername, deal.id);
}
