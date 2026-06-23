function normalizeBotUsername(botUsername: string): string {
  return botUsername.replace(/^@/, '').trim();
}

function normalizeTmaAppShortName(shortName?: string): string {
  return (shortName ?? '').replace(/^\//, '').trim();
}

function tmaBaseUrl(botUsername: string, tmaAppShortName?: string): string | null {
  const username = normalizeBotUsername(botUsername);
  if (!username) return null;

  const shortName = normalizeTmaAppShortName(tmaAppShortName);
  return shortName
    ? `https://t.me/${username}/${shortName}`
    : `https://t.me/${username}`;
}

/** Bot /start link for inviting an executor who has not started the bot yet. */
export function buildBotInviteLink(botUsername: string, dealId: string): string | null {
  const username = normalizeBotUsername(botUsername);
  if (!username) return null;
  return `https://t.me/${username}?start=inv_${dealId}`;
}

/** Mini App startapp link that opens a specific deal. */
export function buildDealStartAppLink(
  botUsername: string,
  dealId: string,
  tmaAppShortName?: string,
): string | null {
  const base = tmaBaseUrl(botUsername, tmaAppShortName);
  if (!base) return null;
  return `${base}?startapp=deal_${dealId}`;
}
