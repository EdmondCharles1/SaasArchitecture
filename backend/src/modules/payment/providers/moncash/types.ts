/**
 * MonCash Payment Provider Types
 * Defines interfaces and types for MonCash integration
 */

/**
 * MonCash payment data stored in payment session
 */
export interface MonCashPaymentData {
  referenceId?: string
  transactionId?: string
  customerPhoneNumber?: string
  description?: string
  returnUrl?: string
  notificationUrl?: string
  metadata?: Record<string, any>
}

/**
 * MonCash configuration for provider
 */
export interface MonCashConfig {
  environment?: "sandbox" | "production"
  clientId?: string
  clientSecret?: string
  redirectUrl?: string
  encryptionKey?: string
}

/**
 * MonCash webhook payload structure
 */
export interface MonCashWebhookPayload {
  transactionId: string
  referenceId?: string
  status: MonCashStatus
  amount: number
  currency: string
  timestamp: string
  signature?: string
  metadata?: Record<string, any>
}

/**
 * MonCash transaction status enum
 */
export enum MonCashStatus {
  PENDING = "pending",
  COMPLETED = "completed",
  FAILED = "failed",
  CANCELLED = "cancelled",
  REFUNDED = "refunded",
}

/**
 * MonCash API token response
 */
export interface MonCashTokenResponse {
  access_token: string
  token_type: string
  expires_in: number
  scope: string
}

/**
 * MonCash transaction creation response
 */
export interface MonCashTransactionResponse {
  transactionId: string
  referenceId: string
  status: string
  amount: number
  currency: string
  createdAt: string
  expiresAt: string
  paymentUrl?: string
}

/**
 * MonCash transaction status response
 */
export interface MonCashStatusResponse {
  transactionId: string
  referenceId: string
  status: string
  amount: number
  currency: string
  completedAt?: string
  failureReason?: string
}

/**
 * MonCash refund response
 */
export interface MonCashRefundResponse {
  refundId: string
  transactionId: string
  amount: number
  status: string
  createdAt: string
}

/**
 * MonCash API error response
 */
export interface MonCashErrorResponse {
  error: string
  error_description: string
  details?: Record<string, any>
}
