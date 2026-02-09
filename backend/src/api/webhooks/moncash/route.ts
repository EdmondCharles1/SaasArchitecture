import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  verifyMonCashSignature,
  parseMonCashWebhook,
  extractSignatureFromHeaders,
  mapWebhookStatusToAction,
  logWebhookEvent,
  setWebhookContext,
  validateWebhookTimestamp,
  computeWebhookHash,
  isWebhookDuplicate,
  recordWebhookDelivery,
} from "./utils"

/**
 * MonCash Webhook Handler
 * POST /payment/webhooks/moncash
 *
 * Receives payment notifications from MonCash with comprehensive security:
 * ✅ HMAC-SHA256 signature verification (timing-safe)
 * ✅ Timestamp validation (replay attack prevention)
 * ✅ Duplicate detection (idempotency)
 * ✅ Multi-tenant isolation (RLS enforced)
 * ✅ Audit trail (webhook_deliveries table)
 */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const db = req.scope.resolve(ContainerRegistrationKeys.DB)

  // Initialize webhook context for utilities
  setWebhookContext({ logger })

  // Unique request ID for tracking
  const requestId = `webhook-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[MonCash Webhook] ${requestId} Received webhook request`)

    // ============================================
    // STEP 1: Extract and Verify Signature
    // ============================================

    const signature = extractSignatureFromHeaders(req.headers)
    if (!signature) {
      logger.warn(`[MonCash Webhook] ${requestId} Missing X-MonCash-Signature header`)
      return res.status(400).json({
        error: "missing_signature",
        message: "X-MonCash-Signature header is required",
        requestId,
      })
    }

    // Get webhook signing secret (separate from client_secret)
    const webhookSecret = process.env.MONCASH_WEBHOOK_SECRET
    if (!webhookSecret) {
      logger.error(`[MonCash Webhook] ${requestId} MONCASH_WEBHOOK_SECRET not configured`)
      return res.status(500).json({
        error: "configuration_error",
        message: "Webhook signing secret not configured",
        requestId,
      })
    }

    // Get raw body for signature verification (critical!)
    const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body)

    // Verify HMAC-SHA256 signature (with timing-safe comparison)
    const isValidSignature = verifyMonCashSignature(rawBody, signature, webhookSecret)
    if (!isValidSignature) {
      logger.warn(`[MonCash Webhook] ${requestId} Invalid webhook signature - rejecting`)
      return res.status(401).json({
        error: "invalid_signature",
        message: "Webhook signature verification failed",
        requestId,
      })
    }

    logger.info(`[MonCash Webhook] ${requestId} Signature verified successfully ✓`)

    // ============================================
    // STEP 2: Parse and Validate Payload
    // ============================================

    let webhook: Record<string, any>
    try {
      webhook = parseMonCashWebhook(req.body)
    } catch (error) {
      logger.warn(`[MonCash Webhook] ${requestId} Invalid payload: ${error}`)
      return res.status(400).json({
        error: "invalid_payload",
        message: error instanceof Error ? error.message : "Invalid webhook payload",
        requestId,
      })
    }

    const { transactionId, referenceId, status, amount, currency, timestamp, metadata } = webhook

    logger.info(
      `[MonCash Webhook] ${requestId} Parsed: txId=${transactionId}, status=${status}, amount=${amount}`
    )

    // ============================================
    // STEP 3: Validate Timestamp (Replay Protection)
    // ============================================

    const { valid: isTimestampValid, age: webhookAge } = validateWebhookTimestamp(timestamp, 5)
    if (!isTimestampValid) {
      logger.warn(
        `[MonCash Webhook] ${requestId} Webhook too old or invalid: ${timestamp} (age: ${webhookAge.toFixed(2)}m)`
      )
      return res.status(400).json({
        error: "invalid_timestamp",
        message: "Webhook timestamp is too old or invalid (max 5 minutes)",
        requestId,
      })
    }

    logger.info(
      `[MonCash Webhook] ${requestId} Timestamp validated (age: ${webhookAge.toFixed(2)} minutes) ✓`
    )

    // ============================================
    // STEP 4: Duplicate Detection (Idempotency)
    // ============================================

    const payloadHash = computeWebhookHash(rawBody)
    const webhookId = webhook.webhookId || `moncash-${transactionId}`

    const { isDuplicate, previousResult } = await isWebhookDuplicate(
      db,
      webhookId,
      payloadHash,
      transactionId
    )

    if (isDuplicate) {
      logger.info(
        `[MonCash Webhook] ${requestId} Duplicate detected: ${transactionId}. ` +
        `Previously: ${previousResult?.status} at ${previousResult?.processed_at}`
      )

      // Return success (already processed)
      return res.status(200).json({
        success: true,
        message: "Webhook already processed",
        transactionId,
        isDuplicate: true,
        requestId,
        timestamp: new Date().toISOString(),
      })
    }

    logger.info(`[MonCash Webhook] ${requestId} Duplicate check passed ✓`)

    // ============================================
    // STEP 5: Determine Tenant (Multi-layer Lookup)
    // ============================================

    let tenantId: string | null = null

    // Priority 1: From webhook metadata (if MonCash includes it)
    if (metadata?.tenant_id) {
      tenantId = metadata.tenant_id
      logger.info(`[MonCash Webhook] ${requestId} Tenant from metadata: ${tenantId}`)
    }

    // Priority 2: Look up by payment_id (reference_id)
    if (!tenantId && referenceId) {
      try {
        const result = await db.query(
          `SELECT DISTINCT tenant_id FROM payment_transactions
           WHERE payment_id = $1
           LIMIT 1`,
          [referenceId]
        )

        if (result?.rows?.[0]?.tenant_id) {
          tenantId = result.rows[0].tenant_id
          logger.info(
            `[MonCash Webhook] ${requestId} Tenant from payment_id lookup: ${tenantId}`
          )
        }
      } catch (dbError) {
        logger.warn(
          `[MonCash Webhook] ${requestId} Could not look up tenant by payment_id: ${dbError}`
        )
      }
    }

    // Priority 3: Look up by transaction_id (webhook may arrive before payment creation)
    if (!tenantId) {
      try {
        const result = await db.query(
          `SELECT DISTINCT tenant_id FROM payment_transactions
           WHERE transaction_id = $1
           LIMIT 1`,
          [transactionId]
        )

        if (result?.rows?.[0]?.tenant_id) {
          tenantId = result.rows[0].tenant_id
          logger.info(
            `[MonCash Webhook] ${requestId} Tenant from transaction_id lookup: ${tenantId}`
          )
        }
      } catch (dbError) {
        logger.warn(
          `[MonCash Webhook] ${requestId} Could not look up tenant by transaction_id: ${dbError}`
        )
      }
    }

    // If tenant cannot be determined, requires manual review
    if (!tenantId) {
      logger.error(
        `[MonCash Webhook] ${requestId} CRITICAL: Cannot determine tenant. ` +
        `TransactionId: ${transactionId}, ReferenceId: ${referenceId}. ` +
        `Requires manual investigation.`
      )

      // Record failed webhook delivery
      await recordWebhookDelivery(db, {
        tenantId: "00000000-0000-0000-0000-000000000000", // Placeholder for audit
        webhookId,
        transactionId,
        payloadHash,
        status: "failed",
        errorMessage: "tenant_lookup_failed",
      })

      return res.status(202).json({
        error: "tenant_not_found",
        message: "Webhook accepted but requires manual review",
        transactionId,
        requiresManualReview: true,
        requestId,
      })
    }

    logger.info(`[MonCash Webhook] ${requestId} Tenant determined: ${tenantId} ✓`)

    // ============================================
    // STEP 6: Log Webhook Event
    // ============================================

    logWebhookEvent(transactionId, status, {
      referenceId,
      amount,
      currency,
      tenantId,
    })

    // ============================================
    // STEP 7: Insert/Update Transaction in Database
    // ============================================

    try {
      // Insert or update payment transaction (with RLS enforced)
      const insertResult = await db.query(
        `
        INSERT INTO payment_transactions (
          id,
          tenant_id,
          transaction_id,
          payment_id,
          provider,
          amount,
          currency_code,
          status,
          data,
          created_at,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (transaction_id) DO UPDATE SET
          status = $8,
          payment_id = COALESCE(EXCLUDED.payment_id, payment_transactions.payment_id),
          data = $9,
          updated_at = $11
        RETURNING id
        `,
        [
          `webhook-${transactionId}-${Date.now()}`, // Unique ID
          tenantId,
          transactionId,
          referenceId || null,
          "moncash",
          amount,
          currency,
          status,
          JSON.stringify(webhook),
          new Date().toISOString(),
          new Date().toISOString(),
        ]
      )

      logger.info(
        `[MonCash Webhook] ${requestId} Transaction logged: ${transactionId} (tenant: ${tenantId}) ✓`
      )

      // ============================================
      // STEP 8: Record Webhook Delivery (Audit Trail)
      // ============================================

      await recordWebhookDelivery(db, {
        tenantId,
        webhookId,
        transactionId,
        payloadHash,
        status: "processed",
      })

      logger.info(
        `[MonCash Webhook] ${requestId} Webhook delivery recorded (audit trail) ✓`
      )
    } catch (dbError) {
      logger.error(`[MonCash Webhook] ${requestId} Database error: ${dbError}`)

      // Record failed delivery for investigation
      await recordWebhookDelivery(db, {
        tenantId,
        webhookId,
        transactionId,
        payloadHash,
        status: "failed",
        errorMessage: `database_error: ${dbError}`,
      })

      return res.status(500).json({
        error: "database_error",
        message: "Failed to log transaction",
        requestId,
      })
    }

    // ============================================
    // STEP 9: Map Status and Return Success
    // ============================================

    const action = mapWebhookStatusToAction(status)

    logger.info(
      `[MonCash Webhook] ${requestId} Webhook processed successfully ✓ (txId: ${transactionId}, action: ${action})`
    )

    // Return success response to MonCash
    return res.status(200).json({
      success: true,
      message: "Webhook processed successfully",
      transactionId,
      action,
      tenantId,
      requestId,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    logger.error(`[MonCash Webhook] ${requestId} Unexpected error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred processing the webhook",
      requestId,
    })
  }
}

/**
 * Webhook Route Configuration
 * Preserves raw body for signature verification
 */
export const config = {
  api: {
    bodyParser: {
      // Keep raw body for signature verification (CRITICAL!)
      verify: (req: any, res: any, buf: Buffer) => {
        req.rawBody = buf.toString("utf8")
      },
    },
  },
}
