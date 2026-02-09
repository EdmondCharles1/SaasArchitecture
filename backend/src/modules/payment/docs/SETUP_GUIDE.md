# MonCash Payment Module - Setup & Configuration Guide

## Prerequisites

Before setting up the MonCash payment module, ensure you have:

- **Node.js** v18+ installed
- **PostgreSQL** v15+ running with pgcrypto extension
- **MedusaJS** v2.x framework installed
- **Docker** (optional, for local PostgreSQL)
- **MonCash Sandbox Account** (free)

---

## Step 1: Create MonCash Sandbox Account

### Register for Sandbox

1. Visit [MonCash Sandbox Portal](https://sandbox.moncash.ht)
2. Click "Create Account" and sign up as a merchant
3. Complete email verification
4. Configure your merchant profile:
   - Business name
   - Contact phone number
   - Website/application URL

### Get Sandbox Credentials

After account creation, navigate to **Settings → API Keys**:

- **Client ID:** Your unique merchant identifier (e.g., `app_abc123xyz`)
- **Client Secret:** Your authentication token (keep this secret!)
- **Redirect URL:** Your application's callback URL

**Example:**
```
Client ID:     app_sandbox_12345
Client Secret: sk_sandbox_abcdefghijk1234567890xyz
Redirect URL:  http://localhost:7001/payment/webhooks/moncash
```

---

## Step 2: Install Dependencies

### Add TypeScript Types (if needed)

```bash
npm install @medusajs/framework @medusajs/payment crypto-js
```

### Verify Installation

```bash
npm list @medusajs/framework
# Should show v2.x.x
```

---

## Step 3: Configure Environment Variables

### Create/Update `.env` File

```bash
# MonCash Configuration
MONCASH_CLIENT_ID=app_sandbox_12345
MONCASH_CLIENT_SECRET=sk_sandbox_abcdefghijk1234567890xyz

# MonCash Webhook Signing Secret (separate from client_secret!)
# CRITICAL: Get from MonCash Dashboard → Settings → Webhooks
MONCASH_WEBHOOK_SECRET=whsec_sandbox_your-webhook-signing-secret-here

# MonCash Environment
MONCASH_ENV=sandbox

# Encryption Key (generate using: openssl rand -base64 32)
PAYMENT_ENCRYPTION_KEY=your-32-character-encryption-key-here

# Server Configuration
MEDUSA_SERVER_PORT=7001
DATABASE_URL=postgresql://medusa:password@localhost:5432/medusa_db
```

### Get Webhook Signing Secret

**IMPORTANT:** Webhook signing secret is SEPARATE from Client Secret for security

1. Login to [MonCash Sandbox Dashboard](https://sandbox.moncash.ht)
2. Navigate to **Settings → Webhooks**
3. Find your webhook configuration
4. Copy the **Signing Secret** (40+ character string starting with `whsec_`)
5. Add to .env as `MONCASH_WEBHOOK_SECRET`

**Example:**
```
MONCASH_WEBHOOK_SECRET=whsec_sandbox_abcdefghijk1234567890xyz123
```

⚠️ **SECURITY WARNING:** Never use Client Secret for webhook signing!

### Generate Encryption Key

```bash
# On macOS/Linux:
openssl rand -base64 32

# On Windows (PowerShell):
[System.Convert]::ToBase64String([System.Security.Cryptography.RNGCryptoServiceProvider]::GetBytes(32))
```

**Important:** The `PAYMENT_ENCRYPTION_KEY` must be:
- At least 32 characters long
- Kept secret and secure
- Same across all deployment environments
- Never committed to version control

---

## Step 4: Run Database Migrations

### Apply Payment Migrations

```bash
# Run all pending migrations
npm run db:migrate

# Or, if using Medusa CLI:
medusa migrations run
```

### Verify Migrations

```bash
# Check pgcrypto is enabled
psql -U medusa -d medusa_db -c "SELECT pgp_sym_encrypt('test', 'key')::TEXT LIMIT 1;"

# List payment tables
psql -U medusa -d medusa_db -c "\dt payment_*"

# Expected output:
# payment_transactions
```

### Database Verification Checklist

- [ ] `pgcrypto` extension enabled
- [ ] `payment_transactions` table created
- [ ] RLS policies enabled on `payment_transactions`
- [ ] Indexes created (6 indexes for performance)
- [ ] Triggers created (updated_at, tenant lock)

---

## Step 5: Configure MedusaJS Module

### Update `medusa-config.ts`

The payment module should be registered in your MedusaJS configuration:

```typescript
// backend/medusa-config.ts
import { defineConfig } from "@medusajs/framework/utils"

export const config = defineConfig({
  projectConfig: {
    // ... other config
  },
  modules: {
    // ... other modules
    payment: {
      resolve: "@medusajs/payment",
      options: {
        providers: [
          {
            resolve: "./src/modules/payment/providers/moncash",
            id: "moncash",
            options: {
              environment: process.env.MONCASH_ENV || "sandbox",
            },
          },
        ],
      },
    },
  },
})
```

### Start Development Server

```bash
npm run dev
```

**Expected Output:**
```
✓ Payment module initialized
✓ MonCash provider registered (environment: sandbox)
✓ Server running on http://localhost:7001
```

---

## Step 6: Configure Webhook Endpoint

### Set Webhook URL in MonCash Dashboard

1. Login to [MonCash Sandbox](https://sandbox.moncash.ht)
2. Navigate to **Settings → Webhooks**
3. Add webhook endpoint:
   - **URL:** `https://your-domain.com/payment/webhooks/moncash`
   - **Events:** Select all payment events
   - **Active:** Enable

### For Local Testing

Use a tunnel service to expose local server:

```bash
# Install ngrok
npm install -g ngrok

# Start ngrok tunnel
ngrok http 7001

# You'll get a public URL like: https://abc123.ngrok.io
# Set webhook URL to: https://abc123.ngrok.io/payment/webhooks/moncash
```

### Verify Webhook Configuration

```bash
# Test webhook endpoint (should return 200)
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: test-signature" \
  -d '{
    "transactionId": "test-123",
    "status": "completed",
    "amount": 100.0,
    "currency": "HTG"
  }'
```

---

## Step 7: Store Tenant Credentials

### Option A: Via Admin API

```bash
# Save MonCash credentials for a tenant
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: tenant-uuid-here" \
  -d '{
    "client_id": "app_sandbox_12345",
    "client_secret": "sk_sandbox_abcdefghijk1234567890xyz",
    "environment": "sandbox"
  }'

# Expected response: { "success": true, "message": "Credentials saved" }
```

### Option B: Via Database

```sql
-- Directly update tenant payment config (not recommended for production)
UPDATE tenants
SET payment_config = jsonb_set(
  payment_config,
  '{moncash_encrypted}',
  jsonb_build_object(
    'client_id', pgp_sym_encrypt('app_sandbox_12345', 'your-encryption-key'),
    'client_secret', pgp_sym_encrypt('sk_sandbox_abcdefghijk1234567890xyz', 'your-encryption-key'),
    'environment', 'sandbox'
  )
)
WHERE id = 'tenant-uuid-here';
```

### Verify Credentials Stored

```sql
-- Check if credentials are encrypted (not readable plaintext)
SELECT id, payment_config->'moncash_encrypted' as encrypted_config
FROM tenants
WHERE payment_config->'moncash_encrypted' IS NOT NULL;
```

---

## Step 8: Test Payment Flow

### 1. Initiate Payment

```bash
curl -X POST http://localhost:7001/api/orders/test-order-id/payment-sessions \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: tenant-uuid-here" \
  -d '{
    "provider_id": "moncash",
    "amount": 100.0,
    "currency_code": "HTG",
    "reference_id": "order-123"
  }'
```

**Expected Response:**
```json
{
  "payment_session": {
    "id": "ps_123456",
    "provider_id": "moncash",
    "data": {
      "transactionId": "trx_abc123",
      "paymentUrl": "https://sandbox.moncash.ht/pay/trx_abc123",
      "status": "pending"
    }
  }
}
```

### 2. Process Payment (Sandbox)

- Copy the `paymentUrl` from response
- Open in browser to complete payment
- MonCash sandbox will prompt for confirmation
- Complete the payment

### 3. Verify Webhook Received

Check your server logs:

```
[INFO] Webhook received: trx_abc123
[INFO] Signature verified: true
[INFO] Transaction status: completed
[INFO] Updated payment_transactions table
```

### 4. Check Transaction Log

```sql
-- Query transaction history
SELECT id, transaction_id, payment_id, status, amount, created_at
FROM payment_transactions
WHERE payment_id = 'order-123'
ORDER BY created_at DESC;
```

---

## Enhanced Security Features

The MonCash Payment Module includes enterprise-grade security:

### ✅ Webhook Signature Verification
- **HMAC-SHA256** cryptographic signature validation
- **Timing-safe comparison** prevents timing attacks
- Every webhook authenticated before processing

### ✅ Replay Attack Prevention
- **Timestamp validation** (5-minute window)
- Automatically rejects old or manipulated webhooks
- Prevents attackers from replaying captured webhooks

### ✅ Duplicate Detection
- **Webhook delivery tracking** prevents double-processing
- Idempotent webhook handler
- Prevents duplicate charges from retry loops

### ✅ Rate Limiting
- **Per-transaction limit:** 100 requests/minute
- **Global limit:** 1000 requests/minute
- DoS protection on webhook endpoint

### ✅ Multi-Tenant Isolation
- **Triple-layer security:** Encryption + Application + Database RLS
- Complete tenant data isolation
- Credentials encrypted at rest

### ✅ Audit Trail
- **Complete webhook delivery history**
- Every webhook logged for investigation
- Automatic cleanup after 90 days

### 📚 For Detailed Security Information

See `SECURITY_FEATURES.md` for:
- How each security feature works
- Implementation details
- Configuration options
- Incident response procedures

---

## Production Setup

### Environment Configuration

```bash
# Update .env for production
MONCASH_CLIENT_ID=app_production_xyz789
MONCASH_CLIENT_SECRET=sk_production_secretkey123456789
MONCASH_ENV=production

# Use strong, random encryption key
PAYMENT_ENCRYPTION_KEY=<generate-strong-32+-char-key>

# Production database
DATABASE_URL=postgresql://produser:strongpassword@prod-db.example.com:5432/medusa

# Production server
MEDUSA_SERVER_HOST=0.0.0.0
MEDUSA_SERVER_PORT=3000
```

### Security Checklist

- [ ] Encryption key generated and secured (use secrets manager)
- [ ] MonCash production credentials obtained
- [ ] HTTPS enabled on all endpoints
- [ ] Webhook endpoint using HTTPS
- [ ] CORS properly configured for your domain
- [ ] Database backups enabled
- [ ] RLS policies verified on production DB
- [ ] Logs configured with rotation
- [ ] Rate limiting enabled on webhook endpoint

### Deploy

```bash
# Build for production
npm run build

# Run migrations on production DB
npm run db:migrate

# Start production server
npm start
```

---

## Troubleshooting

### Common Issues

**Issue:** "Credentials not found" error
- **Solution:** Verify credentials were saved via API or database
- **Check:** `SELECT payment_config FROM tenants WHERE id = 'tenant-id'`

**Issue:** "Encryption key mismatch"
- **Solution:** Ensure `PAYMENT_ENCRYPTION_KEY` matches across all instances
- **Fix:** Update .env with correct key and restart

**Issue:** "RLS policy prevents access"
- **Solution:** Verify tenant context is set in request headers
- **Check:** Ensure `X-Tenant-Id` header is present and correct

**Issue:** "Webhook signature verification failed"
- **Solution:** Verify MonCash webhook secret matches PAYMENT_ENCRYPTION_KEY
- **Check:** Monitor logs for signature mismatches

**Issue:** "Port 3000 already in use"
- **Solution:** Change `MEDUSA_SERVER_PORT` to available port
- **Command:** `lsof -i :3000` to find process using port

### Enable Debug Logging

```bash
# Run with debug output
DEBUG=moncash:* npm run dev
```

### Database Connection Issues

```bash
# Test PostgreSQL connection
psql "postgresql://medusa:password@localhost:5432/medusa_db"

# Or using Docker:
docker exec tds-postgres psql -U medusa -d medusa_db -c "SELECT 1"
```

---

## Next Steps

After completing setup:

1. **Review API Documentation** - See `API_REFERENCE.md` for endpoint details
2. **Read Architecture Guide** - See `ARCHITECTURE.md` for system design
3. **Explore Test Examples** - See `PHASE_7_TESTING_INFRASTRUCTURE.md` for test patterns
4. **Deploy to Staging** - Test end-to-end in staging environment
5. **Monitor Production** - Set up logging and alerts for payment failures

---

## Support Resources

- **MonCash Sandbox Docs:** https://sandbox.moncash.ht/docs
- **MedusaJS Docs:** https://docs.medusajs.com
- **PostgreSQL RLS:** https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- **Issue Reporting:** Check `TROUBLESHOOTING.md` first

---

**Setup Complete!** 🎉

Your MonCash payment module is now configured and ready for transactions. For production deployment, see `DEPLOYMENT.md`.

---

**Last Updated:** 2026-02-08
**Version:** 1.0.0
