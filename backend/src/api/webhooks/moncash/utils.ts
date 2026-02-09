import crypto from "crypto"

/**
 * MonCash Webhook Utilities
 * Handles signature verification, timestamp validation, and duplicate detection
 */

export interface WebhookUtilsContext {
  logger?: any
}

let context: WebhookUtilsContext = {}

/**
 * Set logger context for webhook utilities
 */
export function setWebhookContext(ctx: WebhookUtilsContext): void {
  context = ctx
}

/**
 * Verify MonCash webhook signature using HMAC-SHA256
 * Uses timing-safe comparison to prevent timing attacks
 *
 * @param payload - Raw webhook body as string
 * @param signature - Signature from X-MonCash-Signature header
 * @param secret - MonCash webhook signing secret
 * @returns true if signature is valid, false otherwise
 */
export function verifyMonCashSignature(
  payload: string,
  signature: string,
  secret: string
): boolean {
  try {
    if (!payload || !signature || !secret) {
      context.logger?.warn("MonCash webhook verification: missing required parameters")
      return false
    }

    // Compute HMAC-SHA256 of payload using secret
    const computedSignature = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex")

    // Use timing-safe comparison to prevent timing attacks
    // This prevents attackers from guessing the signature byte-by-byte
    try {
      return crypto.timingSafeEqual(
        Buffer.from(computedSignature),
        Buffer.from(signature)
      )
    } catch (error) {
      // timingSafeEqual throws if lengths don't match
      return false
    }
  } catch (error) {
    context.logger?.error("MonCash webhook signature verification error:", error)
    return false
  }
}

/**
 * Parse MonCash webhook payload
 * Validates structure and required fields
 *
 * @param body - Webhook request body (string or object)
 * @returns Parsed webhook data or throws error
 */
export function parseMonCashWebhook(
  body: string | Record<string, any>
): Record<string, any> {
  try {
    let payload: Record<string, any>

    // Parse if string, otherwise use object directly
    if (typeof body === "string") {
      payload = JSON.parse(body)
    } else {
      payload = body
    }

    // Validate required fields
    const requiredFields = ["transactionId", "status", "amount", "currency", "timestamp"]
    const missingFields = requiredFields.filter((field) => !(field in payload))

    if (missingFields.length > 0) {
      throw new Error(`MonCash webhook missing required fields: ${missingFields.join(", ")}`)
    }

    // Validate status is valid
    const validStatuses = ["pending", "completed", "failed", "cancelled", "refunded"]
    if (!validStatuses.includes(payload.status)) {
      throw new Error(`MonCash webhook invalid status: ${payload.status}`)
    }

    // Ensure amount is numeric
    if (typeof payload.amount !== "number" || payload.amount < 0) {
      throw new Error("MonCash webhook invalid amount")
    }

    // Return validated payload
    return payload
  } catch (error) {
    throw new Error(
      `Failed to parse MonCash webhook: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * Extract signature from headers (case-insensitive)
 *
 * @param headers - HTTP request headers
 * @returns Signature string or null
 */
export function extractSignatureFromHeaders(
  headers: Record<string, any> | Headers
): string | null {
  try {
    // Handle both plain object and Headers object
    let signature: string | null = null

    if (headers instanceof Headers) {
      signature = headers.get("x-moncash-signature")
    } else {
      // Case-insensitive lookup for plain object
      const headerKey = Object.keys(headers).find(
        (key) => key.toLowerCase() === "x-moncash-signature"
      )
      signature = headerKey ? (headers[headerKey] as string) : null
    }

    return signature
  } catch (error) {
    context.logger?.error("Error extracting signature from headers:", error)
    return null
  }
}

/**
 * Validate webhook timestamp to prevent replay attacks
 * Rejects webhooks older than maxAgeMinutes
 *
 * @param timestamp - Webhook timestamp as ISO string
 * @param maxAgeMinutes - Maximum age in minutes (default: 5)
 * @returns Object with validity and age
 */
export function validateWebhookTimestamp(
  timestamp: string,
  maxAgeMinutes: number = 5
): { valid: boolean; age: number } {
  try {
    const webhookTime = new Date(timestamp).getTime()
    const now = Date.now()
    const ageMinutes = (now - webhookTime) / 1000 / 60

    // Check if timestamp is valid and not too old
    const valid = ageMinutes >= 0 && ageMinutes <= maxAgeMinutes

    return { valid, age: ageMinutes }
  } catch (error) {
    context.logger?.warn(`Invalid webhook timestamp: ${timestamp}`)
    return { valid: false, age: -1 }
  }
}

/**
 * Compute SHA256 hash of webhook payload
 * Used for duplicate detection and integrity verification
 *
 * @param payload - Webhook payload as string
 * @returns SHA256 hash as hex string
 */
export function computeWebhookHash(payload: string): string {
  return crypto.createHash("sha256").update(payload).digest("hex")
}

/**
 * Check if webhook was already processed (duplicate detection)
 * Queries webhook_deliveries table
 *
 * @param db - Database connection
 * @param webhookId - Unique webhook ID from MonCash
 * @param payloadHash - SHA256 hash of payload
 * @param transactionId - MonCash transaction ID
 * @returns Object indicating if duplicate and previous result
 */
export async function isWebhookDuplicate(
  db: any,
  webhookId: string,
  payloadHash: string,
  transactionId: string
): Promise<{ isDuplicate: boolean; previousResult?: any }> {
  try {
    // Check if we've seen this webhook before (by ID or hash + transaction)
    const result = await db.query(
      `SELECT id, status, processed_at FROM webhook_deliveries
       WHERE webhook_id = $1
          OR (transaction_id = $2 AND payload_hash = $3)
       LIMIT 1`,
      [webhookId, transactionId, payloadHash]
    )

    if (result?.rows?.length > 0) {
      context.logger?.warn(
        `Webhook duplicate detected: ${webhookId || transactionId}. ` +
        `Previous status: ${result.rows[0].status}`
      )
      return {
        isDuplicate: true,
        previousResult: result.rows[0],
      }
    }

    return { isDuplicate: false }
  } catch (error) {
    // Treat database error as "unknown" - let request proceed
    // but log the issue for investigation
    context.logger?.error(`Error checking webhook duplicate: ${error}`)
    return { isDuplicate: false }
  }
}

/**
 * Record webhook delivery for audit trail
 * Creates entry in webhook_deliveries table
 *
 * @param db - Database connection
 * @param data - Webhook delivery data
 */
export async function recordWebhookDelivery(
  db: any,
  data: {
    tenantId: string
    webhookId?: string
    transactionId: string
    payloadHash: string
    status: "received" | "processed" | "failed"
    errorMessage?: string
  }
): Promise<void> {
  try {
    await db.query(
      `INSERT INTO webhook_deliveries (
        tenant_id, webhook_id, transaction_id, payload_hash, status,
        received_at, processed_at, error_message
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      ON CONFLICT (webhook_id) DO UPDATE SET
        status = $5,
        processed_at = CASE WHEN $5 = 'processed' THEN NOW() ELSE webhook_deliveries.processed_at END,
        error_message = $8,
        updated_at = NOW()`,
      [
        data.tenantId,
        data.webhookId || null,
        data.transactionId,
        data.payloadHash,
        data.status,
        new Date().toISOString(),
        data.status === "processed" ? new Date().toISOString() : null,
        data.errorMessage || null,
      ]
    )

    context.logger?.debug(
      `Webhook delivery recorded: ${data.webhookId || data.transactionId} (${data.status})`
    )
  } catch (error) {
    // Log but don't fail - webhook already recorded in payment_transactions
    context.logger?.error(`Error recording webhook delivery: ${error}`)
  }
}

/**
 * Convert webhook status to payment session action
 *
 * @param status - MonCash transaction status
 * @returns Payment action type
 */
export function mapWebhookStatusToAction(status: string): string {
  const statusMap: Record<string, string> = {
    pending: "pending",
    completed: "authorize",
    failed: "failed",
    cancelled: "cancelled",
    refunded: "refunded",
  }

  return statusMap[status] || "unknown"
}

/**
 * Log webhook event for debugging and monitoring
 *
 * @param transactionId - MonCash transaction ID
 * @param status - Transaction status
 * @param details - Additional details
 */
export function logWebhookEvent(
  transactionId: string,
  status: string,
  details?: Record<string, any>
): void {
  context.logger?.info(
    `[MonCash Webhook] Transaction: ${transactionId}, Status: ${status}`,
    details ? JSON.stringify(details) : ""
  )
}
