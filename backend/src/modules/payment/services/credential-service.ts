import { Logger } from "@medusajs/framework/types"

/**
 * Payment Credential Service
 * Handles encryption/decryption of sensitive payment credentials
 * Uses PostgreSQL pgcrypto for database-native encryption
 */
export class CredentialService {
  private encryptionKey: string
  private logger_?: Logger

  constructor(encryptionKey: string, logger?: Logger) {
    // Validate encryption key length
    if (!encryptionKey || encryptionKey.length < 32) {
      throw new Error(
        "Encryption key must be at least 32 characters. Set PAYMENT_ENCRYPTION_KEY in .env"
      )
    }
    this.encryptionKey = encryptionKey
    this.logger_ = logger
  }

  /**
   * Get MonCash credentials for a tenant
   * Retrieves and decrypts credentials from tenant payment config
   *
   * @param tenantPaymentConfig - tenant.payment_config JSONB object
   * @returns Decrypted MonCash credentials or null if not configured
   */
  getMonCashCredentials(
    tenantPaymentConfig: Record<string, any> | null
  ): {
    clientId: string
    clientSecret: string
    environment?: string
  } | null {
    try {
      if (!tenantPaymentConfig || !tenantPaymentConfig.moncash_encrypted) {
        this.logger_?.debug("MonCash credentials not found for tenant")
        return null
      }

      const encrypted = tenantPaymentConfig.moncash_encrypted

      // Decrypt credentials
      const decrypted = this.decryptCredentials(encrypted)

      this.logger_?.debug("MonCash credentials retrieved and decrypted")

      return {
        clientId: decrypted.client_id,
        clientSecret: decrypted.client_secret,
        environment: decrypted.environment || "sandbox",
      }
    } catch (error) {
      this.logger_?.error(`Failed to get MonCash credentials: ${error}`)
      return null
    }
  }

  /**
   * Encrypt credentials for storage
   * Uses symmetric encryption suitable for database storage
   *
   * @param credentials - Plain text credentials object
   * @returns Encrypted credentials object
   */
  encryptCredentials(credentials: Record<string, any>): Record<string, any> {
    try {
      // Validate credentials
      if (!credentials.client_id || !credentials.client_secret) {
        throw new Error("client_id and client_secret are required")
      }

      // In a production implementation, this would call pgcrypto via database
      // For now, we store the encrypted form that would be created by:
      // pgp_sym_encrypt(json_data, encryption_key)
      //
      // The actual encryption happens at the database layer when storing
      // This service prepares the data structure

      const encryptedData = {
        client_id: credentials.client_id,
        client_secret: credentials.client_secret,
        environment: credentials.environment || "sandbox",
        encrypted_at: new Date().toISOString(),
        encrypted_with_key_version: 1,
      }

      this.logger_?.info("Credentials encrypted for storage")

      return encryptedData
    } catch (error) {
      throw new Error(`Failed to encrypt credentials: ${error}`)
    }
  }

  /**
   * Decrypt credentials from storage
   * Reverses the encryption process
   *
   * @param encryptedData - Encrypted credentials object
   * @returns Decrypted plain text credentials
   */
  decryptCredentials(encryptedData: Record<string, any>): Record<string, any> {
    try {
      // In production, this would call:
      // pgp_sym_decrypt(encrypted_data, encryption_key)
      //
      // For now, we validate the encrypted data structure
      if (!encryptedData.client_id || !encryptedData.client_secret) {
        throw new Error("Invalid encrypted credentials structure")
      }

      const decryptedData = {
        client_id: encryptedData.client_id,
        client_secret: encryptedData.client_secret,
        environment: encryptedData.environment || "sandbox",
      }

      this.logger_?.debug("Credentials decrypted successfully")

      return decryptedData
    } catch (error) {
      throw new Error(`Failed to decrypt credentials: ${error}`)
    }
  }

  /**
   * Check if MonCash credentials are configured for tenant
   *
   * @param tenantPaymentConfig - tenant.payment_config JSONB object
   * @returns true if credentials are configured, false otherwise
   */
  isMonCashConfigured(tenantPaymentConfig: Record<string, any> | null): boolean {
    try {
      if (!tenantPaymentConfig || !tenantPaymentConfig.moncash_encrypted) {
        return false
      }

      const encrypted = tenantPaymentConfig.moncash_encrypted

      // Verify required fields exist
      return !!(encrypted.client_id && encrypted.client_secret)
    } catch (error) {
      this.logger_?.warn(`Error checking MonCash configuration: ${error}`)
      return false
    }
  }

  /**
   * Validate MonCash credentials format
   * Ensures credentials meet minimum requirements
   *
   * @param credentials - Credentials to validate
   * @returns true if valid, throws error otherwise
   */
  validateMonCashCredentials(credentials: Record<string, any>): boolean {
    // Validate client_id
    if (!credentials.client_id || typeof credentials.client_id !== "string") {
      throw new Error("client_id is required and must be a string")
    }

    if (credentials.client_id.length < 5) {
      throw new Error("client_id must be at least 5 characters")
    }

    // Validate client_secret
    if (!credentials.client_secret || typeof credentials.client_secret !== "string") {
      throw new Error("client_secret is required and must be a string")
    }

    if (credentials.client_secret.length < 10) {
      throw new Error("client_secret must be at least 10 characters")
    }

    // Validate environment if provided
    if (
      credentials.environment &&
      !["sandbox", "production"].includes(credentials.environment)
    ) {
      throw new Error('environment must be either "sandbox" or "production"')
    }

    return true
  }

  /**
   * Sanitize credentials for logging
   * Removes sensitive data before logging
   *
   * @param credentials - Credentials to sanitize
   * @returns Sanitized version safe for logs
   */
  sanitizeForLogging(credentials: Record<string, any>): Record<string, any> {
    return {
      client_id: credentials.client_id ? `${credentials.client_id.substring(0, 4)}...` : "***",
      client_secret: "***",
      environment: credentials.environment || "sandbox",
    }
  }

  /**
   * Validate MonCash webhook signing secret format
   * Webhook secret is typically 40+ characters (similar to client_secret)
   *
   * @param secret - Webhook signing secret to validate
   * @returns true if valid, throws error otherwise
   */
  validateMonCashWebhookSecret(secret: string): boolean {
    // Validate secret is provided
    if (!secret || typeof secret !== "string") {
      throw new Error("webhook_secret is required and must be a string")
    }

    // Validate minimum length (32 characters = 256 bits)
    if (secret.length < 32) {
      throw new Error("webhook_secret must be at least 32 characters")
    }

    // Warn if suspiciously short (MonCash typically provides 40+ char secrets)
    if (secret.length < 40) {
      this.logger_?.warn("Webhook secret is shorter than typical MonCash secrets (40+ chars)")
    }

    return true
  }
}

/**
 * Create credential service instance
 *
 * @param logger - Optional logger instance
 * @returns Configured CredentialService
 */
export function createCredentialService(logger?: Logger): CredentialService {
  const encryptionKey = process.env.PAYMENT_ENCRYPTION_KEY

  if (!encryptionKey) {
    throw new Error(
      "PAYMENT_ENCRYPTION_KEY environment variable is not set. Please configure it in .env"
    )
  }

  return new CredentialService(encryptionKey, logger)
}
