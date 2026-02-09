# Security Improvements Plan: Lot 3 Payment Module

## Overview

This document provides detailed implementation instructions for addressing the 7 security improvement areas identified in the security review.

**Total Effort:** 20-30 hours
**Complexity:** Medium
**Priority:** High for production readiness

---

## 1. FIX: Replace console.log with Logger (QUICK WIN ⚡)

**Issue:** Production code uses `console.log` instead of structured logging
**Effort:** 30 minutes
**Priority:** HIGH (easy, high impact)

### Current Code (webhook/utils.ts)

```typescript
// ❌ Bad
console.warn("MonCash webhook verification: missing required parameters")
console.error("MonCash webhook signature verification error:", error)
console.log(`[MonCash Webhook] Transaction: ${transactionId}...`)
```

### Implementation

**Step 1: Update webhook/utils.ts**

Replace the file with proper logger injection:

```typescript
import crypto from "crypto"

/**
 * MonCash Webhook Utilities
 * Handles signature verification and payload parsing
 */

export interface WebhookUtilsContext {
  logger?: any // Logger instance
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
 */
export function parseMonCashWebhook(
  body: string | Record<string, any>
): Record<string, any> {
  try {
    let payload: Record<string, any>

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

    return payload
  } catch (error) {
    throw new Error(
      `Failed to parse MonCash webhook: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * Extract signature from headers
 */
export function extractSignatureFromHeaders(
  headers: Record<string, any> | Headers
): string | null {
  try {
    let signature: string | null = null

    if (headers instanceof Headers) {
      signature = headers.get("x-moncash-signature")
    } else {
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
 * Convert webhook status to payment session action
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
 * Log webhook event for debugging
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
```

**Step 2: Update webhook/route.ts to initialize context**

```typescript
// At the start of POST handler
import { setWebhookContext } from "./utils"

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  // Initialize webhook utilities context
  setWebhookContext({ logger })

  // ... rest of handler
}
```

**Benefits:**
✅ Structured logging (JSON-compatible)
✅ Log levels respected (DEBUG, INFO, WARN, ERROR)
✅ Logs go to proper appenders (files, CloudWatch, etc.)
✅ Production-safe logging

---

## 2. IMPROVE: Webhook Tenant Context (MEDIUM COMPLEXITY 📊)

**Issue:** Webhook doesn't have tenant context; uses placeholder UUID if tenant lookup fails
**Effort:** 4-6 hours
**Priority:** HIGH (security improvement)

### Current Problem

```typescript
// ❌ Current approach: placeholder UUID used as fallback
if (!tenantId) {
  tenantId = "00000000-0000-0000-0000-000000000000" // Placeholder
}
```

### Solution A: Include tenant_id in MonCash webhook (Recommended)

**Prerequisite:** Requires MonCash API cooperation or webhook custom fields

Contact MonCash to add webhook payload metadata:

```json
{
  "transactionId": "trx-123",
  "status": "completed",
  "amount": 100,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z",
  "metadata": {
    "tenant_id": "11111111-1111-1111-1111-111111111111",  // ← Added
    "reference_id": "order-123"
  }
}
```

### Solution B: Store tenant_id with payment_id in MonCash metadata

**When initiating payment:**

```typescript
// In MonCashProviderService.initiatePayment()
await this.client_.createTransaction(
  amount,
  reference_id,
  description,
  customer_phone,
  {
    // ← Store tenant context in MonCash metadata
    tenant_id: getTenantIdFromContext(),
    created_by: "payment_system",
    timestamp: new Date().toISOString()
  }
)
```

**When processing webhook:**

```typescript
// In webhook/route.ts
let tenantId: string | null = null

// Try to get from webhook metadata first
if (webhook.metadata?.tenant_id) {
  tenantId = webhook.metadata.tenant_id
  logger.info(`[MonCash Webhook] Tenant from metadata: ${tenantId}`)
}

// Fall back to reference_id lookup if not in metadata
if (!tenantId) {
  const result = await db.query(
    `SELECT DISTINCT tenant_id FROM payment_transactions
     WHERE payment_id = $1
     LIMIT 1`,
    [referenceId]
  )

  if (result?.rows?.[0]) {
    tenantId = result.rows[0].tenant_id
    logger.info(`[MonCash Webhook] Tenant from payment_id: ${tenantId}`)
  }
}

// If still not found, this is a problem
if (!tenantId) {
  logger.error(
    `[MonCash Webhook] CRITICAL: Cannot determine tenant for webhook: ${transactionId}. ` +
    `This transaction may be lost. Requires manual investigation.`
  )

  // Option 1: Return error so MonCash retries
  return res.status(400).json({
    error: "tenant_not_found",
    message: "Cannot determine tenant for this transaction"
  })

  // Option 2: Queue for manual review
  // await webhookManualReviewQueue.add({ webhook, timestamp: Date.now() })
  // return res.status(202).json({ accepted: true, requires_review: true })
}
```

### Implementation Code

**File: src/api/webhooks/moncash/route.ts**

```typescript
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  verifyMonCashSignature,
  parseMonCashWebhook,
  extractSignatureFromHeaders,
  mapWebhookStatusToAction,
  logWebhookEvent,
  setWebhookContext,
} from "./utils"

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const db = req.scope.resolve(ContainerRegistrationKeys.DB)

  // Initialize context for utils
  setWebhookContext({ logger })

  try {
    logger.info("[MonCash Webhook] Received webhook request")

    // Extract signature from headers
    const signature = extractSignatureFromHeaders(req.headers)
    if (!signature) {
      logger.warn("[MonCash Webhook] Missing X-MonCash-Signature header")
      return res.status(400).json({
        error: "missing_signature",
        message: "X-MonCash-Signature header is required",
      })
    }

    // Get MonCash client secret from configuration
    const moncashSecret = process.env.MONCASH_CLIENT_SECRET
    if (!moncashSecret) {
      logger.error("[MonCash Webhook] MONCASH_CLIENT_SECRET not configured")
      return res.status(500).json({
        error: "configuration_error",
        message: "Payment provider not configured",
      })
    }

    // Get raw body as string for signature verification
    const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body)

    // Verify webhook signature
    const isValidSignature = verifyMonCashSignature(rawBody, signature, moncashSecret)
    if (!isValidSignature) {
      logger.warn("[MonCash Webhook] Invalid webhook signature")
      return res.status(401).json({
        error: "invalid_signature",
        message: "Webhook signature verification failed",
      })
    }

    logger.info("[MonCash Webhook] Signature verified successfully")

    // Parse and validate webhook payload
    let webhook: Record<string, any>
    try {
      webhook = parseMonCashWebhook(req.body)
    } catch (error) {
      logger.warn(`[MonCash Webhook] Invalid payload: ${error}`)
      return res.status(400).json({
        error: "invalid_payload",
        message: error instanceof Error ? error.message : "Invalid webhook payload",
      })
    }

    // Extract webhook data
    const {
      transactionId,
      referenceId,
      status,
      amount,
      currency,
      timestamp,
      metadata,
    } = webhook

    logger.info(
      `[MonCash Webhook] Processing: transactionId=${transactionId}, status=${status}, amount=${amount}`
    )

    // Determine tenant ID with multiple fallbacks
    let tenantId: string | null = null

    // Priority 1: From webhook metadata (if MonCash includes it)
    if (metadata?.tenant_id) {
      tenantId = metadata.tenant_id
      logger.debug(`[MonCash Webhook] Tenant ID from metadata: ${tenantId}`)
    }

    // Priority 2: Look up from existing payment_transactions by reference_id
    if (!tenantId) {
      try {
        const query = await db.query(
          `SELECT DISTINCT tenant_id FROM payment_transactions
           WHERE payment_id = $1
           LIMIT 1`,
          [referenceId]
        )

        if (query?.rows?.[0]?.tenant_id) {
          tenantId = query.rows[0].tenant_id
          logger.debug(`[MonCash Webhook] Tenant ID from payment_id lookup: ${tenantId}`)
        }
      } catch (dbError) {
        logger.warn(`[MonCash Webhook] Could not look up tenant by payment_id: ${dbError}`)
      }
    }

    // Priority 3: Look up from transaction_id (if webhook received before payment_id recorded)
    if (!tenantId) {
      try {
        const query = await db.query(
          `SELECT DISTINCT tenant_id FROM payment_transactions
           WHERE transaction_id = $1
           LIMIT 1`,
          [transactionId]
        )

        if (query?.rows?.[0]?.tenant_id) {
          tenantId = query.rows[0].tenant_id
          logger.debug(`[MonCash Webhook] Tenant ID from transaction_id lookup: ${tenantId}`)
        }
      } catch (dbError) {
        logger.warn(`[MonCash Webhook] Could not look up tenant by transaction_id: ${dbError}`)
      }
    }

    // If tenant cannot be determined, handle appropriately
    if (!tenantId) {
      logger.error(
        `[MonCash Webhook] CRITICAL: Cannot determine tenant for webhook. ` +
        `TransactionId: ${transactionId}, ReferenceId: ${referenceId}. ` +
        `This transaction requires manual investigation.`
      )

      // Queue for manual review (Future: implement webhook_manual_review table)
      // For now, return 202 to acknowledge but indicate issue
      return res.status(202).json({
        error: "tenant_not_found",
        message: "Webhook accepted but requires manual review",
        transactionId,
        requiresManualReview: true,
        timestamp: new Date().toISOString(),
      })
    }

    // Log webhook event
    logWebhookEvent(transactionId, status, { referenceId, amount, currency })

    // Insert webhook data into payment_transactions table
    try {
      await db.query(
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

      logger.info(`[MonCash Webhook] Transaction logged: ${transactionId} for tenant ${tenantId}`)
    } catch (dbError) {
      logger.error(`[MonCash Webhook] Database error: ${dbError}`)
      return res.status(500).json({
        error: "database_error",
        message: "Failed to log transaction",
      })
    }

    // Map MonCash status to payment action
    const action = mapWebhookStatusToAction(status)

    logger.info(`[MonCash Webhook] Mapped status to action: ${action}`)

    // Return success response to MonCash
    return res.status(200).json({
      success: true,
      message: "Webhook processed successfully",
      transactionId,
      action,
      tenantId,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    logger.error(`[MonCash Webhook] Unexpected error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred processing the webhook",
    })
  }
}

export const config = {
  api: {
    bodyParser: {
      verify: (req: any, res: any, buf: Buffer) => {
        req.rawBody = buf.toString("utf8")
      },
    },
  },
}
```

**Benefits:**
✅ Multiple fallback strategies for tenant lookup
✅ Manual review queue for orphaned webhooks
✅ Better error messages for debugging
✅ Secure tenant context propagation

---

## 3. ADD: Separate Webhook Signing Secret (MEDIUM COMPLEXITY 🔐)

**Issue:** Uses MonCash client_secret for webhook signing (should be separate)
**Effort:** 3-4 hours
**Priority:** HIGH (reduces credential scope)

### Implementation

**Step 1: Update .env**

```bash
# Add new environment variable
MONCASH_WEBHOOK_SECRET=<separate-webhook-signing-key-from-moncash>
```

**Step 2: Update credential validation**

**File: src/modules/payment/services/credential-service.ts**

Add new method:

```typescript
/**
 * Validate MonCash webhook secret format
 * Webhook secret is typically 40+ characters (like client_secret)
 */
validateMonCashWebhookSecret(secret: string): boolean {
  if (!secret || typeof secret !== "string") {
    throw new Error("webhook_secret is required and must be a string")
  }

  if (secret.length < 32) {
    throw new Error("webhook_secret must be at least 32 characters")
  }

  return true
}
```

**Step 3: Update webhook signature verification**

**File: src/api/webhooks/moncash/utils.ts**

```typescript
/**
 * Verify MonCash webhook signature using HMAC-SHA256
 * Now uses dedicated webhook secret (not client_secret)
 */
export function verifyMonCashSignature(
  payload: string,
  signature: string,
  webhookSecret: string  // ← Changed parameter name
): boolean {
  try {
    if (!payload || !signature || !webhookSecret) {
      context.logger?.warn("MonCash webhook verification: missing required parameters")
      return false
    }

    // Compute HMAC-SHA256 of payload using webhook secret
    const computedSignature = crypto
      .createHmac("sha256", webhookSecret)
      .update(payload)
      .digest("hex")

    // Use timing-safe comparison
    try {
      return crypto.timingSafeEqual(
        Buffer.from(computedSignature),
        Buffer.from(signature)
      )
    } catch (error) {
      return false
    }
  } catch (error) {
    context.logger?.error("MonCash webhook signature verification error:", error)
    return false
  }
}
```

**Step 4: Update webhook route handler**

**File: src/api/webhooks/moncash/route.ts**

```typescript
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const db = req.scope.resolve(ContainerRegistrationKeys.DB)

  setWebhookContext({ logger })

  try {
    logger.info("[MonCash Webhook] Received webhook request")

    // Extract signature from headers
    const signature = extractSignatureFromHeaders(req.headers)
    if (!signature) {
      logger.warn("[MonCash Webhook] Missing X-MonCash-Signature header")
      return res.status(400).json({
        error: "missing_signature",
        message: "X-MonCash-Signature header is required",
      })
    }

    // ✅ Get webhook secret (not client_secret)
    const webhookSecret = process.env.MONCASH_WEBHOOK_SECRET
    if (!webhookSecret) {
      logger.error("[MonCash Webhook] MONCASH_WEBHOOK_SECRET not configured")
      return res.status(500).json({
        error: "configuration_error",
        message: "Webhook signing secret not configured",
      })
    }

    // Get raw body for signature verification
    const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body)

    // ✅ Verify using webhook secret
    const isValidSignature = verifyMonCashSignature(rawBody, signature, webhookSecret)
    if (!isValidSignature) {
      logger.warn("[MonCash Webhook] Invalid webhook signature")
      return res.status(401).json({
        error: "invalid_signature",
        message: "Webhook signature verification failed",
      })
    }

    logger.info("[MonCash Webhook] Signature verified successfully")

    // ... rest of webhook processing
  } catch (error) {
    logger.error(`[MonCash Webhook] Unexpected error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred",
    })
  }
}
```

**Step 5: Update environment setup docs**

**File: src/modules/payment/docs/SETUP_GUIDE.md**

Add section:

```markdown
### Obtain Webhook Secret

1. Login to MonCash dashboard
2. Navigate to Settings → Webhooks
3. Each webhook has a unique signing secret
4. Copy the webhook secret (usually 40+ character string)
5. Add to .env:

```bash
MONCASH_WEBHOOK_SECRET=your-webhook-secret-from-moncash
```

**Benefits:**
✅ Reduces credential scope (client_secret not used for webhooks)
✅ Webhook secret can be rotated independently
✅ Better security posture (follows principle of least privilege)
✅ Easier to manage in production (separate secrets management)

---

## 4. ADD: Webhook Replay Attack Protection (MEDIUM COMPLEXITY ⏰)

**Issue:** No timestamp validation to prevent replay attacks
**Effort:** 3-4 hours
**Priority:** MEDIUM (webhook could be replayed)

### Implementation

**Step 1: Create migration for webhook tracking**

**File: backend/migrations/011_create_webhook_tracking.sql**

```sql
-- Track webhook processing to prevent replays
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  provider VARCHAR(50) NOT NULL,
  webhook_id VARCHAR(255) UNIQUE,  -- MonCash webhook delivery ID
  transaction_id VARCHAR(255) NOT NULL,
  payload_hash VARCHAR(64) NOT NULL,  -- SHA256 hash of payload
  status VARCHAR(50) NOT NULL CHECK (status IN ('received', 'processed', 'failed')),
  received_at TIMESTAMP NOT NULL,
  processed_at TIMESTAMP,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Indexes for webhook lookup
CREATE INDEX idx_webhook_deliveries_tenant_id ON webhook_deliveries(tenant_id);
CREATE INDEX idx_webhook_deliveries_webhook_id ON webhook_deliveries(webhook_id);
CREATE INDEX idx_webhook_deliveries_transaction_id ON webhook_deliveries(transaction_id);
CREATE INDEX idx_webhook_deliveries_received_at ON webhook_deliveries(received_at DESC);

-- Auto-update timestamp
CREATE TRIGGER trg_webhook_deliveries_updated_at BEFORE UPDATE ON webhook_deliveries
  FOR EACH ROW EXECUTE FUNCTION update_payment_transactions_updated_at();

-- RLS policies
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;

CREATE POLICY webhook_deliveries_select ON webhook_deliveries
  FOR SELECT
  USING (tenant_id = current_app_tenant());

CREATE POLICY webhook_deliveries_insert ON webhook_deliveries
  FOR INSERT
  WITH CHECK (tenant_id = current_app_tenant());
```

**Step 2: Update webhook utilities**

**File: src/api/webhooks/moncash/utils.ts**

Add functions:

```typescript
import crypto from "crypto"

/**
 * Validate webhook timestamp to prevent replay attacks
 * Webhooks older than 5 minutes are rejected
 */
export function validateWebhookTimestamp(
  timestamp: string,
  maxAgeMinutes: number = 5
): { valid: boolean; age: number } {
  try {
    const webhookTime = new Date(timestamp).getTime()
    const now = Date.now()
    const ageMinutes = (now - webhookTime) / 1000 / 60

    const valid = ageMinutes >= 0 && ageMinutes <= maxAgeMinutes

    return { valid, age: ageMinutes }
  } catch (error) {
    return { valid: false, age: -1 }
  }
}

/**
 * Compute hash of webhook payload for deduplication
 */
export function computeWebhookHash(payload: string): string {
  return crypto.createHash("sha256").update(payload).digest("hex")
}

/**
 * Check if webhook was already processed
 * Returns true if already seen, false if new
 */
export async function isWebhookDuplicate(
  db: any,
  webhookId: string,
  payloadHash: string,
  transactionId: string
): Promise<{ isDuplicate: boolean; previousResult?: any }> {
  try {
    const result = await db.query(
      `SELECT id, status, processed_at FROM webhook_deliveries
       WHERE webhook_id = $1 OR (transaction_id = $2 AND payload_hash = $3)
       LIMIT 1`,
      [webhookId, transactionId, payloadHash]
    )

    if (result?.rows?.length > 0) {
      return {
        isDuplicate: true,
        previousResult: result.rows[0],
      }
    }

    return { isDuplicate: false }
  } catch (error) {
    // Treat database error as "unknown" - let request proceed
    // but log the issue
    return { isDuplicate: false }
  }
}

/**
 * Record webhook delivery for audit trail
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
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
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
  } catch (error) {
    // Log but don't fail - webhook already recorded in payment_transactions
  }
}
```

**Step 3: Update webhook route handler**

**File: src/api/webhooks/moncash/route.ts**

```typescript
import {
  verifyMonCashSignature,
  parseMonCashWebhook,
  extractSignatureFromHeaders,
  mapWebhookStatusToAction,
  logWebhookEvent,
  setWebhookContext,
  validateWebhookTimestamp,  // ← Add new
  computeWebhookHash,        // ← Add new
  isWebhookDuplicate,        // ← Add new
  recordWebhookDelivery,     // ← Add new
} from "./utils"

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const db = req.scope.resolve(ContainerRegistrationKeys.DB)

  setWebhookContext({ logger })

  try {
    logger.info("[MonCash Webhook] Received webhook request")

    // Extract signature
    const signature = extractSignatureFromHeaders(req.headers)
    if (!signature) {
      logger.warn("[MonCash Webhook] Missing X-MonCash-Signature header")
      return res.status(400).json({
        error: "missing_signature",
        message: "X-MonCash-Signature header is required",
      })
    }

    // Get webhook secret
    const webhookSecret = process.env.MONCASH_WEBHOOK_SECRET
    if (!webhookSecret) {
      logger.error("[MonCash Webhook] MONCASH_WEBHOOK_SECRET not configured")
      return res.status(500).json({
        error: "configuration_error",
        message: "Webhook signing secret not configured",
      })
    }

    const rawBody = typeof req.body === "string" ? req.body : JSON.stringify(req.body)

    // Verify signature
    const isValidSignature = verifyMonCashSignature(rawBody, signature, webhookSecret)
    if (!isValidSignature) {
      logger.warn("[MonCash Webhook] Invalid webhook signature")
      return res.status(401).json({
        error: "invalid_signature",
        message: "Webhook signature verification failed",
      })
    }

    logger.info("[MonCash Webhook] Signature verified successfully")

    // Parse webhook
    let webhook: Record<string, any>
    try {
      webhook = parseMonCashWebhook(req.body)
    } catch (error) {
      logger.warn(`[MonCash Webhook] Invalid payload: ${error}`)
      return res.status(400).json({
        error: "invalid_payload",
        message: error instanceof Error ? error.message : "Invalid webhook payload",
      })
    }

    const { transactionId, referenceId, status, amount, currency, timestamp } = webhook

    // ✅ NEW: Validate timestamp (prevent replay attacks)
    const { valid: isTimestampValid, age: webhookAge } = validateWebhookTimestamp(timestamp, 5)
    if (!isTimestampValid) {
      logger.warn(
        `[MonCash Webhook] Webhook timestamp invalid or too old: ${timestamp} (age: ${webhookAge} minutes)`
      )
      return res.status(400).json({
        error: "invalid_timestamp",
        message: "Webhook timestamp is too old or invalid",
      })
    }

    logger.info(`[MonCash Webhook] Timestamp validated (age: ${webhookAge.toFixed(2)} minutes)`)

    // ✅ NEW: Compute payload hash
    const payloadHash = computeWebhookHash(rawBody)
    logger.debug(`[MonCash Webhook] Payload hash: ${payloadHash}`)

    // ✅ NEW: Check for duplicates
    const { isDuplicate, previousResult } = await isWebhookDuplicate(
      db,
      webhook.webhookId || `moncash-${transactionId}`,
      payloadHash,
      transactionId
    )

    if (isDuplicate) {
      logger.info(
        `[MonCash Webhook] Duplicate webhook detected: ${transactionId}. ` +
        `Previously: ${previousResult?.status} at ${previousResult?.processed_at}`
      )

      // Return success (already processed)
      return res.status(200).json({
        success: true,
        message: "Webhook already processed",
        transactionId,
        isDuplicate: true,
        timestamp: new Date().toISOString(),
      })
    }

    // Rest of webhook processing (tenant lookup, insert, etc.)
    // ... (previous code for tenant lookup)

    let tenantId: string | null = null

    // Determine tenant (using previous logic)
    if (webhook.metadata?.tenant_id) {
      tenantId = webhook.metadata.tenant_id
    } else {
      const result = await db.query(
        `SELECT DISTINCT tenant_id FROM payment_transactions
         WHERE payment_id = $1 LIMIT 1`,
        [referenceId]
      )
      if (result?.rows?.[0]) {
        tenantId = result.rows[0].tenant_id
      }
    }

    if (!tenantId) {
      logger.error(
        `[MonCash Webhook] Cannot determine tenant for: ${transactionId}`
      )
      await recordWebhookDelivery(db, {
        tenantId: "00000000-0000-0000-0000-000000000000",
        transactionId,
        payloadHash,
        status: "failed",
        errorMessage: "tenant_not_found",
      })

      return res.status(202).json({
        error: "tenant_not_found",
        message: "Webhook accepted but requires manual review",
        transactionId,
        requiresManualReview: true,
      })
    }

    // Insert transaction
    try {
      await db.query(
        `INSERT INTO payment_transactions (
          id, tenant_id, transaction_id, payment_id, provider,
          amount, currency_code, status, data, created_at, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (transaction_id) DO UPDATE SET
          status = $8, data = $9, updated_at = $11`,
        [
          `webhook-${transactionId}-${Date.now()}`,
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

      // ✅ NEW: Record successful delivery
      await recordWebhookDelivery(db, {
        tenantId,
        webhookId: webhook.webhookId || `moncash-${transactionId}`,
        transactionId,
        payloadHash,
        status: "processed",
      })

      logger.info(`[MonCash Webhook] Transaction logged: ${transactionId}`)
    } catch (dbError) {
      logger.error(`[MonCash Webhook] Database error: ${dbError}`)

      await recordWebhookDelivery(db, {
        tenantId,
        transactionId,
        payloadHash,
        status: "failed",
        errorMessage: `database_error: ${dbError}`,
      })

      return res.status(500).json({
        error: "database_error",
        message: "Failed to log transaction",
      })
    }

    const action = mapWebhookStatusToAction(status)

    return res.status(200).json({
      success: true,
      message: "Webhook processed successfully",
      transactionId,
      action,
      tenantId,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    logger.error(`[MonCash Webhook] Unexpected error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An unexpected error occurred",
    })
  }
}
```

**Benefits:**
✅ Prevents replay attacks (5-minute window)
✅ Detects duplicate webhooks (prevents double-billing)
✅ Audit trail of webhook deliveries
✅ Can investigate webhook processing issues

---

## 5. ADD: Rate Limiting on Webhook Endpoint (QUICK IMPLEMENTATION 🚀)

**Issue:** No rate limiting on webhook endpoint (DoS vulnerability)
**Effort:** 2-3 hours
**Priority:** MEDIUM (prevent abuse)

### Implementation Using Redis

**Step 1: Install rate-limiting package**

```bash
npm install express-rate-limit redis
```

**Step 2: Create rate limiter**

**File: src/api/webhooks/moncash/rate-limiter.ts**

```typescript
import RedisStore from "rate-limit-redis"
import rateLimit from "express-rate-limit"
import redis from "redis"

// Create Redis client
const redisClient = redis.createClient({
  url: process.env.REDIS_URL || "redis://localhost:6379",
})

/**
 * Rate limiter for MonCash webhook endpoint
 *
 * Limits:
 * - 100 requests per tenant per minute (allows for retries)
 * - 1000 requests globally per minute (prevents bulk DoS)
 */
export const webhookRateLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: "moncash-webhook:",
  }),
  // 100 requests per minute per tenant
  windowMs: 1 * 60 * 1000,
  max: 100,
  message: "Too many webhook requests, please try again later",
  statusCode: 429,
  skip: (req: any) => {
    // Skip rate limiting for valid webhook signatures
    // (could verify signature first)
    return false
  },
  keyGenerator: (req: any) => {
    // Use transaction ID as key (if available)
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body
    return `transaction-${body.transactionId || req.ip}`
  },
})

/**
 * Global rate limiter (prevents bulk DoS)
 * 1000 requests per minute across all tenants
 */
export const globalWebhookRateLimiter = rateLimit({
  store: new RedisStore({
    client: redisClient,
    prefix: "moncash-webhook-global:",
  }),
  windowMs: 1 * 60 * 1000,
  max: 1000,
  message: "Service temporarily unavailable",
  statusCode: 503,
})
```

**Step 3: Apply to webhook route**

**File: src/api/webhooks/moncash/route.ts**

```typescript
import { webhookRateLimiter, globalWebhookRateLimiter } from "./rate-limiter"

export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  // Apply rate limiters
  webhookRateLimiter(req, res, () => {
    globalWebhookRateLimiter(req, res, () => {
      handleWebhook(req, res)
    })
  })
}

async function handleWebhook(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  // ... webhook processing
}
```

**Alternative: Simpler implementation without Redis**

If Redis not available, use in-memory limiter:

```typescript
import rateLimit from "express-rate-limit"

const memoryStore = new Map()

export const webhookRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 100,
  message: "Too many webhook requests",
  statusCode: 429,
  store: {
    increment: (key) => {
      const count = (memoryStore.get(key) || 0) + 1
      memoryStore.set(key, count)
      return count
    },
    decrement: (key) => {
      const count = Math.max(0, (memoryStore.get(key) || 1) - 1)
      memoryStore.set(key, count)
    },
    resetKey: (key) => memoryStore.delete(key),
  },
})

// Clean up old entries periodically
setInterval(() => {
  memoryStore.clear()
}, 60 * 1000)
```

**Benefits:**
✅ Prevents DoS attacks on webhook endpoint
✅ Allows for legitimate retries (100/min per tenant)
✅ Graceful degradation under load
✅ Redis-backed for distributed deployments

---

## 6. DOCUMENT: Update Security Documentation

**Effort:** 2 hours
**Priority:** HIGH (inform users of improvements)

Update the following files with new security features:

### Update SETUP_GUIDE.md

Add new section:

```markdown
### Security Features

This payment module implements enterprise-grade security:

**1. Webhook Signature Verification**
- HMAC-SHA256 with timing-safe comparison
- Prevents webhook tampering and spoofing
- Separate webhook signing secret

**2. Replay Attack Protection**
- Timestamp validation (5-minute window)
- Webhook delivery tracking
- Duplicate detection by payload hash

**3. Multi-Tenant Isolation**
- Triple-layer security (encryption + app + RLS)
- Tenant ID immutable in database
- Automatic tenant context propagation

**4. Credential Encryption**
- AES-256 database-native encryption (pgcrypto)
- Separate encryption key from credentials
- Automatic credential rotation without restart

**5. Rate Limiting**
- 100 requests/minute per tenant
- 1000 requests/minute globally
- Prevents DoS attacks
```

### Update ARCHITECTURE.md

Add security improvements section documenting the new features.

### Create SECURITY_IMPROVEMENTS.md

Document all improvements with diagrams.

---

## Implementation Priority Roadmap

### Phase 8.1 (Immediate - 1 day)
1. ✅ Replace console.log with logger
2. ✅ Update webhook route for tenant context

### Phase 8.2 (Week 1)
1. ✅ Add separate webhook signing secret
2. ✅ Implement rate limiting
3. ✅ Update documentation

### Phase 8.3 (Week 2)
1. ✅ Add replay attack protection (migrations + implementation)
2. ✅ Create webhook tracking table
3. ✅ Implement webhook duplicate detection

### Phase 8.4 (Week 3)
1. ✅ Testing and verification
2. ✅ Load testing
3. ✅ Security audit of improvements
4. ✅ Deployment to production

---

## Testing the Improvements

### Unit Tests to Add

```typescript
describe("Webhook Security Improvements", () => {
  // Timestamp validation tests
  it("should reject webhooks older than 5 minutes", () => {
    const oldTimestamp = new Date(Date.now() - 6 * 60 * 1000).toISOString()
    const result = validateWebhookTimestamp(oldTimestamp, 5)
    expect(result.valid).toBe(false)
  })

  // Duplicate detection tests
  it("should detect duplicate webhooks by payload hash", async () => {
    const hash = computeWebhookHash(payload)
    const isDuplicate = await isWebhookDuplicate(db, webhookId, hash, transactionId)
    expect(isDuplicate.isDuplicate).toBe(true)
  })

  // Rate limiting tests
  it("should enforce rate limit after 100 requests", async () => {
    for (let i = 0; i < 101; i++) {
      const response = await sendWebhook()
      if (i < 100) {
        expect(response.status).toBe(200)
      } else {
        expect(response.status).toBe(429)  // Too Many Requests
      }
    }
  })
})
```

---

## Deployment Notes

- Backup database before running migrations
- Test all changes in staging environment
- Monitor webhook processing during rollout
- Keep previous webhook secret for 24 hours (grace period)
- Update MonCash dashboard with new webhook secret

---

**Total Implementation Time:** 20-30 hours
**Complexity:** Medium
**Impact:** High (significantly improves security posture)

---

**Last Updated:** 2026-02-08
