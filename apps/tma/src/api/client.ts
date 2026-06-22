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
  authTelegram: (initData: string) =>
    request<{ token: string; user: import('@dontrust/shared').UserDto }>(
      '/auth/telegram',
      { method: 'POST', body: JSON.stringify({ initData }) },
    ),

  getMe: (token: string) =>
    request<import('@dontrust/shared').UserDto>('/me', { token }),

  patchMe: (token: string, walletAddress: string | null) =>
    request<import('@dontrust/shared').UserDto>('/me', {
      method: 'PATCH',
      token,
      body: JSON.stringify({ walletAddress }),
    }),

  listDeals: (token: string, open?: boolean) =>
    request<import('@dontrust/shared').DealDto[]>(
      `/deals${open ? '?open=true' : ''}`,
      { token },
    ),

  createDeal: (token: string, body: import('@dontrust/shared').CreateDealRequest) =>
    request<import('@dontrust/shared').DealDto>('/deals', {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),

  getDeal: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}`, { token }),

  customerDeposit: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/deposits/customer`, {
      method: 'POST',
      token,
    }),

  acceptDeal: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/accept`, {
      method: 'POST',
      token,
    }),

  executorDeposit: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/deposits/executor`, {
      method: 'POST',
      token,
    }),

  cancelDeal: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/cancel`, {
      method: 'POST',
      token,
    }),

  listMessages: (token: string, id: string) =>
    request<import('@dontrust/shared').MessageDto[]>(`/deals/${id}/messages`, {
      token,
    }),

  postMessage: (token: string, id: string, body: string) =>
    request<import('@dontrust/shared').MessageDto>(`/deals/${id}/messages`, {
      method: 'POST',
      token,
      body: JSON.stringify({ body }),
    }),

  uploadResult: (token: string, id: string, note: string, url?: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/result`, {
      method: 'POST',
      token,
      body: JSON.stringify({ note, url }),
    }),

  acceptance: (
    token: string,
    id: string,
    body: import('@dontrust/shared').AcceptanceRequest,
  ) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/acceptance`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),

  agreeRenegotiation: (token: string, id: string) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/renegotiation/agree`, {
      method: 'POST',
      token,
    }),

  openDispute: (
    token: string,
    id: string,
    body: import('@dontrust/shared').OpenDisputeRequest,
  ) =>
    request<import('@dontrust/shared').DealDto>(`/deals/${id}/dispute`, {
      method: 'POST',
      token,
      body: JSON.stringify(body),
    }),

  getDispute: (token: string, id: string) =>
    request<import('@dontrust/shared').DisputeDto>(`/deals/${id}/dispute`, {
      token,
    }),

  mockResolveDispute: (token: string, id: string) =>
    request<{ deal: import('@dontrust/shared').DealDto; dispute: import('@dontrust/shared').DisputeDto }>(
      `/deals/${id}/dispute/mock-resolve`,
      { method: 'POST', token },
    ),

  acceptAiDispute: (token: string, id: string) =>
    request<{ deal: import('@dontrust/shared').DealDto; dispute: import('@dontrust/shared').DisputeDto }>(
      `/deals/${id}/dispute/accept-ai`,
      { method: 'POST', token },
    ),

  appealDispute: (token: string, id: string, reason?: string) =>
    request<{ deal: import('@dontrust/shared').DealDto; dispute: import('@dontrust/shared').DisputeDto }>(
      `/deals/${id}/dispute/appeal`,
      {
        method: 'POST',
        token,
        body: JSON.stringify({ reason }),
      },
    ),

  listInvites: (token: string) =>
    request<import('@dontrust/shared').DealDto[]>('/invites', { token }),

  listHistory: (token: string) =>
    request<import('@dontrust/shared').DealDto[]>('/history', { token }),
};
