# MonCash Payment Module - Troubleshooting Guide

## Quick Diagnostics

Before exploring specific issues, run these diagnostic commands:

```bash
# 1. Check service status
npm run dev &
sleep 5
curl http://localhost:7001/health

# 2. Verify database connection
psql -U medusa -d medusa_db -c "SELECT 1"

# 3. Check environment variables
env | grep MONCASH
env | grep PAYMENT_ENCRYPTION

# 4. Verify module registration
curl http://localhost:7001/admin/payment-providers | jq '.providers[] | select(.id=="moncash")'
```

---

## Authentication & Credentials

### Problem: "Credentials not found" error when initiating payment

**Error Message:**
```
PaymentProviderError: MonCash credentials not configured for tenant
```

**Root Causes:**
1. Credentials haven't been saved for the tenant
2. Tenant ID mismatch between request and stored credentials
3. Encryption key mismatch causing decryption failure

**Diagnostic Steps:**

```bash
# 1. Check if credentials exist in database
psql -U medusa -d medusa_db << EOF
SELECT id, payment_config->>'moncash_encrypted' as has_moncash
FROM tenants
WHERE id = 'your-tenant-id';
EOF

# 2. Verify encryption key matches
echo $PAYMENT_ENCRYPTION_KEY  # Should output 32+ chars

# 3. Test with admin API
curl -X GET http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: your-tenant-id" \
  -H "Authorization: Bearer your-token"
```

**Solutions:**

**Solution 1: Save credentials via API**
```bash
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: tenant-uuid" \
  -H "Authorization: Bearer token" \
  -d '{
    "client_id": "app_sandbox_12345",
    "client_secret": "sk_sandbox_abcdefghijk1234567890xyz",
    "environment": "sandbox"
  }'
```

**Solution 2: Verify encryption key is set**
```bash
# In .env file
PAYMENT_ENCRYPTION_KEY=your-32-character-key-here

# Restart server
npm run dev
```

**Solution 3: Check tenant context in request**
```bash
# Ensure X-Tenant-Id header matches tenant with credentials
curl -X POST /api/orders/order-id/payment-sessions \
  -H "X-Tenant-Id: matching-tenant-uuid"
```

---

### Problem: "Encryption key mismatch" or decryption errors

**Error Message:**
```
CryptoError: pgp_sym_decrypt() failed
CredentialError: Unable to decrypt credentials
```

**Root Cause:**
Encryption key in `.env` doesn't match the key used when encrypting credentials (e.g., after key rotation or deployment issue)

**Diagnostic:**

```sql
-- Check when credentials were encrypted
SELECT id,
       payment_config->'moncash_encrypted'->>'encrypted_at' as encrypted_at,
       payment_config->'moncash_encrypted'->>'encrypted_with_key_version' as key_version
FROM tenants
WHERE payment_config->'moncash_encrypted' IS NOT NULL;
```

**Solutions:**

**Solution 1: Verify key matches production**
```bash
# If using secrets manager (AWS Secrets Manager example)
aws secretsmanager get-secret-value --secret-id payment-encryption-key | jq '.SecretString'

# Compare with current .env
echo $PAYMENT_ENCRYPTION_KEY
```

**Solution 2: Re-encrypt credentials with new key**
```bash
# 1. Get current credentials (manually or from secure backup)
CLIENT_ID="app_sandbox_12345"
CLIENT_SECRET="sk_sandbox_abcdefghijk1234567890xyz"

# 2. Update .env with new key
PAYMENT_ENCRYPTION_KEY="new-32-character-key"

# 3. Re-save credentials via API
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: tenant-id" \
  -d "{\"client_id\": \"$CLIENT_ID\", \"client_secret\": \"$CLIENT_SECRET\"}"

# 4. Test decryption
curl -X GET http://localhost:7001/admin/payment-credentials/moncash \
  -H "X-Tenant-Id: tenant-id"
```

**Solution 3: Restore from backup**
```sql
-- If you have a database backup, restore encrypted credentials
-- Do NOT attempt manual decryption without the correct key
RESTORE DATABASE FROM BACKUP...
```

---

### Problem: Invalid credentials being rejected

**Error Message:**
```
ValidationError: client_secret must be at least 10 characters
ValidationError: Invalid environment: must be 'sandbox' or 'production'
```

**Root Cause:**
Credentials don't meet minimum requirements

**Validation Rules:**
- `client_id`: minimum 5 characters
- `client_secret`: minimum 10 characters (MonCash tokens are typically 40+ chars)
- `environment`: must be exactly "sandbox" or "production"

**Verification:**

```bash
# Test credential validation directly
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -d '{
    "client_id": "abc",  # ERROR: too short
    "client_secret": "short"  # ERROR: too short
  }'

# Expected error:
# "client_id must be at least 5 characters"
# "client_secret must be at least 10 characters"
```

**Solution: Use valid credentials from MonCash**

```bash
# From MonCash Sandbox Portal:
# Settings → API Keys

# Verify credential format:
# - Client ID starts with "app_sandbox_" or "app_production_"
# - Client Secret is 40+ character token
# - Environment is exactly "sandbox" or "production"

# Test with valid credentials:
curl -X POST http://localhost:7001/admin/payment-credentials/moncash \
  -d '{
    "client_id": "app_sandbox_12345abcde",
    "client_secret": "sk_sandbox_40charactertokenhere123456789xyz",
    "environment": "sandbox"
  }'
```

---

## Payment Processing Issues

### Problem: Payment initiation fails with "API error"

**Error Message:**
```
MonCashClientError: Failed to create transaction: 401 Unauthorized
```

**Root Causes:**
1. Invalid MonCash credentials
2. MonCash API is unreachable
3. OAuth token expired or invalid
4. Tenant context not set in request

**Diagnostic Steps:**

```bash
# 1. Verify MonCash sandbox is reachable
curl -X GET https://sandbox.moncash.ht/api/health

# 2. Check OAuth token generation
curl -X POST https://sandbox.moncash.ht/oauth/token \
  -d "grant_type=client_credentials&client_id=YOUR_ID&client_secret=YOUR_SECRET"

# 3. Enable debug logging
DEBUG=moncash:* npm run dev

# 4. Check tenant context
curl -X POST /api/orders/order-id/payment-sessions \
  -H "X-Tenant-Id: your-tenant-id" \
  -v  # Show all headers
```

**Solutions:**

**Solution 1: Verify credentials in MonCash sandbox**
```bash
# Visit: https://sandbox.moncash.ht
# Verify:
# 1. Account is active
# 2. Credentials haven't been rotated
# 3. API access is enabled in Settings
```

**Solution 2: Check network connectivity**
```bash
# Test MonCash API endpoint
curl -X GET https://sandbox.moncash.ht/api/v2/status

# If behind proxy/firewall:
# - Configure outbound HTTPS rules
# - Allow MonCash IP ranges
# - Check proxy settings in app
```

**Solution 3: Verify payment initiation request**
```bash
# Full request with all required headers
curl -X POST http://localhost:7001/api/orders/order-123/payment-sessions \
  -H "Content-Type: application/json" \
  -H "X-Tenant-Id: tenant-uuid-here" \
  -H "Authorization: Bearer valid-token" \
  -d '{
    "provider_id": "moncash",
    "amount": 100.00,
    "currency_code": "HTG",
    "reference_id": "order-123"
  }' \
  -v

# Check response headers and body for specific error
```

**Solution 4: Check MonCash status page**
```bash
# Visit their status page for any known issues
# https://status.moncash.ht
```

---

### Problem: Payment succeeds but webhook not received

**Symptoms:**
- Payment marked as pending in database
- No webhook received after 5+ minutes
- Transaction not updated to completed status

**Root Causes:**
1. Webhook endpoint not configured in MonCash dashboard
2. Webhook URL unreachable from MonCash servers
3. Firewall/network blocking inbound webhooks
4. Signature verification failing (webhook rejected)

**Diagnostic Steps:**

```bash
# 1. Verify webhook endpoint is registered
curl -X GET https://sandbox.moncash.ht/dashboard/webhooks \
  -H "Authorization: Bearer token"

# 2. Check webhook endpoint is accessible
curl -X POST http://your-domain.com/payment/webhooks/moncash \
  -H "X-MonCash-Signature: test" \
  -d '{"test": "payload"}'

# 3. Monitor webhook logs
tail -f logs/payment-webhooks.log

# 4. For local development, check ngrok tunnel
ngrok list-tunnels
# Verify tunnel is active and forwarding
```

**Solutions:**

**Solution 1: Configure webhook in MonCash dashboard**
```bash
# 1. Login to https://sandbox.moncash.ht
# 2. Settings → Webhooks
# 3. Add/Update webhook:
#    URL: https://your-domain.com/payment/webhooks/moncash
#    Method: POST
#    Events: All payment events
#    Active: Enable

# 4. Test send webhook from dashboard
#    Should receive 200 OK response
```

**Solution 2: For local development, use ngrok**
```bash
# Install ngrok
npm install -g ngrok

# Start tunnel
ngrok http 7001

# Update webhook URL to:
# https://abc123.ngrok.io/payment/webhooks/moncash

# Monitor tunnel traffic:
# Open http://localhost:4040 in browser
```

**Solution 3: Verify firewall allows webhooks**
```bash
# Test webhook endpoint reachability
curl -v -X POST https://your-domain.com/payment/webhooks/moncash \
  -H "X-MonCash-Signature: test-sig" \
  -d '{"test":"data"}'

# Should return 200 OK (not 403, 404, or timeout)
```

**Solution 4: Check webhook signature verification**
```sql
-- Find webhook processing errors
SELECT error_message, COUNT(*) as count
FROM payment_transactions
WHERE status = 'failed'
  AND error_message LIKE '%signature%'
GROUP BY error_message
ORDER BY count DESC
LIMIT 5;
```

---

### Problem: Webhook received but signature verification fails

**Error Message:**
```
WebhookError: Signature verification failed
WebhookError: Invalid X-MonCash-Signature header
```

**Root Cause:**
The HMAC-SHA256 signature doesn't match the expected value

**Verification:**

```bash
# 1. Verify webhook secret is set correctly
echo $PAYMENT_ENCRYPTION_KEY  # Should be 32+ chars

# 2. Check signature computation
# MonCash uses: HMAC-SHA256(payload_body, client_secret)
# We verify using timing-safe comparison

# 3. Enable debug logging
DEBUG=moncash:signature npm run dev

# 4. Check webhook headers
# Should have header: X-MonCash-Signature: sha256=...
```

**Solutions:**

**Solution 1: Verify webhook secret configuration**
```bash
# Webhook secret should be your PAYMENT_ENCRYPTION_KEY
# Or MonCash client_secret (depending on implementation)

# In .env:
PAYMENT_ENCRYPTION_KEY=correct-key-here

# Restart:
npm run dev
```

**Solution 2: Check webhook payload encoding**
```bash
# MonCash should send raw JSON body
# Signature is computed on the raw body bytes
# Don't parse/reserialize the JSON

# Test signature verification manually:
node << 'EOF'
const crypto = require('crypto')

const payload = '{"transactionId":"123","status":"completed"}'
const secret = 'your-secret-key'

const hmac = crypto.createHmac('sha256', secret)
hmac.update(payload)
const signature = 'sha256=' + hmac.digest('hex')

console.log('Expected signature:', signature)
EOF
```

**Solution 3: Check MonCash webhook configuration**
```bash
# Verify webhook is using correct secret:
# 1. Login to MonCash dashboard
# 2. Settings → API Keys
# 3. Copy the Client Secret (not Client ID)
# 4. Use as PAYMENT_ENCRYPTION_KEY

# Test webhook manually:
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: sha256=test-signature" \
  -d '{"transactionId":"test","status":"completed"}'
```

---

## Database & Data Issues

### Problem: "RLS policy prevents access" error

**Error Message:**
```
QueryError: new row violates row-level security policy for table "payment_transactions"
```

**Root Cause:**
Tenant context is not set, or X-Tenant-Id header is missing/invalid

**Diagnostic:**

```bash
# 1. Check current app tenant context
# Enable debug logging:
DEBUG=moncash:rls npm run dev

# 2. Verify X-Tenant-Id header in request
curl -X GET /api/payments \
  -H "X-Tenant-Id: correct-tenant-id" \
  -v  # Show headers
```

**Solutions:**

**Solution 1: Include X-Tenant-Id header**
```bash
# Ensure every request has the header:
curl -X POST /api/orders/order-id/payment-sessions \
  -H "X-Tenant-Id: your-tenant-uuid"

# Missing header causes RLS to reject all rows
```

**Solution 2: Verify tenant ID is correct**
```bash
# Query available tenant IDs:
psql -U medusa -d medusa_db << EOF
SELECT id, name FROM tenants LIMIT 5;
EOF

# Use exact UUID from results
```

**Solution 3: Check RLS policies are enabled**
```sql
-- Verify RLS is enabled on payment_transactions
SELECT schemaname, tablename, rowsecurity
FROM pg_tables
WHERE tablename = 'payment_transactions';

-- Output should show:
-- tablename | rowsecurity
-- payment_transactions | true
```

---

### Problem: "Payment transaction not found" error

**Error Message:**
```
Error: No payment transaction found for order
```

**Root Cause:**
Transaction wasn't logged to database, or tenant context prevents access

**Diagnostic:**

```bash
# 1. Check if transaction was logged
psql -U medusa -d medusa_db << EOF
SELECT id, payment_id, transaction_id, status
FROM payment_transactions
WHERE payment_id = 'order-123'
ORDER BY created_at DESC;
EOF

# 2. If empty, transaction wasn't logged
# If results shown but query fails in app, RLS is blocking

# 3. Check payment logs
tail -f logs/payment.log | grep "order-123"
```

**Solutions:**

**Solution 1: Verify webhook was processed**
```bash
# Check webhook logs
tail -f logs/webhooks.log

# Look for:
# "Webhook received: transaction-id"
# "Signature verified: true"
# "Inserted payment_transactions"
```

**Solution 2: Manually log transaction (debug only)**
```sql
-- Only if webhook definitely was not received
-- After confirming payment with MonCash

INSERT INTO payment_transactions (
  id, tenant_id, transaction_id, payment_id,
  provider, amount, currency_code, status, data, created_at
) VALUES (
  gen_random_uuid(),
  'your-tenant-id',
  'trx-123456',
  'order-123',
  'moncash',
  100.00,
  'HTG',
  'completed',
  '{"status":"completed"}',
  NOW()
);

-- Then verify it appears:
SELECT * FROM payment_transactions
WHERE payment_id = 'order-123';
```

**Solution 3: Check RLS context**
```bash
# Ensure tenant context is set
# Re-run query with correct X-Tenant-Id header
```

---

### Problem: Duplicate webhook processing

**Symptoms:**
- Same transaction logged multiple times
- Multiple entries for same MonCash transaction ID
- Webhook appears to be processed twice

**Root Cause:**
MonCash retries webhook delivery, or webhook endpoint processed it twice

**Verification:**

```sql
-- Check for duplicate transactions
SELECT transaction_id, COUNT(*) as count
FROM payment_transactions
WHERE transaction_id = 'your-transaction-id'
GROUP BY transaction_id
HAVING COUNT(*) > 1;

-- Shows duplicates if any exist
```

**Solutions:**

**Solution 1: Database already handles duplicates**
The code uses `INSERT...ON CONFLICT DO UPDATE` pattern:
```sql
-- This automatically updates existing transaction
-- instead of creating duplicate
INSERT INTO payment_transactions (...)
VALUES (...)
ON CONFLICT (transaction_id) DO UPDATE SET
  status = excluded.status,
  data = excluded.data,
  updated_at = NOW();
```

**Solution 2: Add webhook delivery idempotency**
```bash
# If you're still seeing duplicates in your application:
# 1. Add unique constraint on webhook delivery ID (if MonCash provides one)
# 2. Implement delivery ID tracking in payment_transactions.data field
# 3. Skip processing if webhook already processed
```

**Solution 3: Monitor webhook retries**
```bash
# MonCash retries webhooks if not receiving 200 OK
# Ensure your endpoint responds quickly:
- Process async (queue webhook for background worker)
- Return 200 OK immediately
- Update transaction asynchronously
```

---

## Network & Infrastructure Issues

### Problem: "Connection refused" on localhost

**Error Message:**
```
Error: connect ECONNREFUSED 127.0.0.1:7001
```

**Root Cause:**
- Server not running
- Wrong port configured
- Port already in use by another process

**Solutions:**

**Solution 1: Verify server is running**
```bash
# Check if server is running
curl http://localhost:7001/health

# If not running, start it:
npm run dev

# Wait for startup:
# ✓ Payment module initialized
# ✓ Server running on http://localhost:7001
```

**Solution 2: Check port is available**
```bash
# On macOS/Linux:
lsof -i :7001

# On Windows (PowerShell):
netstat -ano | findstr :7001

# If port is in use, either:
# 1. Kill the process: kill -9 <PID>
# 2. Change port: MEDUSA_SERVER_PORT=7002 npm run dev
```

**Solution 3: Check firewall**
```bash
# Ensure port 7001 is not blocked by firewall
# On Windows, allow Node.js through firewall
# Settings → Firewall → Allow app through firewall
```

---

### Problem: Cannot reach MonCash API (network timeout)

**Error Message:**
```
Error: getaddrinfo ENOTFOUND sandbox.moncash.ht
Error: Request timeout after 30000ms
```

**Root Causes:**
- DNS resolution failure
- Network/internet connection issue
- Firewall blocking MonCash domain
- Proxy configuration needed

**Solutions:**

**Solution 1: Test DNS resolution**
```bash
# Check if domain resolves
nslookup sandbox.moncash.ht
dig sandbox.moncash.ht

# Should return IP address
```

**Solution 2: Test internet connectivity**
```bash
# Ping MonCash domain
ping sandbox.moncash.ht

# Or curl their API
curl -v https://sandbox.moncash.ht/api/health
```

**Solution 3: Check firewall/proxy settings**
```bash
# If behind corporate proxy:
npm config set https-proxy http://proxy-url:port
npm config set proxy http://proxy-url:port

# Test again:
curl https://sandbox.moncash.ht/api/health
```

**Solution 4: Try production endpoint**
```bash
# Verify which environment is configured
echo $MONCASH_ENV

# If sandbox not working, could be temporary outage
# Check MonCash status: https://status.moncash.ht
```

---

## Performance Issues

### Problem: Payment processing is slow

**Symptoms:**
- Payment initiation takes 10+ seconds
- Multiple timeouts during peak hours
- Webhook processing is delayed

**Diagnostic:**

```bash
# 1. Check payment processing time
grep "Payment initiated in:" logs/payment.log | tail -20

# 2. Monitor database query times
# Enable slow query logging in PostgreSQL:
# ALTER SYSTEM SET log_min_duration_statement = 1000;  -- Log queries over 1s
# SELECT pg_reload_conf();

# 3. Check network latency to MonCash
# Use curl -w to measure timing:
curl -w "Total time: %{time_total}s\n" https://sandbox.moncash.ht/api/health
```

**Solutions:**

**Solution 1: Optimize database queries**
```bash
# Verify indexes are being used:
# EXPLAIN ANALYZE SELECT * FROM payment_transactions
#   WHERE tenant_id = 'uuid' AND status = 'pending';

# Indexes to verify:
# - idx_payment_transactions_tenant_id
# - idx_payment_transactions_status
# - idx_payment_transactions_tenant_status (composite)
```

**Solution 2: Implement credential caching**
```typescript
// Cache decrypted credentials for 1 hour
const credentialCache = new Map()

const getCredentials = async (tenantId) => {
  if (credentialCache.has(tenantId)) {
    return credentialCache.get(tenantId)
  }

  const creds = await decryptCredentials(tenantId)
  credentialCache.set(tenantId, creds)

  setTimeout(() => credentialCache.delete(tenantId), 3600000)
  return creds
}
```

**Solution 3: Queue webhook processing**
```typescript
// Process webhooks asynchronously with Bull/Redis
const webhookQueue = new Queue('payment-webhooks')

webhookQueue.process(async (job) => {
  await processPaymentWebhook(job.data)
})

// In webhook endpoint:
app.post('/webhooks/moncash', async (req, res) => {
  // Queue webhook immediately, return 200
  await webhookQueue.add(req.body)
  res.status(200).send({ ok: true })
})
```

---

## Getting Help

### Enable Debug Logging

```bash
# Debug MonCash client:
DEBUG=moncash:* npm run dev

# Debug specific components:
DEBUG=moncash:client npm run dev        # API calls
DEBUG=moncash:credential npm run dev    # Encryption/decryption
DEBUG=moncash:webhook npm run dev       # Webhook processing
DEBUG=moncash:rls npm run dev           # Row-level security
```

### Check Log Files

```bash
# Application logs
tail -f logs/app.log

# Payment-specific logs
tail -f logs/payment.log

# Webhook logs
tail -f logs/webhooks.log

# Database logs
tail -f logs/database.log
```

### Collect Diagnostic Information

```bash
# Create diagnostic bundle
./scripts/collect-diagnostics.sh

# Output includes:
# - Environment variables (sanitized)
# - Database schema
# - Payment configuration
# - Recent logs
# - System information
```

### Additional Resources

- **MonCash Support:** support@moncash.ht
- **MedusaJS Discord:** https://discord.gg/medusajs
- **PostgreSQL Docs:** https://www.postgresql.org/docs
- **This Project Issues:** Check GitHub issues for similar problems

---

**Still having issues?**

1. Collect diagnostic information (see above)
2. Check logs for specific error messages
3. Search this guide for your error
4. Contact support with:
   - Error message (exact text)
   - Steps to reproduce
   - Diagnostic bundle
   - Environment (development/staging/production)

---

**Last Updated:** 2026-02-08
**Version:** 1.0.0
