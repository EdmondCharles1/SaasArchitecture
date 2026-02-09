import { Logger } from "@medusajs/framework/types"
import { CredentialService } from "../services/credential-service"

/**
 * Tenant Payment Helper
 * Utility functions for tenant-specific payment operations
 * Maintains multi-tenant isolation
 */
export class TenantPaymentHelper {
  private credentialService: CredentialService
  private logger_?: Logger

  constructor(credentialService: CredentialService, logger?: Logger) {
    this.credentialService = credentialService
    this.logger_ = logger
  }

  /**
   * Get MonCash credentials for a specific tenant
   * Used when processing payments for a tenant
   *
   * @param tenantId - Tenant UUID
   * @param tenantPaymentConfig - tenant.payment_config from database
   * @returns MonCash credentials or null if not configured
   */
  async getTenantPaymentCredentials(
    tenantId: string,
    tenantPaymentConfig: Record<string, any> | null
  ): Promise<{
    clientId: string
    clientSecret: string
    environment: string
  } | null> {
    try {
      this.logger_?.debug(`Getting payment credentials for tenant: ${tenantId}`)

      const credentials = this.credentialService.getMonCashCredentials(tenantPaymentConfig)

      if (!credentials) {
        this.logger_?.warn(`MonCash not configured for tenant: ${tenantId}`)
        return null
      }

      this.logger_?.info(`Payment credentials retrieved for tenant: ${tenantId}`)

      return credentials
    } catch (error) {
      this.logger_?.error(`Failed to get tenant payment credentials: ${error}`)
      return null
    }
  }

  /**
   * Check if tenant has MonCash configured
   *
   * @param tenantPaymentConfig - tenant.payment_config from database
   * @returns true if MonCash is configured, false otherwise
   */
  isMonCashConfigured(tenantPaymentConfig: Record<string, any> | null): boolean {
    return this.credentialService.isMonCashConfigured(tenantPaymentConfig)
  }

  /**
   * Save MonCash credentials for a tenant
   * Encrypts credentials before storing
   *
   * @param credentials - MonCash credentials to save
   * @returns Encrypted credentials object for storage in tenant.payment_config
   */
  saveMonCashCredentials(credentials: Record<string, any>): Record<string, any> {
    try {
      // Validate credentials
      this.credentialService.validateMonCashCredentials(credentials)

      // Encrypt credentials
      const encryptedCredentials = this.credentialService.encryptCredentials(credentials)

      this.logger_?.info(
        `MonCash credentials prepared for storage: ${this.credentialService.sanitizeForLogging(credentials)}`
      )

      // Return in format for tenant.payment_config.moncash_encrypted
      return {
        moncash_encrypted: encryptedCredentials,
      }
    } catch (error) {
      throw new Error(`Failed to save MonCash credentials: ${error}`)
    }
  }

  /**
   * Log tenant payment transaction
   * Records payment event with tenant isolation
   *
   * @param tenantId - Tenant UUID (ensures isolation)
   * @param transactionData - Transaction details
   * @param db - Database connection
   * @returns Transaction ID or null on error
   */
  async logTenantPaymentTransaction(
    tenantId: string,
    transactionData: {
      payment_id?: string
      transaction_id?: string
      provider: string
      amount: number
      currency_code: string
      status: string
      data?: Record<string, any>
      error_message?: string
    },
    db: any
  ): Promise<string | null> {
    try {
      this.logger_?.debug(
        `Logging payment transaction for tenant: ${tenantId}, provider: ${transactionData.provider}`
      )

      // Insert transaction into payment_transactions table
      // RLS policies will enforce tenant isolation automatically
      const query = `
        INSERT INTO payment_transactions (
          tenant_id,
          payment_id,
          transaction_id,
          provider,
          amount,
          currency_code,
          status,
          data,
          error_message,
          created_at,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
        RETURNING id
      `

      const result = await db.query(query, [
        tenantId,
        transactionData.payment_id || null,
        transactionData.transaction_id || null,
        transactionData.provider,
        transactionData.amount,
        transactionData.currency_code,
        transactionData.status,
        transactionData.data ? JSON.stringify(transactionData.data) : null,
        transactionData.error_message || null,
      ])

      if (result && result.rows && result.rows.length > 0) {
        const transactionId = result.rows[0].id
        this.logger_?.info(
          `Payment transaction logged: ${transactionId} (tenant: ${tenantId}, provider: ${transactionData.provider})`
        )
        return transactionId
      }

      return null
    } catch (error) {
      this.logger_?.error(`Failed to log payment transaction: ${error}`)
      return null
    }
  }

  /**
   * Get tenant's payment transactions
   * Respects RLS policies for isolation
   *
   * @param tenantId - Tenant UUID
   * @param filters - Optional filters (status, provider, date range)
   * @param db - Database connection
   * @returns Array of payment transactions
   */
  async getTenantPaymentTransactions(
    tenantId: string,
    filters?: {
      status?: string
      provider?: string
      limit?: number
      offset?: number
    },
    db?: any
  ): Promise<Record<string, any>[]> {
    try {
      if (!db) {
        this.logger_?.warn("Database connection not provided for transaction query")
        return []
      }

      this.logger_?.debug(`Querying payment transactions for tenant: ${tenantId}`)

      let query = `
        SELECT id, transaction_id, payment_id, provider, amount, currency_code,
               status, data, error_message, created_at, updated_at
        FROM payment_transactions
        WHERE tenant_id = $1
      `

      const params: any[] = [tenantId]

      if (filters?.status) {
        params.push(filters.status)
        query += ` AND status = $${params.length}`
      }

      if (filters?.provider) {
        params.push(filters.provider)
        query += ` AND provider = $${params.length}`
      }

      query += ` ORDER BY created_at DESC`

      if (filters?.limit) {
        params.push(filters.limit)
        query += ` LIMIT $${params.length}`
      }

      if (filters?.offset) {
        params.push(filters.offset)
        query += ` OFFSET $${params.length}`
      }

      const result = await db.query(query, params)

      if (result && result.rows) {
        this.logger_?.info(
          `Retrieved ${result.rows.length} payment transactions for tenant: ${tenantId}`
        )
        return result.rows
      }

      return []
    } catch (error) {
      this.logger_?.error(`Failed to get tenant payment transactions: ${error}`)
      return []
    }
  }

  /**
   * Get payment transaction statistics for tenant
   *
   * @param tenantId - Tenant UUID
   * @param db - Database connection
   * @returns Payment statistics
   */
  async getPaymentStatistics(
    tenantId: string,
    db?: any
  ): Promise<{
    total_transactions: number
    total_amount: number
    by_status: Record<string, any>
    by_provider: Record<string, any>
  } | null> {
    try {
      if (!db) {
        this.logger_?.warn("Database connection not provided for statistics query")
        return null
      }

      const query = `
        SELECT
          COUNT(*) as total_transactions,
          COALESCE(SUM(amount), 0) as total_amount,
          jsonb_object_agg(status, status_count) as by_status,
          jsonb_object_agg(provider, provider_count) as by_provider
        FROM (
          SELECT status, provider, COUNT(*) as status_count, COUNT(*) as provider_count
          FROM payment_transactions
          WHERE tenant_id = $1
          GROUP BY status, provider
        ) subquery
      `

      const result = await db.query(query, [tenantId])

      if (result && result.rows && result.rows.length > 0) {
        const stats = result.rows[0]
        this.logger_?.info(`Payment statistics retrieved for tenant: ${tenantId}`)
        return {
          total_transactions: parseInt(stats.total_transactions, 10),
          total_amount: parseFloat(stats.total_amount),
          by_status: stats.by_status || {},
          by_provider: stats.by_provider || {},
        }
      }

      return null
    } catch (error) {
      this.logger_?.error(`Failed to get payment statistics: ${error}`)
      return null
    }
  }
}

/**
 * Create tenant payment helper instance
 */
export function createTenantPaymentHelper(
  credentialService: CredentialService,
  logger?: Logger
): TenantPaymentHelper {
  return new TenantPaymentHelper(credentialService, logger)
}
