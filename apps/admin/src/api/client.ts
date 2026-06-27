const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3001';

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(
  path: string,
  options: RequestInit & { token?: string | null } = {},
): Promise<T> {
  const { token, ...init } = options;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(init.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_URL}${path}`, { ...init, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new ApiError(body.error ?? res.statusText, res.status);
  }
  return res.json() as Promise<T>;
}

export const api = {
  authTelegramAdmin: (initData: string) =>
    request<{ token: string; user: import('@dontrust/shared').UserDto }>(
      '/auth/telegram-admin',
      { method: 'POST', body: JSON.stringify({ initData }) },
    ),

  getSettings: (token: string) =>
    request<import('@dontrust/shared').PlatformSettingsDto>('/admin/settings', { token }),

  patchSettings: (token: string, depositPercent: number, gracePeriodDays: number) =>
    request<import('@dontrust/shared').PlatformSettingsDto>('/admin/settings', {
      method: 'PATCH',
      token,
      body: JSON.stringify({ depositPercent, gracePeriodDays }),
    }),

  listDisputes: (token: string) =>
    request<import('@dontrust/shared').AdminDisputeListItem[]>('/admin/disputes', { token }),

  getDispute: (token: string, dealId: string) =>
    request<import('@dontrust/shared').AdminDisputeDetailDto>(
      `/admin/disputes/${dealId}`,
      { token },
    ),

  resolveDispute: (token: string, dealId: string, refundPercent: number) =>
    request<{ deal: import('@dontrust/shared').DealDto; dispute: import('@dontrust/shared').DisputeDto }>(
      `/admin/disputes/${dealId}/resolve`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ refundPercent }),
      },
    ),

  getAiSettings: (token: string) =>
    request<{
      settings: import('@dontrust/shared').AiSettingsDto;
      curatedModels: import('@dontrust/shared').CuratedModelOption[];
    }>('/admin/ai-settings', { token }),

  patchAiSettings: (token: string, body: import('@dontrust/shared').UpdateAiSettingsRequest) =>
    request<{
      settings: import('@dontrust/shared').AiSettingsDto;
      curatedModels: import('@dontrust/shared').CuratedModelOption[];
    }>('/admin/ai-settings', { method: 'PATCH', token, body: JSON.stringify(body) }),

  getAiStatus: (token: string) =>
    request<import('@dontrust/shared').AiProviderStatusDto>('/admin/ai-status', { token }),

  listAiStuckDisputes: (token: string) =>
    request<import('@dontrust/shared').AdminAiStuckDisputeItem[]>('/admin/disputes-ai-stuck', { token }),

  retryAiDispute: (token: string, dealId: string) =>
    request<{ ok: boolean }>(`/admin/disputes/${dealId}/retry-ai`, { method: 'POST', token }),
};
