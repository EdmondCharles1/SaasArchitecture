import {
  MonCashConfig,
  MonCashTokenResponse,
  MonCashTransactionResponse,
  MonCashStatusResponse,
  MonCashRefundResponse,
  MonCashErrorResponse,
} from "./types"

/**
 * MonCash API Client
 * Handles all HTTP requests to MonCash payment service
 * Supports both sandbox and production environments
 */
export class MonCashClient {
  private config: MonCashConfig
  private accessToken?: string
  private tokenExpiresAt?: number
  private readonly sandboxBaseUrl = "https://sandbox.moncash.io/api/v1"
  private readonly productionBaseUrl = "https://api.moncash.io/v1"

  constructor(config: MonCashConfig) {
    this.config = config
  }

  /**
   * Get the appropriate base URL based on environment
   */
  private getBaseUrl(): string {
    const env = this.config.environment || "sandbox"
    return env === "production" ? this.productionBaseUrl : this.sandboxBaseUrl
  }

  /**
   * Get or refresh access token
   * Uses OAuth 2.0 Client Credentials flow
   */
  async getAccessToken(): Promise<string> {
    // Return cached token if still valid
    if (this.accessToken && this.tokenExpiresAt && Date.now() < this.tokenExpiresAt) {
      return this.accessToken
    }

    try {
      const response = await fetch(`${this.getBaseUrl()}/oauth/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: this.config.clientId || "",
          client_secret: this.config.clientSecret || "",
        }),
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to get access token: ${errorData.error_description || errorData.error}`
        )
      }

      const data = (await response.json()) as MonCashTokenResponse
      this.accessToken = data.access_token
      // Set expiration 5 minutes before actual expiry for safety
      this.tokenExpiresAt = Date.now() + data.expires_in * 1000 - 5 * 60 * 1000

      return this.accessToken
    } catch (error) {
      throw new Error(`MonCash token retrieval failed: ${error instanceof Error ? error.message : String(error)}`)
    }
  }

  /**
   * Create a payment transaction
   */
  async createTransaction(
    amount: number,
    referenceId: string,
    description: string,
    customerPhoneNumber: string,
    metadata?: Record<string, any>
  ): Promise<MonCashTransactionResponse> {
    const token = await this.getAccessToken()

    try {
      const response = await fetch(`${this.getBaseUrl()}/transactions/initiate`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount,
          referenceId,
          description,
          customerPhoneNumber,
          returnUrl: this.config.redirectUrl,
          notificationUrl: this.config.redirectUrl, // Would be webhook URL in production
          metadata,
        }),
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to create transaction: ${errorData.error_description || errorData.error}`
        )
      }

      return (await response.json()) as MonCashTransactionResponse
    } catch (error) {
      throw new Error(
        `MonCash transaction creation failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Get transaction status
   */
  async getTransactionStatus(transactionId: string): Promise<MonCashStatusResponse> {
    const token = await this.getAccessToken()

    try {
      const response = await fetch(`${this.getBaseUrl()}/transactions/${transactionId}/status`, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to get transaction status: ${errorData.error_description || errorData.error}`
        )
      }

      return (await response.json()) as MonCashStatusResponse
    } catch (error) {
      throw new Error(
        `MonCash status retrieval failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Capture (authorize) a transaction
   */
  async captureTransaction(transactionId: string): Promise<MonCashStatusResponse> {
    const token = await this.getAccessToken()

    try {
      const response = await fetch(`${this.getBaseUrl()}/transactions/${transactionId}/capture`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to capture transaction: ${errorData.error_description || errorData.error}`
        )
      }

      return (await response.json()) as MonCashStatusResponse
    } catch (error) {
      throw new Error(
        `MonCash transaction capture failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Refund a transaction
   */
  async refundTransaction(
    transactionId: string,
    amount?: number,
    reason?: string
  ): Promise<MonCashRefundResponse> {
    const token = await this.getAccessToken()

    try {
      const response = await fetch(`${this.getBaseUrl()}/transactions/${transactionId}/refund`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          amount,
          reason,
        }),
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to refund transaction: ${errorData.error_description || errorData.error}`
        )
      }

      return (await response.json()) as MonCashRefundResponse
    } catch (error) {
      throw new Error(
        `MonCash refund failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Cancel a transaction
   */
  async cancelTransaction(transactionId: string, reason?: string): Promise<MonCashStatusResponse> {
    const token = await this.getAccessToken()

    try {
      const response = await fetch(`${this.getBaseUrl()}/transactions/${transactionId}/cancel`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          reason,
        }),
      })

      if (!response.ok) {
        const errorData = (await response.json()) as MonCashErrorResponse
        throw new Error(
          `Failed to cancel transaction: ${errorData.error_description || errorData.error}`
        )
      }

      return (await response.json()) as MonCashStatusResponse
    } catch (error) {
      throw new Error(
        `MonCash transaction cancellation failed: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Verify webhook signature
   * Uses HMAC-SHA256 for security
   */
  verifyWebhookSignature(payload: string, signature: string): boolean {
    try {
      const crypto = require("crypto")
      const computedSignature = crypto
        .createHmac("sha256", this.config.clientSecret || "")
        .update(payload)
        .digest("hex")

      // Timing-safe comparison to prevent timing attacks
      return crypto.timingSafeEqual(
        Buffer.from(computedSignature),
        Buffer.from(signature)
      )
    } catch (error) {
      console.error("Webhook signature verification error:", error)
      return false
    }
  }
}

/**
 * Create MonCash client instance
 */
export function createMonCashClient(config: MonCashConfig): MonCashClient {
  return new MonCashClient(config)
}
