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
export const DEFAULT_GRACE_PERIOD_DAYS = 7;
export const MAX_GRACE_PERIOD_DAYS = 30;

export const DisputeStatus = {
  AI_PENDING: 'ai_pending',
  ADMIN_PENDING: 'admin_pending',
  RESOLVED: 'resolved',
} as const;

export type DisputeStatus = (typeof DisputeStatus)[keyof typeof DisputeStatus];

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
  gracePeriodDays: number;
  graceStartedAt: string | null;
  escrowContractAddress: string | null;
  /** Vault deal id used on-chain (uint64 decimal string). */
  onChainDealId?: string | null;
  /** True when escrow contract is active on chain (on-chain mode only). */
  escrowOnChainReady?: boolean;
  executorUsername: string;
  customerId: string;
  executorId: string | null;
  resultNote: string | null;
  resultUrl: string | null;
  createdAt: string;
  updatedAt: string;
  /** Pre-active: both deposits must be locked by this time or offer is cancelled. */
  depositDeadlineAt?: string | null;
  /** On-chain executor wallet (for deposit validation UI). */
  expectedExecutorWallet?: string | null;
  customer?: UserDto;
  executor?: UserDto | null;
  /** Set when status is awaiting_executor */
  executorRegistered?: boolean;
  /** Deeplink for executor who has not started the bot yet (Mini App startapp) */
  inviteLink?: string | null;
  /** Bot /start link for executor who has not started the bot yet */
  botStartLink?: string | null;
  /** max(backendDeadline, onChainDeadline) + grace — settlement window end */
  settlementDeadlineAt?: string | null;
  /** On-chain work deadline from EscrowVault (after ExtendDeadline) */
  onChainDeadline?: string | null;
  /** Customer requested to hold remainder; blocks ClaimRemaining on-chain */
  remainderRequested?: boolean;
  /** Remaining escrow in chain units (nanoTON or jetton base units) */
  vaultBalanceNano?: string | null;
}

export interface MessageDto {
  id: string;
  dealId: string;
  senderId: string;
  body: string | null;
  attachmentType: MessageAttachmentType | null;
  attachmentName: string | null;
  attachmentMimeType: string | null;
  hasAttachment: boolean;
  editedAt: string | null;
  deletedAt: string | null;
  createdAt: string;
  sender?: UserDto;
}

export const MessageAttachmentType = {
  PHOTO: 'photo',
  DOCUMENT: 'document',
} as const;

export type MessageAttachmentType =
  (typeof MessageAttachmentType)[keyof typeof MessageAttachmentType];

export interface DisputeEvidenceDto {
  id: string;
  disputeId: string;
  uploadedById: string;
  type: 'file' | 'link';
  url: string | null;
  name: string | null;
  hasFile: boolean;
  createdAt: string;
}

export interface DisputeDto {
  id: string;
  dealId: string;
  initiatorId: string;
  sliderPercent: number;
  reason: string | null;
  status: DisputeStatus;
  appealReason: string | null;
  mockAiResult: MockAiResult | null;
  aiReviewDelayed: boolean;
  adminRefundPercent: number | null;
  adminResolvedAt: string | null;
  adminResolvedById: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface PlatformSettingsDto {
  depositPercent: number;
  gracePeriodDays: number;
}

export interface DepositConfirmRequest {
  txHash?: string;
}

export interface AdminAiStuckDisputeItem {
  dealId: string;
  dealTitle: string;
  dealAmount: string;
  dealCurrency: string;
  aiProviderErrorAt: string;
  aiProviderErrorDetail: string | null;
  createdAt: string;
}

export interface AdminDisputeListItem {
  dealId: string;
  dealTitle: string;
  dealAmount: string;
  dealCurrency: string;
  sliderPercent: number;
  appealReason: string | null;
  status: DisputeStatus;
  createdAt: string;
  customerUsername: string | null;
  executorUsername: string | null;
}

export interface AdminDisputeDetailDto {
  deal: DealDto;
  dispute: DisputeDto;
  messages: MessageDto[];
  transactions: MockTransactionDto[];
  evidence: DisputeEvidenceDto[];
  aiProviderErrorDetail: string | null;
}

export interface AdminResolveDisputeRequest {
  refundPercent: number;
}

export interface AppealDisputeRequest {
  reason?: string;
}

export type AiConfidence = 'high' | 'medium' | 'low';

export interface AiArbiterVerdict {
  name: string;
  refundPercent: number;
  confidence?: AiConfidence;
  tooComplex?: boolean;
  reasoning?: string;
  model?: string;
}

/** Stored in disputes.mock_ai_result — name kept for DB compatibility */
export interface MockAiResult {
  unanimous: boolean;
  refundPercent: number;
  summary: string;
  tier?: import('./ai-models.js').ArbitrationTier;
  escalatedReason?: string;
  arbiters: AiArbiterVerdict[];
}

export interface AiSettingsDto {
  tierCompactMax: number;
  tierStandardMax: number;
  unanimousTolerancePercent: number;
  summaryModel: string;
  summaryPrompt: string;
  moderationModel: string;
  moderationPrompt: string;
  deadlineModel: string;
  deadlinePrompt: string;
  arbiterSystemPrompt: string;
  arbiterModels: import('./ai-models.js').TierArbiterModels;
  updatedAt: string;
}

export interface AiProviderStatusDto {
  configured: boolean;
  healthy: boolean;
  lastCheckedAt: string | null;
  lastError: string | null;
}

export interface UpdateAiSettingsRequest {
  tierCompactMax?: number;
  tierStandardMax?: number;
  unanimousTolerancePercent?: number;
  summaryModel?: string;
  summaryPrompt?: string;
  moderationModel?: string;
  moderationPrompt?: string;
  deadlineModel?: string;
  deadlinePrompt?: string;
  arbiterSystemPrompt?: string;
  arbiterModels?: import('./ai-models.js').TierArbiterModels;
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

export interface UpdateOfferRequest {
  title?: string;
  description?: string;
  amount?: string;
  deadline?: string;
  executorUsername?: string;
}

export interface AcceptanceRequest {
  type: 'full' | 'partial';
  amount?: string;
}

export interface OpenDisputeRequest {
  sliderPercent: number;
  reason?: string;
}

export interface AddDisputeEvidenceRequest {
  type: 'file' | 'link';
  url?: string;
  name?: string;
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
