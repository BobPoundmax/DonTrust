export const DealStatus = {
  DRAFT: 'draft',
  AWAITING_CUSTOMER_DEPOSIT: 'awaiting_customer_deposit',
  AWAITING_EXECUTOR: 'awaiting_executor',
  AWAITING_EXECUTOR_DEPOSIT: 'awaiting_executor_deposit',
  ACTIVE: 'active',
  AWAITING_ACCEPTANCE: 'awaiting_acceptance',
  RENEGOTIATION: 'renegotiation',
  GRACE_PERIOD: 'grace_period',
  DISPUTED: 'disputed',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
} as const;

export type DealStatus = (typeof DealStatus)[keyof typeof DealStatus];

export const Currency = {
  TON: 'TON',
  USDT: 'USDT',
} as const;

export type Currency = (typeof Currency)[keyof typeof Currency];

export const MockTxType = {
  CUSTOMER_ESCROW: 'customer_escrow',
  EXECUTOR_DEPOSIT: 'executor_deposit',
  RELEASE_FULL: 'release_full',
  RELEASE_PARTIAL: 'release_partial',
  AUTO_RELEASE: 'auto_release',
  REFUND: 'refund',
} as const;

export type MockTxType = (typeof MockTxType)[keyof typeof MockTxType];

export const DEFAULT_DEPOSIT_PERCENT = 1;

export interface UserDto {
  id: string;
  telegramId: string;
  username: string | null;
  firstName: string | null;
  walletAddress: string | null;
}

export interface DealDto {
  id: string;
  status: DealStatus;
  title: string;
  description: string;
  amount: string;
  agreedAmount: string | null;
  currency: Currency;
  deadline: string;
  depositPercent: number;
  executorUsername: string;
  customerId: string;
  executorId: string | null;
  resultNote: string | null;
  resultUrl: string | null;
  createdAt: string;
  updatedAt: string;
  customer?: UserDto;
  executor?: UserDto | null;
}

export interface MessageDto {
  id: string;
  dealId: string;
  senderId: string;
  body: string;
  createdAt: string;
  sender?: UserDto;
}

export interface DisputeDto {
  id: string;
  dealId: string;
  initiatorId: string;
  sliderPercent: number;
  reason: string | null;
  mockAiResult: MockAiResult | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface MockAiResult {
  unanimous: boolean;
  refundPercent: number;
  summary: string;
  arbiters: { name: string; refundPercent: number }[];
}

export interface AuthResponse {
  token: string;
  user: UserDto;
}

export interface CreateDealRequest {
  title: string;
  description: string;
  amount: string;
  currency: Currency;
  deadline: string;
  executorUsername: string;
}

export interface AcceptanceRequest {
  type: 'full' | 'partial';
  amount?: string;
}

export interface OpenDisputeRequest {
  sliderPercent: number;
  reason?: string;
}

export interface MockTransactionDto {
  id: string;
  dealId: string;
  type: MockTxType;
  mockTxHash: string;
  walletAddress: string;
  amount: string | null;
  createdAt: string;
}
