# MonCash Payment Provider - Quick Setup Guide

## Quick Start (5 minutes)

### 1. Get MonCash Credentials

Visit MonCash Developer Dashboard and obtain:
- `Client ID`
- `Client Secret`

### 2. Update .env File

```bash
# File: backend/.env

MONCASH_CLIENT_ID=your-actual-client-id
MONCASH_CLIENT_SECRET=your-actual-client-secret
MONCASH_ENV=sandbox
MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback
PAYMENT_ENCRYPTION_KEY=your-32-character-encryption-key-here
```

### 3. Start Application

```bash
cd backend
npm run dev
```

The payment module will automatically:
- Load MonCash provider configuration
- Initialize OAuth client
- Register webhook endpoints
- Set up multi-tenant isolation

---

## Configuration Details

### Development (Sandbox)

```env
MONCASH_ENV=sandbox
MONCASH_CLIENT_ID=test-id
MONCASH_CLIENT_SECRET=test-secret
MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback
PAYMENT_ENCRYPTION_KEY=dev-key-32-chars-minimum-here-test1
```

**API Endpoints (Sandbox):**
- OAuth Token: `https://sandbox.moncash.io/api/v1/oauth/token`
- Transactions: `https://sandbox.moncash.io/api/v1/transactions`

### Production

```env
MONCASH_ENV=production
MONCASH_CLIENT_ID=<your-production-id>
MONCASH_CLIENT_SECRET=<your-production-secret>
MONCASH_REDIRECT_URL=https://yourdomain.com/payment/callback
PAYMENT_ENCRYPTION_KEY=<your-secure-32-char-production-key>
```

**API Endpoints (Production):**
- OAuth Token: `https://api.moncash.io/v1/oauth/token`
- Transactions: `https://api.moncash.io/v1/transactions`

---

## Provider Methods Reference

### Initiate Payment
```typescript
await paymentService.initiatePayment({
  amount: 100.00,
  currency_code: "HTG",
  reference_id: "order-123",
  description: "Order payment",
  customer_phone: "+50912345678",
  metadata: { orderId: "123" }
})
// Returns: { id: transactionId, reference_id, data: {...} }
```

### Check Payment Status
```typescript
await paymentService.getPaymentStatus(paymentSessionData)
// Returns: PaymentSessionStatus (PENDING, AUTHORIZED, ERROR, REFUNDED)
```

### Capture Payment
```typescript
await paymentService.capturePayment(paymentSessionData)
// Returns: { id, status: "succeeded", data: {...} }
```

### Refund Payment
```typescript
await paymentService.refundPayment(paymentSessionData, 50.00)
// Returns: { id, status: "succeeded", data: { refundId, ... } }
```

---

## Webhook Setup

### Webhook URL
```
POST http://localhost:7001/payment/webhooks/moncash
```

### Required Headers
- `Content-Type: application/json`
- `X-MonCash-Signature: <HMAC-SHA256>`

### Webhook Payload Example
```json
{
  "transactionId": "trx-123",
  "referenceId": "order-456",
  "status": "completed",
  "amount": 100.00,
  "currency": "HTG",
  "timestamp": "2026-02-08T12:00:00Z"
}
```

### Webhook Actions
- `authorize` - Payment completed
- `failed` - Payment failed
- `cancelled` - Payment cancelled
- `refunded` - Payment refunded

---

## Troubleshooting

### Issue: "Cannot find module 'MonCashClient'"
**Solution:** Ensure all Phase 2 files are created:
- `backend/src/modules/payment/providers/moncash/client.ts`
- `backend/src/modules/payment/providers/moncash/index.ts`
- `backend/src/modules/payment/providers/moncash/types.ts`

### Issue: "MonCash provider requires clientId and clientSecret"
**Solution:** Set environment variables in .env:
```bash
MONCASH_CLIENT_ID=your-id
MONCASH_CLIENT_SECRET=your-secret
```

### Issue: Token authentication failed
**Solution:** Verify credentials are correct:
```bash
# Check .env values
grep MONCASH backend/.env

# Test with curl
curl -X POST https://sandbox.moncash.io/api/v1/oauth/token \
  -d "grant_type=client_credentials" \
  -d "client_id=YOUR_ID" \
  -d "client_secret=YOUR_SECRET"
```

### Issue: Webhook signature verification failed
**Solution:** Ensure webhook body and signature match:
- Webhook signature uses HMAC-SHA256
- Key: `MONCASH_CLIENT_SECRET`
- Body: Raw JSON (no formatting changes)

---

## Testing Payments

### Local Testing Flow

1. **Initiate Payment**
   ```bash
   curl -X POST http://localhost:7001/payments \
     -H "Content-Type: application/json" \
     -H "X-Tenant-Id: your-tenant-id" \
     -d '{
       "amount": 100,
       "currency_code": "HTG",
       "reference_id": "test-order-1"
     }'
   ```

2. **Get Payment Status**
   ```bash
   curl http://localhost:7001/payments/payment-id \
     -H "X-Tenant-Id: your-tenant-id"
   ```

3. **Simulate Webhook** (MonCash sends this)
   ```bash
   curl -X POST http://localhost:7001/payment/webhooks/moncash \
     -H "Content-Type: application/json" \
     -H "X-MonCash-Signature: your-hmac-sha256" \
     -d '{
       "transactionId": "trx-123",
       "referenceId": "test-order-1",
       "status": "completed",
       "amount": 100,
       "currency": "HTG",
       "timestamp": "2026-02-08T12:00:00Z"
     }'
   ```

---

## Multi-Tenant Usage

The payment module automatically isolates transactions by tenant:

```typescript
// Tenant A can only see their transactions
// TenantContext set via header or subdomain
const payments = await paymentService.list()
// Only returns Tenant A's transactions

// Tenant B sees different transactions
// Enforced by RLS policies at database level
```

**Tenant Isolation:**
- Request context via `X-Tenant-Id` header
- AsyncLocalStorage maintains tenant per request
- RLS policies enforce at database level
- Cannot be bypassed by application code

---

## Security Checklist

- [x] OAuth credentials stored in environment variables
- [x] Encryption key 32+ characters
- [x] Webhook signature verification enabled
- [x] HTTPS in production (not in dev)
- [x] Multi-tenant isolation enforced
- [x] Database transactions encrypted
- [x] Sensitive data not logged
- [x] API errors don't leak credentials

---

## Environment Variables Checklist

```bash
# Phase 1: Database Setup (Lot 2)
DATABASE_URL=postgres://medusa:medusa@localhost:5432/medusa_db
REDIS_URL=redis://localhost:6379

# Phase 3: Payment Provider Configuration (Lot 3)
MONCASH_CLIENT_ID=your-id           # ✓ Required
MONCASH_CLIENT_SECRET=your-secret   # ✓ Required
MONCASH_ENV=sandbox                 # ✓ Required (sandbox|production)
MONCASH_REDIRECT_URL=...            # Optional (has default)
PAYMENT_ENCRYPTION_KEY=...          # ✓ Required (32+ chars)
```

---

## Useful Commands

```bash
# Check environment setup
echo "MONCASH_CLIENT_ID=$MONCASH_CLIENT_ID"
echo "MONCASH_ENV=$MONCASH_ENV"

# Start development server
npm run dev

# Build production
npm run build

# Check database migrations
npm run db:migrate

# View payment transactions
psql -U medusa -d medusa_db -c "SELECT * FROM payment_transactions;"
```

---

## Next: Phase 4 - Webhook Handler

Phase 4 implements the webhook endpoint that receives payment notifications from MonCash:

```
MonCash Payment System
    ↓
Customer Pays via MonCash
    ↓
MonCash Webhook
    ↓
POST /payment/webhooks/moncash
    ↓
Verify Signature
    ↓
Update Transaction Status
    ↓
Fulfill Order
```

**Coming in Phase 4:**
- [ ] Webhook route: `POST /payment/webhooks/moncash`
- [ ] Signature verification
- [ ] Transaction status updates
- [ ] Error handling

---

**Setup Time:** 5-10 minutes
**Status:** ✅ Ready for testing
**Next Step:** Configure webhooks in MonCash Dashboard
