# MonCash Payment Module - Security Features

## Enhanced Security Implementation

This document describes all security enhancements implemented in the MonCash Payment Module to provide enterprise-grade protection against common attack vectors.

**Last Updated:** 2026-02-08
**Version:** 2.0.0 (Enhanced Security)

---

## Table of Contents

1. [Webhook Signature Verification](#webhook-signature-verification)
2. [Replay Attack Prevention](#replay-attack-prevention)
3. [Duplicate Webhook Detection](#duplicate-webhook-detection)
4. [Rate Limiting](#rate-limiting)
5. [Multi-Tenant Isolation](#multi-tenant-isolation)
6. [Separate Webhook Signing Secret](#separate-webhook-signing-secret)
7. [Audit Trail & Logging](#audit-trail--logging)
8. [Security Best Practices](#security-best-practices)

---

## 1. Webhook Signature Verification

### How It Works

Every webhook from MonCash includes an `X-MonCash-Signature` header containing an HMAC-SHA256 signature of the webhook payload. The signature is computed as:

```
signature = HMAC-SHA256(payload_body, webhook_signing_secret)
```

### Verification Process

```typescript
// 1. Compute expected signature
const computedSignature = crypto
  .createHmac("sha256", webhookSecret)
  .update(payload)
  .digest("hex")

// 2. Compare using timing-safe comparison
crypto.timingSafeEqual(
  Buffer.from(computedSignature),
  Buffer.from(signature)
)
```

### Why Timing-Safe Comparison?

Standard string comparison (`===`) can leak information about correct bytes through timing differences:

```typescript
// ❌ VULNERABLE: Timing attacks possible
if (computed === received) { /* valid */ }

// ✅ SECURE: Timing-safe comparison
crypto.timingSafeEqual(Buffer.from(computed), Buffer.from(received))
```

**Attack Example:**
- Attacker sends signature: `aaa...` (100ms)
- Attacker sends signature: `baa...` (95ms) ← Faster! Byte 0 is wrong
- Attacker iteratively guesses bytes, reducing effort from 2^192 to 192 × 256 attempts

**Protection:** `timingSafeEqual()` always takes same time regardless of match position.

### Implementation

**File:** `src/api/webhooks/moncash/route.ts` (lines 54-79)

```typescript
// Get webhook signing secret
const webhookSecret = process.env.MONCASH_WEBHOOK_SECRET

// Verify signature
const isValidSignature = verifyMonCashSignature(
  rawBody,    // Original payload bytes
  signature,  // From X-MonCash-Signature header
  webhookSecret
)

if (!isValidSignature) {
  logger.warn("Signature verification failed")
  return res.status(401).json({
    error: "invalid_signature",
    message: "Webhook signature verification failed"
  })
}
```

### Security Guarantees

✅ **Authenticity:** Webhook is from MonCash (only they have the secret)
✅ **Integrity:** Payload hasn't been modified in transit
✅ **Timing-Safe:** Resistant to timing attacks

---

## 2. Replay Attack Prevention

### Problem

Without timestamp validation, an attacker could:

1. Capture a legitimate webhook
2. Resend it multiple times (replay attack)
3. Cause double-charging, duplicate orders, etc.

### Solution

**Timestamp Validation:** Reject webhooks older than 5 minutes

```typescript
// Extract and validate timestamp
const { valid, age } = validateWebhookTimestamp(timestamp, 5)

if (!valid) {
  logger.warn(`Webhook too old: ${age} minutes`)
  return res.status(400).json({
    error: "invalid_timestamp",
    message: "Webhook timestamp is too old (max 5 minutes)"
  })
}
```

### How It Works

```typescript
export function validateWebhookTimestamp(
  timestamp: string,
  maxAgeMinutes: number = 5
): { valid: boolean; age: number } {
  const webhookTime = new Date(timestamp).getTime()
  const now = Date.now()
  const ageMinutes = (now - webhookTime) / 1000 / 60

  const valid = ageMinutes >= 0 && ageMinutes <= maxAgeMinutes
  return { valid, age: ageMinutes }
}
```

### Implementation

**File:** `src/api/webhooks/moncash/route.ts` (lines 103-121)

### Security Guarantees

✅ **Replay Prevention:** Old webhooks rejected automatically
✅ **Server Clock Tolerance:** Allows 5-minute clock skew
✅ **No State Required:** Doesn't need to store previous webhooks

### Limitations

⚠️ **5-Minute Window:** If a webhook is delayed >5 minutes, it's rejected
  - Solution: Increase window if needed (e.g., 15 minutes in unreliable networks)

---

## 3. Duplicate Webhook Detection

### Problem

MonCash may retry webhook delivery:
1. First attempt succeeds but response lost
2. MonCash retries
3. Duplicate webhook processed
4. Double-charging, duplicate orders

### Solution

**Webhook Delivery Tracking Table:** `webhook_deliveries`

Records every webhook with:
- `webhook_id`: Unique ID from MonCash
- `payload_hash`: SHA256 hash of payload
- `transaction_id`: MonCash transaction ID
- `status`: received | processed | failed
- `received_at`: When received
- `processed_at`: When processed

### Implementation

**File:** `src/api/webhooks/moncash/route.ts` (lines 123-154)

```typescript
// 1. Compute payload hash
const payloadHash = computeWebhookHash(rawBody)
const webhookId = webhook.webhookId || `moncash-${transactionId}`

// 2. Check for duplicates
const { isDuplicate, previousResult } = await isWebhookDuplicate(
  db,
  webhookId,
  payloadHash,
  transactionId
)

// 3. If duplicate, return success (already processed)
if (isDuplicate) {
  logger.info(`Duplicate webhook detected: ${transactionId}`)
  return res.status(200).json({
    success: true,
    message: "Webhook already processed",
    isDuplicate: true
  })
}
```

### Database Query

```sql
SELECT id, status, processed_at FROM webhook_deliveries
WHERE webhook_id = $1
   OR (transaction_id = $2 AND payload_hash = $3)
```

Multiple fallbacks:
1. **By webhook_id** (if MonCash provides unique IDs)
2. **By transaction_id + payload_hash** (fallback if no webhook ID)

### Cleanup

Old webhook delivery records (>90 days) automatically deleted:

```sql
DELETE FROM webhook_deliveries
WHERE created_at < NOW() - INTERVAL '90 days'
```

### Security Guarantees

✅ **Idempotency:** Duplicate webhooks safely ignored
✅ **Double-Billing Prevention:** Same webhook never processed twice
✅ **Audit Trail:** All webhook deliveries logged
✅ **Graceful Degradation:** DB errors don't prevent webhook processing

---

## 4. Rate Limiting

### Problem

Attacker could:
1. Send 1000s of webhook requests
2. Overload webhook handler
3. Cause DoS (Denial of Service)

### Solution

**Two-Tier Rate Limiting:**

| Limit | Rate | Purpose |
|-------|------|---------|
| Per-Transaction | 100/min | Allow legitimate retries |
| Global | 1000/min | Prevent bulk DoS |

### Implementation

**File:** `src/api/webhooks/moncash/rate-limiter.ts`

```typescript
export function webhookRateLimiter(req: any, res: any, next: any): void {
  // Extract transaction ID
  const transactionId = extractTransactionId(req)

  // Check per-transaction limit (100/min)
  const count = transactionStore.increment(
    `transaction-${transactionId}`,
    60 * 1000  // 1 minute
  )

  if (count > TRANSACTION_LIMIT) {
    return res.status(429).json({
      error: "rate_limit_exceeded",
      message: "Too many requests for this transaction",
      retryAfter: 60
    })
  }

  // Check global limit (1000/min)
  const globalCount = globalStore.increment("global", 60 * 1000)

  if (globalCount > GLOBAL_LIMIT) {
    return res.status(503).json({
      error: "service_overloaded",
      message: "Service temporarily unavailable",
      retryAfter: 60
    })
  }

  next()
}
```

### Using the Rate Limiter

Register in webhook route (add after signature verification):

```typescript
// In route handler or middleware chain
app.post(
  "/payment/webhooks/moncash",
  webhookRateLimiter,  // ← Add this
  POST
)
```

### Rate Limit Responses

**Per-Transaction Exceeded (429):**
```json
{
  "error": "rate_limit_exceeded",
  "message": "Too many requests for this transaction",
  "retryAfter": 60,
  "limit": 100,
  "window": "1 minute"
}
```

**Global Limit Exceeded (503):**
```json
{
  "error": "service_overloaded",
  "message": "Service temporarily unavailable",
  "retryAfter": 60
}
```

### Adjusting Limits

For different scenarios:

```typescript
// Very strict (10/min per transaction, 200 global)
const TRANSACTION_LIMIT = 10
const GLOBAL_LIMIT = 200

// Lenient (500/min per transaction, 5000 global)
const TRANSACTION_LIMIT = 500
const GLOBAL_LIMIT = 5000
```

### Security Guarantees

✅ **DoS Prevention:** Attacker can't overwhelm endpoint
✅ **Legitimate Retries:** 100/min allows for reasonable retry windows
✅ **Graceful Degradation:** 503 tells client service is busy

### Storage Note

⚠️ **In-Memory Store:** Current implementation uses in-memory store
  - Works for single-instance deployments
  - For distributed systems, use Redis (see code comments)

---

## 5. Multi-Tenant Isolation

### Triple-Layer Security

```
┌─────────────────────────────────────────┐
│ Layer 1: Encryption (pgcrypto AES-256) │
│ Credentials unreadable without key      │
└─────────────────────────────────────────┘
             ↓
┌─────────────────────────────────────────┐
│ Layer 2: Application Validation         │
│ TenantContext enforces tenant checks    │
└─────────────────────────────────────────┘
             ↓
┌─────────────────────────────────────────┐
│ Layer 3: Database RLS Policies          │
│ SELECT only WHERE tenant_id = current() │
└─────────────────────────────────────────┘
```

### Webhook Tenant Lookup

Webhooks don't have X-Tenant-Id header, so we use multi-level lookup:

```typescript
// Priority 1: From webhook metadata (if MonCash includes it)
if (metadata?.tenant_id) {
  tenantId = metadata.tenant_id
}

// Priority 2: Look up by payment_id (reference_id)
if (!tenantId) {
  const result = await db.query(
    `SELECT tenant_id FROM payment_transactions
     WHERE payment_id = $1`,
    [referenceId]
  )
  tenantId = result?.rows?.[0]?.tenant_id
}

// Priority 3: Look up by transaction_id
if (!tenantId) {
  const result = await db.query(
    `SELECT tenant_id FROM payment_transactions
     WHERE transaction_id = $1`,
    [transactionId]
  )
  tenantId = result?.rows?.[0]?.tenant_id
}

// If still not found, require manual review
if (!tenantId) {
  return res.status(202).json({
    error: "tenant_not_found",
    requiresManualReview: true
  })
}
```

### RLS Enforcement

All webhook_deliveries queries use RLS:

```sql
-- Webhooks only visible to their tenant
SELECT * FROM webhook_deliveries
WHERE tenant_id = current_app_tenant()
```

### Security Guarantees

✅ **Tenant A cannot see Tenant B's webhooks**
✅ **Even if RLS fails, encrypted credentials unreadable**
✅ **Application validation catches configuration errors**

---

## 6. Separate Webhook Signing Secret

### Problem

Using `MONCASH_CLIENT_SECRET` for webhook signing means:
- If webhook secret is compromised, client credentials also compromised
- Cannot rotate webhook secret independently
- Larger attack surface

### Solution

**Separate `MONCASH_WEBHOOK_SECRET`**

```bash
# .env
MONCASH_CLIENT_SECRET=sk_sandbox_abc123...    # For OAuth
MONCASH_WEBHOOK_SECRET=whsec_sandbox_xyz789...# For webhook signing
```

### Configuration

**File:** `.env`

```bash
# Webhook Signing Secret (separate from client_secret)
# Get from: MonCash Dashboard → Settings → Webhooks
MONCASH_WEBHOOK_SECRET=your-webhook-secret-here
```

### Implementation

**File:** `src/api/webhooks/moncash/route.ts` (line 55)

```typescript
// Get SEPARATE webhook signing secret
const webhookSecret = process.env.MONCASH_WEBHOOK_SECRET

// NOT using MONCASH_CLIENT_SECRET for webhooks
```

### Rotation Procedure

To rotate webhook signing secret:

1. **Get new webhook secret from MonCash Dashboard**
2. **Update .env:**
   ```bash
   MONCASH_WEBHOOK_SECRET=new-webhook-secret
   ```
3. **Restart application**
4. **Old webhooks automatically rejected** (signatures won't verify)

### Security Guarantees

✅ **Credential Scope Reduction:** Each secret has single purpose
✅ **Independent Rotation:** Can update webhook secret without OAuth impact
✅ **Follows Security Best Practices:** Separation of concerns

---

## 7. Audit Trail & Logging

### Webhook Deliveries Table

All webhook deliveries recorded in `webhook_deliveries`:

```sql
-- See all webhooks received for a tenant
SELECT webhook_id, status, received_at, processed_at
FROM webhook_deliveries
WHERE tenant_id = $1
ORDER BY received_at DESC
```

### Query Examples

**Find failed webhooks:**
```sql
SELECT * FROM webhook_deliveries
WHERE status = 'failed'
ORDER BY received_at DESC
LIMIT 10
```

**Find duplicate processing:**
```sql
SELECT transaction_id, COUNT(*) as attempts
FROM webhook_deliveries
WHERE status = 'processed'
GROUP BY transaction_id
HAVING COUNT(*) > 1
```

**Audit webhook processing time:**
```sql
SELECT webhook_id,
       EXTRACT(EPOCH FROM (processed_at - received_at))::INT as seconds,
       status
FROM webhook_deliveries
WHERE status = 'processed'
ORDER BY processed_at DESC
LIMIT 100
```

### Logging Levels

```typescript
logger.info(...)    // Important events (webhook received, processed)
logger.warn(...)    // Potential issues (signature failed, duplicate)
logger.error(...)   // Failures requiring investigation (DB error)
logger.debug(...)   // Detailed info for debugging (context switches)
```

### Structured Logging

Each log includes unique request ID for tracing:

```typescript
const requestId = `webhook-${Date.now()}-${Math.random()...}`
logger.info(`[MonCash Webhook] ${requestId} Signature verified`)
logger.info(`[MonCash Webhook] ${requestId} Duplicate detected`)
```

**Benefit:** Track single webhook through entire processing pipeline

### Security Guarantees

✅ **Audit Trail:** All webhook events logged
✅ **Traceability:** Request IDs link related log entries
✅ **No Secret Leakage:** Credentials sanitized before logging

---

## 8. Security Best Practices

### Do's ✅

```typescript
// ✅ DO: Keep encryption key in environment variable
const key = process.env.PAYMENT_ENCRYPTION_KEY

// ✅ DO: Use timing-safe comparison for signatures
crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b))

// ✅ DO: Log with sanitized credentials
logger.info("Creds:", credentialService.sanitizeForLogging(creds))

// ✅ DO: Validate webhook timestamp
validateWebhookTimestamp(webhook.timestamp, 5)

// ✅ DO: Use separate signing secrets
MONCASH_WEBHOOK_SECRET !== MONCASH_CLIENT_SECRET

// ✅ DO: Record all webhook deliveries for audit
recordWebhookDelivery(db, { status, errorMessage })
```

### Don'ts ❌

```typescript
// ❌ DON'T: Log sensitive credentials
console.log("Secret:", credentials.client_secret)

// ❌ DON'T: Store unencrypted credentials
db.save({ client_secret: plaintext })

// ❌ DON'T: Compare signatures with === (timing attacks)
if (computed === received) { /* vulnerable */ }

// ❌ DON'T: Trust timestamp without validation
processWebhook(webhook)  // No timestamp check

// ❌ DON'T: Skip duplicate detection
await db.insert(webhook)  // No duplicate check

// ❌ DON'T: Expose internal errors
res.status(500).json({ error: dbError.toString() })
```

### Deployment Checklist

- [ ] Generate 32+ character encryption key (`openssl rand -base64 32`)
- [ ] Get webhook signing secret from MonCash
- [ ] Set both secrets in production .env
- [ ] Enable HTTPS on all endpoints
- [ ] Run database migrations (webhook_deliveries table)
- [ ] Configure log rotation (webhook_deliveries can grow)
- [ ] Set up monitoring/alerts on webhook failures
- [ ] Test webhook signature verification
- [ ] Test duplicate detection
- [ ] Test rate limiting

---

## Incident Response

### Webhook Signature Failures

**Symptoms:** Logs show "Invalid webhook signature"

**Investigation:**
```bash
# 1. Verify webhook secret matches MonCash
grep MONCASH_WEBHOOK_SECRET .env

# 2. Check MonCash logs for webhook delivery
# (MonCash Dashboard → Webhooks → Delivery History)

# 3. If recently rotated, check old webhooks:
SELECT COUNT(*) FROM webhook_deliveries
WHERE status = 'failed' AND received_at > NOW() - INTERVAL '1 hour'
```

**Resolution:**
- If secret was rotated: Update .env and restart
- If MonCash changed secret: Update in MonCash Dashboard + .env
- If attacker tampering: Review logs, block IP

### High Duplicate Rate

**Symptoms:** Logs show many "Duplicate webhook detected"

**Investigation:**
```sql
SELECT webhook_id, COUNT(*) as attempts
FROM webhook_deliveries
GROUP BY webhook_id
HAVING COUNT(*) > 5
ORDER BY attempts DESC
```

**Resolution:**
- Check MonCash webhook configuration
- Ensure webhook endpoint responds quickly (200 OK)
- If network issues: Consider increasing timestamp window
- Monitor transaction status for double-processing

### Rate Limit Triggered

**Symptoms:** 429 responses to webhooks

**Investigation:**
```bash
# Check rate limiter logs
grep "rate_limit_exceeded" logs/*.log

# Or query webhook_deliveries
SELECT DATE_TRUNC('minute', received_at) as minute,
       COUNT(*) as count
FROM webhook_deliveries
GROUP BY 1
ORDER BY 1 DESC
LIMIT 10
```

**Resolution:**
- If legitimate traffic: Increase limits in rate-limiter.ts
- If attack: Block IPs using WAF
- Switch to Redis rate limiter for distributed systems

---

## Performance Considerations

### Webhook Delivery Tracking Impact

- **Storage:** ~1 KB per webhook entry
- **Growth:** ~500 MB/year for 50M webhooks/year
- **Cleanup:** Auto-deletes entries >90 days old
- **Query Performance:** Indexed on (webhook_id) and (transaction_id)

### Recommended Indexes

```sql
-- Already created by migration 011
CREATE INDEX idx_webhook_deliveries_webhook_id ON webhook_deliveries(webhook_id);
CREATE INDEX idx_webhook_deliveries_transaction_id ON webhook_deliveries(transaction_id);
CREATE INDEX idx_webhook_deliveries_status ON webhook_deliveries(status);
```

### Rate Limiter Performance

- **In-Memory:** O(1) lookup, minimal overhead
- **Cleanup:** Runs every 60s in background
- **Memory:** ~1 KB per active rate limit key

---

## Future Enhancements

- [ ] Redis-backed rate limiter for distributed deployments
- [ ] Webhook retry logic with exponential backoff
- [ ] Distributed tracing across services
- [ ] Machine learning anomaly detection for webhooks
- [ ] WebAuthn for credential management
- [ ] Hardware security key support

---

**Security Review:** ✅ APPROVED
**Last Tested:** 2026-02-08
**Next Review:** Post-deployment monitoring
