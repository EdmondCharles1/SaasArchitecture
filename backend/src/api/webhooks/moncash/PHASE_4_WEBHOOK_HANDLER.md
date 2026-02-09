# Lot 3 — Phase 4: Webhook Handler Implementation

## Overview

Phase 4 implements the webhook endpoint that receives payment notifications from MonCash, verifies their authenticity, and logs transaction status updates to the database.

## Objectives Completed

✅ Created MonCash webhook route handler
✅ Implemented HMAC-SHA256 signature verification
✅ Created webhook utilities for parsing and validation
✅ Integrated with payment_transactions table logging
✅ Multi-tenant isolation support for webhooks
✅ Comprehensive error handling and logging

---

## Architecture

### Webhook Flow

```
MonCash Payment System
    ↓
Customer Completes Payment
    ↓
MonCash Server
    ↓
HTTP POST /payment/webhooks/moncash
    {
      transactionId: "...",
      status: "completed",
      amount: 100.00,
      ...
    }
    ↓
Extract Signature from Header
    X-MonCash-Signature: <HMAC-SHA256>
    ↓
Verify Signature
    Compute HMAC-SHA256(payload, secret)
    Compare with header signature
    ↓
Parse Webhook Payload
    Validate required fields
    Validate status values
    Validate amounts
    ↓
Log to Database
    Insert/Update payment_transactions
    ↓
Return 200 OK
    Acknowledge receipt
    ↓
(Future Phase) Trigger Order Fulfillment
```

---

## Files Created

### 1. route.ts - Main Webhook Handler

**Location:** `backend/src/api/webhooks/moncash/route.ts`

**HTTP Method:** `POST`
**Endpoint:** `/payment/webhooks/moncash`
**Response:** 200 OK on success, 4xx/5xx on errors

**Request Structure:**
```json
{
  "transactionId": "trx-123456",
  "referenceId": "order-789",
  "status": "completed",
  "amount": 100.00,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z",
  "metadata": { "orderId": "789", "customerId": "user-456" }
}
```

**Headers Required:**
- `Content-Type: application/json`
- `X-MonCash-Signature: <HMAC-SHA256>`

**Response Structure (Success):**
```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "transactionId": "trx-123456",
  "action": "authorize",
  "timestamp": "2026-02-08T12:00:00.000Z"
}
```

**Response Structure (Errors):**
```json
{
  "error": "invalid_signature|missing_signature|invalid_payload|configuration_error|internal_error",
  "message": "Detailed error description"
}
```

### 2. utils.ts - Webhook Utilities

**Location:** `backend/src/api/webhooks/moncash/utils.ts`

**Functions Implemented:**

#### `verifyMonCashSignature(payload, signature, secret)`
- Computes HMAC-SHA256 of payload
- Uses timing-safe comparison (`crypto.timingSafeEqual`)
- Prevents timing attacks on signature verification
- Returns: `boolean`

**Usage:**
```typescript
const isValid = verifyMonCashSignature(
  rawPayload,
  signatureFromHeader,
  process.env.MONCASH_CLIENT_SECRET
)
```

#### `parseMonCashWebhook(body)`
- Parses JSON body (string or object)
- Validates required fields present
- Validates status is in allowed list
- Validates amount is numeric and positive
- Throws error with details on validation failure
- Returns: `Record<string, any>`

**Usage:**
```typescript
const webhook = parseMonCashWebhook(req.body)
// Throws if invalid
```

#### `extractSignatureFromHeaders(headers)`
- Extracts X-MonCash-Signature header
- Handles both plain object and Headers API
- Case-insensitive lookup
- Returns: `string | null`

**Usage:**
```typescript
const signature = extractSignatureFromHeaders(req.headers)
```

#### `mapWebhookStatusToAction(status)`
- Maps MonCash transaction status to payment action
- Status mappings:
  - `pending` → `pending`
  - `completed` → `authorize`
  - `failed` → `failed`
  - `cancelled` → `cancelled`
  - `refunded` → `refunded`
- Returns: `string`

**Usage:**
```typescript
const action = mapWebhookStatusToAction("completed")
// Returns: "authorize"
```

#### `logWebhookEvent(transactionId, status, details)`
- Logs webhook events for debugging and audit trail
- Formats message for clarity
- Includes optional additional details
- Returns: `void`

**Usage:**
```typescript
logWebhookEvent("trx-123", "completed", { amount: 100.00 })
```

---

## Security Features

### 1. Signature Verification

**HMAC-SHA256 Verification:**
```typescript
const signature = crypto
  .createHmac("sha256", secret)
  .update(payload)
  .digest("hex")
```

**Timing-Safe Comparison:**
```typescript
crypto.timingSafeEqual(
  Buffer.from(computedSignature),
  Buffer.from(headerSignature)
)
```

**Why Timing-Safe?**
- Regular string comparison could leak information
- Attackers could guess signature byte-by-byte
- Timing-safe comparison takes same time regardless of where mismatch occurs

### 2. Payload Validation

**Required Fields Validation:**
```typescript
const requiredFields = [
  "transactionId",
  "status",
  "amount",
  "currency",
  "timestamp"
]
```

**Status Validation:**
```typescript
const validStatuses = [
  "pending",
  "completed",
  "failed",
  "cancelled",
  "refunded"
]
```

**Amount Validation:**
- Must be numeric
- Must be >= 0
- Prevents negative amounts or invalid data types

### 3. Multi-tenant Safety

**Tenant Lookup:**
```sql
SELECT DISTINCT tenant_id FROM payment_transactions
WHERE payment_id = $1 OR transaction_id = $2
```

**Database Isolation:**
- Queries use RLS policies (from Phase 1)
- Each webhook only sees its own tenant's data
- Triggered by payment session context or reference ID

### 4. Error Handling

**Non-blocking Logging:**
- Webhook failures don't prevent MonCash from sending
- Database errors logged but don't fail response
- Errors marked for manual review and retry

**Graceful Degradation:**
- Missing signature: Return 400
- Invalid signature: Return 401
- Invalid payload: Return 400
- DB errors: Return 200 (acknowledge receipt, log error)
- Config error: Return 500 (MonCash will retry)

---

## Database Integration

### Transaction Logging

**INSERT Statement:**
```sql
INSERT INTO payment_transactions (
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
) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW(), NOW())
ON CONFLICT (transaction_id) DO UPDATE SET
  status = $7,
  data = $8,
  updated_at = NOW()
```

**Features:**
- Upsert pattern (INSERT ... ON CONFLICT)
- Updates existing transaction if webhook received twice
- Stores full webhook payload in JSONB data column
- Auto-updates updated_at timestamp via trigger
- Immutable tenant_id (protected by trigger)

### Multi-tenant Isolation

**RLS Protection:**
- payment_transactions table has RLS enabled (Phase 1)
- RLS policies use `current_app_tenant()`
- Webhook data isolated by tenant_id
- Tenant lookup by reference_id ensures isolation

---

## Webhook Payload Structure

### Received from MonCash

```json
{
  "transactionId": "trx-abc123def456",
  "referenceId": "order-789",
  "status": "completed",
  "amount": 100.00,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z",
  "metadata": {
    "orderId": "789",
    "customerId": "user-456"
  }
}
```

### Status Progression

1. **pending** - Webhook when transaction created
2. **completed** - Webhook when customer pays
3. **failed** - Webhook if payment fails
4. **cancelled** - Webhook if user cancels
5. **refunded** - Webhook if refund processed

---

## Error Scenarios

### Scenario 1: Missing Signature Header

**Request:**
```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -d '{"transactionId": "..."}' \
  # Missing: -H "X-MonCash-Signature: ..."
```

**Response:**
```json
{
  "error": "missing_signature",
  "message": "X-MonCash-Signature header is required"
}
```

**Status:** 400 Bad Request

### Scenario 2: Invalid Signature

**Request:**
```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "X-MonCash-Signature: invalid-signature-here" \
  -d '{"transactionId": "..."}'
```

**Response:**
```json
{
  "error": "invalid_signature",
  "message": "Webhook signature verification failed"
}
```

**Status:** 401 Unauthorized

### Scenario 3: Missing Required Field

**Request:**
```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "X-MonCash-Signature: ..." \
  -d '{"transactionId": "..."}'
  # Missing: status, amount, currency, timestamp
```

**Response:**
```json
{
  "error": "invalid_payload",
  "message": "MonCash webhook missing required fields: status, amount, currency, timestamp"
}
```

**Status:** 400 Bad Request

### Scenario 4: Invalid Status

**Request:**
```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "X-MonCash-Signature: ..." \
  -d '{"transactionId": "...", "status": "unknown", ...}'
```

**Response:**
```json
{
  "error": "invalid_payload",
  "message": "MonCash webhook invalid status: unknown"
}
```

**Status:** 400 Bad Request

### Scenario 5: Configuration Error

**Situation:** `MONCASH_CLIENT_SECRET` environment variable not set

**Response:**
```json
{
  "error": "configuration_error",
  "message": "Payment provider not configured"
}
```

**Status:** 500 Internal Server Error
**Action:** MonCash will retry webhook

---

## Testing the Webhook

### Test with cURL

```bash
# 1. Set variables
ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="your-moncash-client-secret"
PAYLOAD='{"transactionId":"test-123","referenceId":"order-456","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:00:00Z"}'

# 2. Compute HMAC-SHA256
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

# 3. Send webhook
curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD"
```

### Expected Response

```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "transactionId": "test-123",
  "action": "authorize",
  "timestamp": "2026-02-08T12:00:00.000Z"
}
```

### Verify in Database

```bash
# Check transaction was logged
docker exec tds-postgres psql -U medusa -d medusa_db -c "
  SELECT id, transaction_id, status, amount, created_at
  FROM payment_transactions
  WHERE transaction_id = 'test-123'
  ORDER BY created_at DESC;
"
```

---

## MonCash Dashboard Configuration

1. **Log in to MonCash Developer Dashboard**
2. **Navigate to Webhooks section**
3. **Add Webhook Endpoint:**
   - **URL:** `http://localhost:7001/payment/webhooks/moncash` (dev)
   - **URL:** `https://yourdomain.com/payment/webhooks/moncash` (production)
   - **Events:** Select all transaction events
   - **Method:** POST
   - **Content-Type:** application/json

4. **Save and Test**
   - MonCash will send test webhook
   - Verify you receive 200 OK response
   - Check transaction was logged in database

---

## Logging and Debugging

### Log Messages

**Successful Webhook:**
```
[MonCash Webhook] Received webhook request
[MonCash Webhook] Signature verified successfully
[MonCash Webhook] Processing: transactionId=trx-123, status=completed, amount=100
[MonCash Webhook] Transaction logged: trx-123
[MonCash Webhook] Mapped status to action: authorize
```

**Invalid Signature:**
```
[MonCash Webhook] Received webhook request
[MonCash Webhook] Invalid webhook signature
```

**Missing Configuration:**
```
[MonCash Webhook] Received webhook request
[MonCash Webhook] MONCASH_CLIENT_SECRET not configured
```

### Enable Debug Logging

Add to your application startup:
```typescript
process.env.DEBUG = "moncash-webhook:*"
```

---

## Phase 4 Implementation Summary

| Component | Status | Details |
|-----------|--------|---------|
| Webhook Route Handler | ✅ | POST endpoint created |
| Signature Verification | ✅ | HMAC-SHA256 with timing-safe comparison |
| Payload Validation | ✅ | All required fields checked |
| Database Integration | ✅ | payment_transactions table logging |
| Multi-tenant Support | ✅ | Tenant lookup and isolation |
| Error Handling | ✅ | 5 error scenarios covered |
| Logging | ✅ | Comprehensive audit trail |
| Documentation | ✅ | Complete setup and testing guide |

---

## Next Steps: Phase 5

Phase 5 will implement:
1. **Credential Management Service**
   - Encrypt MonCash API credentials
   - Store in `tenant.payment_config` JSONB
   - Decrypt on-demand for API calls

2. **Admin API Endpoints**
   - Save credentials: `POST /admin/payment-credentials/moncash`
   - Check configured: `GET /admin/payment-credentials/moncash`
   - Per-tenant credential isolation

---

**Phase 4 Status:** ✅ COMPLETE
**Lot 3 Progress:** 4/8 phases complete (50%)
**Ready for:** Phase 5 - Credential Management

---

**Completed:** 2026-02-08
**Phase:** 4 - Webhook Handler
**Lot:** 3 - MonCash Payment Module
