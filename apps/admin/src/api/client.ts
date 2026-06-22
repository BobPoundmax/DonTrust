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

  patchSettings: (token: string, depositPercent: number) =>
    request<import('@dontrust/shared').PlatformSettingsDto>('/admin/settings', {
      method: 'PATCH',
      token,
      body: JSON.stringify({ depositPercent }),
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
};
