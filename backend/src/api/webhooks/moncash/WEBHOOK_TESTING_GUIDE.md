# MonCash Webhook Testing Guide

## Quick Test (2 minutes)

### 1. Prepare Test Payload

```bash
PAYLOAD='{"transactionId":"test-123","referenceId":"order-456","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:00:00Z"}'
```

### 2. Generate Signature

```bash
# Get secret from .env
SECRET=$(grep MONCASH_CLIENT_SECRET backend/.env | cut -d'=' -f2)

# Compute HMAC-SHA256
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

echo "Signature: $SIGNATURE"
```

### 3. Send Webhook

```bash
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n"
```

### 4. Expected Response

```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "transactionId": "test-123",
  "action": "authorize",
  "timestamp": "2026-02-08T12:00:00.123Z"
}
Status: 200
```

---

## Detailed Testing Steps

### Step 1: Start Application

```bash
cd backend
npm run dev
```

Wait for output:
```
✓ Server started on port 7001
✓ Admin server started on port 9000
```

### Step 2: Test Cases

#### Test Case 1: Valid Webhook - Completed Payment

**File:** `test-webhook-completed.sh`

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="dev-payment-encryption-key-change-in-production-to-32-chars"
PAYLOAD='{"transactionId":"test-completed-001","referenceId":"order-001","status":"completed","amount":500.00,"currency":"HTG","timestamp":"2026-02-08T12:30:00Z"}'

SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

echo "=== Test Case 1: Valid Webhook - Completed ==="
echo "Endpoint: $ENDPOINT"
echo "Payload: $PAYLOAD"
echo "Signature: $SIGNATURE"
echo ""

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

Run:
```bash
bash test-webhook-completed.sh
```

#### Test Case 2: Valid Webhook - Failed Payment

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="dev-payment-encryption-key-change-in-production-to-32-chars"
PAYLOAD='{"transactionId":"test-failed-001","referenceId":"order-002","status":"failed","amount":250.00,"currency":"HTG","timestamp":"2026-02-08T12:31:00Z","failureReason":"insufficient_balance"}'

SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

echo "=== Test Case 2: Valid Webhook - Failed Payment ==="

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

#### Test Case 3: Missing Signature Header

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
PAYLOAD='{"transactionId":"test-nosig-001","referenceId":"order-003","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:32:00Z"}'

echo "=== Test Case 3: Missing Signature Header ==="
echo "Expected: 400 Bad Request with error: missing_signature"
echo ""

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

#### Test Case 4: Invalid Signature

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
PAYLOAD='{"transactionId":"test-badsig-001","referenceId":"order-004","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:33:00Z"}'
BADSIG="invalid-signature-that-will-fail-verification"

echo "=== Test Case 4: Invalid Signature ==="
echo "Expected: 401 Unauthorized with error: invalid_signature"
echo ""

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $BADSIG" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

#### Test Case 5: Missing Required Field

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="dev-payment-encryption-key-change-in-production-to-32-chars"
PAYLOAD='{"transactionId":"test-missing-001","referenceId":"order-005"}'
# Missing: status, amount, currency, timestamp

SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

echo "=== Test Case 5: Missing Required Fields ==="
echo "Expected: 400 Bad Request with error: invalid_payload"
echo ""

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

#### Test Case 6: Invalid Status

```bash
#!/bin/bash

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="dev-payment-encryption-key-change-in-production-to-32-chars"
PAYLOAD='{"transactionId":"test-badstatus-001","referenceId":"order-006","status":"unknown_status","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:34:00Z"}'

SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)

echo "=== Test Case 6: Invalid Status Value ==="
echo "Expected: 400 Bad Request with error: invalid_payload"
echo ""

curl -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD" \
  -w "\nStatus: %{http_code}\n\n"
```

---

## Verify Database Logging

After each successful webhook test, verify the transaction was logged:

```bash
# Check transaction in database
docker exec tds-postgres psql -U medusa -d medusa_db << EOF
SELECT
  id,
  transaction_id,
  status,
  amount,
  currency_code,
  created_at
FROM payment_transactions
WHERE transaction_id LIKE 'test-%'
ORDER BY created_at DESC
LIMIT 5;
EOF
```

Expected output:
```
                  id                  | transaction_id     | status    | amount  | currency_code | created_at
--------------------------------------+--------------------+-----------+---------+---------------+------------------------
 12345678-1234-5678-1234-567812345678 | test-completed-001 | completed | 500.00  | HTG           | 2026-02-08 12:30:00
```

---

## Verify Multi-tenant Isolation

Check that webhooks respect RLS policies:

```bash
# Set tenant context and query
docker exec tds-postgres psql -U medusa -d medusa_db << EOF
-- Set tenant context
SET app.current_tenant = '12345678-1234-5678-1234-567812345678';

-- This tenant should only see their transactions
SELECT COUNT(*) as transaction_count FROM payment_transactions;
EOF
```

---

## Verify Signature Verification

Test that invalid signatures are rejected:

```bash
# Create payload with valid data but invalid signature
curl -X POST http://localhost:7001/payment/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: this-is-definitely-not-a-valid-signature" \
  -d '{"transactionId":"test","referenceId":"order","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:00:00Z"}' \
  -w "\nStatus: %{http_code}\n"
```

Expected response: 401 Unauthorized

---

## Check Application Logs

Monitor logs while testing:

```bash
# Terminal 1: Start application with logs
npm run dev

# Terminal 2: Send test webhook (see logs in Terminal 1)
```

Look for log messages:
```
[MonCash Webhook] Received webhook request
[MonCash Webhook] Signature verified successfully
[MonCash Webhook] Processing: transactionId=test-123, status=completed, amount=100
[MonCash Webhook] Transaction logged: test-123
```

---

## Automated Test Script

Create `test-all-webhooks.sh`:

```bash
#!/bin/bash

echo "MonCash Webhook Test Suite"
echo "=========================="
echo ""

ENDPOINT="http://localhost:7001/payment/webhooks/moncash"
SECRET="dev-payment-encryption-key-change-in-production-to-32-chars"
PASS=0
FAIL=0

# Test 1: Valid completed webhook
echo "Test 1: Valid webhook - Completed payment"
PAYLOAD='{"transactionId":"test-001","referenceId":"order-001","status":"completed","amount":100.00,"currency":"HTG","timestamp":"2026-02-08T12:00:00Z"}'
SIGNATURE=$(echo -n "$PAYLOAD" | openssl dgst -sha256 -hmac "$SECRET" -hex | cut -d' ' -f2)
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: $SIGNATURE" \
  -d "$PAYLOAD")
if [ "$RESPONSE" == "200" ]; then
  echo "✓ PASS (HTTP $RESPONSE)"
  ((PASS++))
else
  echo "✗ FAIL (HTTP $RESPONSE, expected 200)"
  ((FAIL++))
fi
echo ""

# Test 2: Missing signature
echo "Test 2: Missing signature header"
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -d "$PAYLOAD")
if [ "$RESPONSE" == "400" ]; then
  echo "✓ PASS (HTTP $RESPONSE)"
  ((PASS++))
else
  echo "✗ FAIL (HTTP $RESPONSE, expected 400)"
  ((FAIL++))
fi
echo ""

# Test 3: Invalid signature
echo "Test 3: Invalid signature"
RESPONSE=$(curl -s -o /dev/null -w "%{http_code}" -X POST "$ENDPOINT" \
  -H "Content-Type: application/json" \
  -H "X-MonCash-Signature: invalid" \
  -d "$PAYLOAD")
if [ "$RESPONSE" == "401" ]; then
  echo "✓ PASS (HTTP $RESPONSE)"
  ((PASS++))
else
  echo "✗ FAIL (HTTP $RESPONSE, expected 401)"
  ((FAIL++))
fi
echo ""

echo "=========================="
echo "Results: $PASS passed, $FAIL failed"
```

Run:
```bash
bash test-all-webhooks.sh
```

---

## Troubleshooting

### Issue: "Command not found: openssl"

**Solution:** Install OpenSSL
```bash
# macOS
brew install openssl

# Ubuntu/Debian
sudo apt-get install openssl

# Windows (use WSL or Git Bash)
```

### Issue: "curl: (7) Failed to connect"

**Solution:** Ensure application is running
```bash
cd backend
npm run dev
# Wait for "Server started on port 7001"
```

### Issue: "MONCASH_CLIENT_SECRET not configured"

**Solution:** Check .env file
```bash
grep MONCASH_CLIENT_SECRET backend/.env
# Should output the secret value
```

### Issue: Webhook returned 500 but no database error

**Solution:** Check Docker database
```bash
docker ps | grep postgres
# Should show: tds-postgres

docker logs tds-postgres
# Check for database errors
```

---

## Next Steps

1. ✅ Test all webhook scenarios (6 test cases)
2. ✅ Verify database logging
3. ✅ Verify multi-tenant isolation
4. ✅ Check application logs
5. → Configure webhooks in MonCash Dashboard
6. → Proceed to Phase 5: Credential Management

---

**Test Suite Status:** Ready for execution
**Expected Test Time:** 10-15 minutes
**Success Criteria:** All 6 test cases pass with correct HTTP status codes
