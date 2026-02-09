# Lot 3 — Phase 2: MonCash Provider Service Implementation

## Overview

Phase 2 implements the core MonCash payment provider service that extends MedusaJS's `AbstractPaymentProvider`. This provider handles all payment processing operations including transaction initiation, authorization, capture, refunds, and webhook processing.

## Objectives Completed

✅ Created MonCash Type Definitions (`types.ts`)
✅ Implemented MonCash HTTP Client (`client.ts`)
✅ Developed MonCashProviderService extending AbstractPaymentProvider (`index.ts`)
✅ Registered provider in medusa-config.ts
✅ Configured environment variables support

---

## Component Architecture

### 1. Type Definitions (`types.ts`)

**Interfaces Defined:**
- `MonCashPaymentData` - Payment session data structure
- `MonCashConfig` - Provider configuration
- `MonCashWebhookPayload` - Webhook notification structure
- `MonCashTokenResponse` - OAuth token response
- `MonCashTransactionResponse` - Transaction creation response
- `MonCashStatusResponse` - Transaction status response
- `MonCashRefundResponse` - Refund operation response
- `MonCashErrorResponse` - API error structure

**Enums:**
- `MonCashStatus` - Transaction states (pending, completed, failed, cancelled, refunded)

**Purpose:** Provides type safety for all MonCash interactions

---

### 2. MonCash HTTP Client (`client.ts`)

**Class:** `MonCashClient`

**Features:**
- OAuth 2.0 Client Credentials authentication
- Token caching with automatic refresh (5-minute buffer)
- Environment-specific URLs (sandbox vs. production)
- HMAC-SHA256 webhook signature verification
- Timing-safe comparison to prevent timing attacks

**Methods:**

| Method | Purpose |
|--------|---------|
| `getAccessToken()` | Get or refresh OAuth access token |
| `createTransaction()` | Initiate new payment transaction |
| `getTransactionStatus()` | Query transaction status |
| `captureTransaction()` | Capture previously authorized payment |
| `refundTransaction()` | Process full or partial refund |
| `cancelTransaction()` | Cancel pending transaction |
| `verifyWebhookSignature()` | Validate webhook authenticity |

**Example Usage:**
```typescript
const client = new MonCashClient({
  environment: "sandbox",
  clientId: "your-client-id",
  clientSecret: "your-client-secret",
});

const transaction = await client.createTransaction(
  100.00,           // amount
  "order-123",      // referenceId
  "Order Payment",  // description
  "+50912345678"    // customerPhoneNumber
);
```

---

### 3. MonCash Provider Service (`index.ts`)

**Class:** `MonCashProviderService extends AbstractPaymentProvider`

**Identifier:** `"moncash"`

**Implemented Methods (10 Required):**

#### Payment Lifecycle Methods

1. **`initiatePayment()`**
   - Called when customer starts checkout
   - Creates MonCash transaction
   - Returns payment session with transaction ID
   - Status: ✅ Implemented

   ```typescript
   Input: {
     amount, currency_code, reference_id,
     description, customer_phone, metadata
   }
   Output: {
     id: transactionId,
     reference_id,
     data: MonCashPaymentData
   }
   ```

2. **`authorizePayment()`**
   - Verifies transaction completion
   - Checks transaction status is "completed"
   - Returns authorization confirmation
   - Status: ✅ Implemented

3. **`capturePayment()`**
   - Captures already-authorized payment
   - Calls MonCash capture endpoint
   - Returns capture confirmation
   - Status: ✅ Implemented

4. **`refundPayment()`**
   - Processes full or partial refunds
   - Takes refund amount as parameter
   - Returns refund confirmation
   - Status: ✅ Implemented

5. **`cancelPayment()`**
   - Cancels pending/authorized transactions
   - Releases reserved funds
   - Returns cancellation confirmation
   - Status: ✅ Implemented

6. **`deletePayment()`**
   - Cleans up payment session
   - Cancels pending transactions
   - Best-effort operation
   - Status: ✅ Implemented

#### Query Methods

7. **`retrievePayment()`**
   - Gets detailed payment information
   - Queries MonCash for transaction details
   - Returns full payment data
   - Status: ✅ Implemented

8. **`updatePayment()`**
   - Updates payment session metadata
   - MonCash doesn't support transaction updates
   - Returns updated payment data
   - Status: ✅ Implemented

9. **`getPaymentStatus()`**
   - Maps MonCash status to MedusaJS PaymentSessionStatus
   - Status mappings:
     - `completed` → `AUTHORIZED`
     - `pending` → `PENDING`
     - `failed` / `cancelled` → `ERROR`
     - `refunded` → `REFUNDED`
   - Status: ✅ Implemented

#### Webhook Processing

10. **`getWebhookActionAndData()`**
    - Processes webhook notifications from MonCash
    - Verifies HMAC-SHA256 signature
    - Maps transaction status to actions (authorize, failed, cancelled, refunded)
    - Returns action type and transaction data
    - Status: ✅ Implemented

**Configuration:**
```typescript
// In medusa-config.ts
{
  resolve: "./src/modules/payment/providers/moncash",
  id: "moncash",
  options: {
    environment: "sandbox" | "production",
    clientId: string,
    clientSecret: string,
    redirectUrl: string,
    encryptionKey: string,
  }
}
```

---

## Integration Points

### MedusaJS AbstractPaymentProvider
- Extends base payment provider interface
- Implements all 10 required methods
- Uses PaymentSessionStatus enum for state transitions
- Leverages PaymentProviderError for error handling
- Integrates with Logger for audit trail

### Logger Integration
```typescript
this.logger_?.info("MonCash payment initiated: " + id)
this.logger_?.error("MonCash initiation failed: " + error)
```

### Error Handling
```typescript
// Specific provider errors
throw new PaymentProviderError("MonCash: ...")

// Check if error is from provider
if (isPaymentProcessorError(error)) {
  // Handle appropriately
}
```

---

## Transaction Flow

### Payment Initiation
```
Customer Checkout
    ↓
initiatePayment()
    ↓
MonCashClient.createTransaction()
    ↓
MonCash API: POST /transactions/initiate
    ↓
Response: { transactionId, paymentUrl, expiresAt }
    ↓
Payment Session Created
```

### Payment Capture
```
Customer Completes Payment
    ↓
Webhook: POST /payment/webhooks/moncash
    ↓
getWebhookActionAndData()
    ↓
Verify Signature
    ↓
authorizePayment() → capturePayment()
    ↓
Order Fulfilled
```

### Refund Process
```
Refund Requested
    ↓
refundPayment(amount)
    ↓
MonCashClient.refundTransaction()
    ↓
MonCash API: POST /transactions/{id}/refund
    ↓
Refund Processed
```

---

## Security Measures

### 1. OAuth 2.0 Client Credentials
- Secure authentication with MonCash API
- Token caching with automatic refresh
- 5-minute buffer prevents token expiry

### 2. Webhook Signature Verification
- HMAC-SHA256 message authentication code
- Timing-safe comparison (`crypto.timingSafeEqual`)
- Prevents replay attacks and man-in-the-middle

### 3. Error Handling
- No sensitive data leaked in error messages
- Logging without exposing credentials
- Graceful degradation on API failures

### 4. Configuration Validation
- `validateConfig()` ensures required fields
- Fails fast on misconfiguration
- Clear error messages for debugging

---

## Environment Variables

```bash
# MonCash OAuth Credentials
MONCASH_CLIENT_ID=your-client-id
MONCASH_CLIENT_SECRET=your-client-secret

# Environment Selection
MONCASH_ENV=sandbox                    # or 'production'

# Redirect/Callback URL
MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback

# Encryption Key (for Phase 5)
PAYMENT_ENCRYPTION_KEY=your-32-char-key
```

---

## File Structure

```
backend/src/modules/payment/
├── index.ts                          # Payment module definition
├── providers/
│   └── moncash/
│       ├── index.ts                  # MonCashProviderService
│       ├── client.ts                 # MonCashClient (API client)
│       ├── types.ts                  # TypeScript interfaces
│       └── __tests__/               # Tests (Phase 7)
└── docs/
    └── PHASE_2_MONCASH_PROVIDER.md  # This file
```

---

## Status Mapping Reference

### MonCash Transaction Status → MedusaJS PaymentSessionStatus

| MonCash Status | MedusaJS Status | Meaning |
|---|---|---|
| pending | PENDING | Payment initiated, awaiting customer |
| completed | AUTHORIZED | Customer confirmed payment |
| failed | ERROR | Transaction failed |
| cancelled | ERROR | Transaction cancelled |
| refunded | REFUNDED | Payment refunded to customer |

---

## Error Scenarios

### Scenario 1: Missing Configuration
```
Error: "MonCash provider requires clientId and clientSecret configuration"
Resolution: Set MONCASH_CLIENT_ID and MONCASH_CLIENT_SECRET
```

### Scenario 2: Invalid Webhook Signature
```
Error: "Invalid MonCash webhook signature"
Resolution: Verify webhook comes from MonCash, check secret key
```

### Scenario 3: Transaction Not Found
```
Error: "MonCash: Transaction ID not found in payment session"
Resolution: Ensure initiatePayment() completed successfully
```

### Scenario 4: Token Expiration
```
Error: "Failed to get access token"
Resolution: Verify clientId/clientSecret, check MonCash service status
```

---

## Testing Endpoints

### Local Development
```bash
# Environment
MONCASH_ENV=sandbox
MONCASH_CLIENT_ID=test-client
MONCASH_CLIENT_SECRET=test-secret

# Endpoints (Sandbox)
Token: https://sandbox.moncash.io/api/v1/oauth/token
Transactions: https://sandbox.moncash.io/api/v1/transactions
```

### Webhook Testing
```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: computed-hmac-sha256" \
  -d '{
    "transactionId": "test-123",
    "referenceId": "order-456",
    "status": "completed",
    "amount": 100.00,
    "currency": "HTG",
    "timestamp": "2026-02-08T00:00:00Z"
  }'
```

---

## Phase 2 Completion Summary

| Component | Status | Details |
|---|---|---|
| Type Definitions | ✅ | All 8 interfaces + 1 enum |
| HTTP Client | ✅ | 7 methods + token caching + signature verification |
| Provider Service | ✅ | 10 required AbstractPaymentProvider methods |
| Module Registration | ✅ | Registered in medusa-config.ts |
| Environment Variables | ✅ | 5 variables configured |
| Error Handling | ✅ | PaymentProviderError implemented |
| Logging | ✅ | Integrated with MedusaJS logger |
| Webhook Processing | ✅ | HMAC signature verification |

**All Phase 2 objectives completed successfully.**

---

## Next Steps (Phase 3)

Phase 3 will:
- Register payment module in medusa-config.ts ✅ Done in this phase
- Add additional environment variable handling
- Create admin API endpoints for provider configuration

---

**Created:** 2026-02-08
**Lot:** 3 - MonCash Payment Module
**Phase:** 2 - MonCash Provider Service
**Status:** ✅ COMPLETE
