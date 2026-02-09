import {
  AbstractPaymentProvider,
  PaymentSessionStatus,
  PaymentProviderError,
  isPaymentProcessorError,
} from "@medusajs/framework/utils"
import { Logger } from "@medusajs/framework/types"
import { MonCashConfig, MonCashPaymentData, MonCashStatus } from "./types"
import { MonCashClient, createMonCashClient } from "./client"

/**
 * MonCash Payment Provider
 * Implements AbstractPaymentProvider for MonCash payment processing
 * Extends MedusaJS payment provider interface
 */
export class MonCashProviderService extends AbstractPaymentProvider<MonCashConfig> {
  static identifier = "moncash"

  protected config_: MonCashConfig
  protected client_: MonCashClient
  protected logger_: Logger | undefined

  constructor(container: Record<string, any>, config: MonCashConfig) {
    super(container, config)
    this.config_ = config
    this.client_ = createMonCashClient(config)
    this.logger_ = container.logger
  }

  /**
   * Initiate a payment session
   * Called when customer starts checkout process
   */
  async initiatePayment(
    paymentSessionInput: Record<string, any>
  ): Promise<Record<string, any>> {
    try {
      const {
        amount,
        currency_code,
        reference_id,
        description,
        customer_phone,
        metadata,
      } = paymentSessionInput

      // Validate required fields
      if (!amount || !currency_code || !reference_id) {
        throw new PaymentProviderError(
          "MonCash: Missing required payment session fields (amount, currency_code, reference_id)"
        )
      }

      // Create transaction with MonCash
      const transaction = await this.client_.createTransaction(
        amount,
        reference_id,
        description || "Payment for TDS Order",
        customer_phone,
        metadata
      )

      // Log successful initiation
      this.logger_?.info(
        `MonCash payment initiated: ${transaction.transactionId} (${reference_id})`
      )

      // Return payment data for session
      return {
        id: transaction.transactionId,
        reference_id,
        data: {
          transactionId: transaction.transactionId,
          referenceId: transaction.referenceId,
          paymentUrl: transaction.paymentUrl,
          expiresAt: transaction.expiresAt,
          metadata,
        } as MonCashPaymentData,
      }
    } catch (error) {
      this.logger_?.error(`MonCash initiation failed: ${error}`)
      throw new PaymentProviderError(
        `MonCash: Failed to initiate payment - ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Authorize a payment (reserve funds)
   * In MonCash, this verifies the transaction is pending and authorized
   */
  async authorizePayment(
    paymentSessionData: Record<string, any>,
    context?: Record<string, any>
  ): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      // Check transaction status
      const status = await this.client_.getTransactionStatus(transactionId)

      if (status.status !== "completed") {
        throw new PaymentProviderError(
          `MonCash: Transaction not completed. Current status: ${status.status}`
        )
      }

      this.logger_?.info(`MonCash payment authorized: ${transactionId}`)

      return {
        id: transactionId,
        status: "succeeded",
        data: {
          transactionId,
          status: status.status,
          amount: status.amount,
          completedAt: status.completedAt,
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash authorization failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to authorize payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Capture a payment (collect funds)
   * MonCash captures immediately on transaction completion
   */
  async capturePayment(paymentSessionData: Record<string, any>): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      // Capture the transaction
      const result = await this.client_.captureTransaction(transactionId)

      this.logger_?.info(`MonCash payment captured: ${transactionId}`)

      return {
        id: transactionId,
        status: "succeeded",
        data: {
          transactionId,
          status: result.status,
          capturedAt: new Date().toISOString(),
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash capture failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to capture payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Refund a payment
   * Process partial or full refunds
   */
  async refundPayment(
    paymentSessionData: Record<string, any>,
    refundAmount: number
  ): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      // Request refund from MonCash
      const refund = await this.client_.refundTransaction(
        transactionId,
        refundAmount,
        "Customer refund"
      )

      this.logger_?.info(
        `MonCash payment refunded: ${transactionId} (amount: ${refundAmount})`
      )

      return {
        id: refund.refundId,
        status: "succeeded",
        data: {
          transactionId,
          refundId: refund.refundId,
          amount: refund.amount,
          status: refund.status,
          refundedAt: refund.createdAt,
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash refund failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to refund payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Cancel a payment
   * Cancels pending or authorized transactions
   */
  async cancelPayment(paymentSessionData: Record<string, any>): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      // Cancel the transaction
      const result = await this.client_.cancelTransaction(transactionId, "Payment cancelled")

      this.logger_?.info(`MonCash payment cancelled: ${transactionId}`)

      return {
        id: transactionId,
        status: "cancelled",
        data: {
          transactionId,
          status: result.status,
          cancelledAt: new Date().toISOString(),
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash cancellation failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to cancel payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Delete a payment session
   * Clean up any temporary payment data
   */
  async deletePayment(paymentSessionData: Record<string, any>): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      // MonCash doesn't support deletion, but we can cancel pending transactions
      if (transactionId) {
        const status = await this.client_.getTransactionStatus(transactionId)

        if (status.status === "pending") {
          await this.client_.cancelTransaction(transactionId, "Session deleted")
          this.logger_?.info(`MonCash payment session deleted: ${transactionId}`)
        }
      }

      return {
        id: transactionId,
        status: "deleted",
      }
    } catch (error) {
      this.logger_?.error(`MonCash deletion failed: ${error}`)
      // Don't throw - deletion should be best-effort
      return {
        id: paymentSessionData.id,
        status: "deleted",
      }
    }
  }

  /**
   * Retrieve payment details
   */
  async retrievePayment(paymentSessionData: Record<string, any>): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      const status = await this.client_.getTransactionStatus(transactionId)

      return {
        id: transactionId,
        status: status.status,
        data: {
          transactionId,
          referenceId: status.referenceId,
          amount: status.amount,
          currency: status.currency,
          status: status.status,
          completedAt: status.completedAt,
          failureReason: status.failureReason,
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash retrieval failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to retrieve payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Update payment session
   * Allows updating payment details before capture
   */
  async updatePayment(
    paymentSessionData: Record<string, any>,
    update: Record<string, any>
  ): Promise<Record<string, any>> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        throw new PaymentProviderError("MonCash: Transaction ID not found in payment session")
      }

      // MonCash doesn't support updating existing transactions
      // For now, return the current payment data with updated metadata
      const current = await this.retrievePayment(paymentSessionData)

      this.logger_?.info(`MonCash payment session updated: ${transactionId}`)

      return {
        ...current,
        data: {
          ...current.data,
          ...update,
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash update failed: ${error}`)
      throw isPaymentProcessorError(error)
        ? error
        : new PaymentProviderError(
            `MonCash: Failed to update payment - ${error instanceof Error ? error.message : String(error)}`
          )
    }
  }

  /**
   * Get payment status
   * Returns PaymentSessionStatus for MedusaJS
   */
  async getPaymentStatus(paymentSessionData: Record<string, any>): Promise<PaymentSessionStatus> {
    try {
      const { id: transactionId } = paymentSessionData

      if (!transactionId) {
        return PaymentSessionStatus.REQUIRES_MORE,
      }

      const status = await this.client_.getTransactionStatus(transactionId)

      // Map MonCash status to MedusaJS PaymentSessionStatus
      switch (status.status) {
        case MonCashStatus.COMPLETED:
          return PaymentSessionStatus.AUTHORIZED
        case MonCashStatus.PENDING:
          return PaymentSessionStatus.PENDING
        case MonCashStatus.FAILED:
        case MonCashStatus.CANCELLED:
          return PaymentSessionStatus.ERROR
        case MonCashStatus.REFUNDED:
          return PaymentSessionStatus.REFUNDED
        default:
          return PaymentSessionStatus.REQUIRES_MORE
      }
    } catch (error) {
      this.logger_?.error(`MonCash status check failed: ${error}`)
      return PaymentSessionStatus.ERROR
    }
  }

  /**
   * Process webhook and extract action/data
   * Called when MonCash sends webhook notifications
   */
  async getWebhookActionAndData(
    query: Record<string, any>,
    body: Record<string, any>,
    headers: Record<string, any>
  ): Promise<{ action: string; data: Record<string, any> }> {
    try {
      const payload = typeof body === "string" ? body : JSON.stringify(body)
      const signature = headers["x-moncash-signature"] as string

      if (!signature) {
        throw new Error("Missing MonCash webhook signature")
      }

      // Verify webhook signature
      if (!this.client_.verifyWebhookSignature(payload, signature)) {
        throw new Error("Invalid MonCash webhook signature")
      }

      const webhookData = typeof body === "string" ? JSON.parse(body) : body

      // Determine action based on transaction status
      let action: string
      switch (webhookData.status) {
        case "completed":
          action = "authorize"
          break
        case "failed":
          action = "failed"
          break
        case "cancelled":
          action = "cancelled"
          break
        case "refunded":
          action = "refunded"
          break
        default:
          action = "pending"
      }

      this.logger_?.info(`MonCash webhook received: ${webhookData.transactionId} (${action})`)

      return {
        action,
        data: {
          id: webhookData.transactionId,
          reference_id: webhookData.referenceId,
          status: webhookData.status,
          amount: webhookData.amount,
          currency: webhookData.currency,
          timestamp: webhookData.timestamp,
          metadata: webhookData.metadata,
        },
      }
    } catch (error) {
      this.logger_?.error(`MonCash webhook processing failed: ${error}`)
      throw new PaymentProviderError(
        `MonCash: Failed to process webhook - ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }

  /**
   * Validate payment provider configuration
   */
  validateConfig(): void {
    if (!this.config_.clientId || !this.config_.clientSecret) {
      throw new Error("MonCash provider requires clientId and clientSecret configuration")
    }
  }
}

export default MonCashProviderService
