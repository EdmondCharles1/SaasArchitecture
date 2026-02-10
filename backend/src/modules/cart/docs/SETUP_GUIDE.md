# Lot 6 - Cart & Order Management Module Setup Guide

**Status:** ✅ Complete
**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Overview

This guide covers setup and configuration of the Cart & Order Management Module (Lot 6) which enables:
- Shopping cart with Redis caching + PostgreSQL persistence
- Order lifecycle management with Finite State Machine (FSM)
- Haiti TCA (Taxe sur la Consommation) 10% tax calculation
- Optimized aggregated catalog endpoint
- Complete checkout flow with payment integration
- Multi-tenant cart/order isolation with RLS

---

## Prerequisites

**Required Lot Completions:**
- ✅ Lot 1: Infrastructure & Foundations
- ✅ Lot 2: Multi-tenant Architecture (RLS, AsyncLocalStorage, tenant context)
- ✅ Lot 3: MonCash Payment Module
- ✅ Lot 4: Multi-Tenant User & Authentication
- ✅ Lot 5: Product Management Module

**Environment Requirements:**
- Node.js 18+
- PostgreSQL 13+ with UUID support
- Redis 6+ (for session caching)
- MedusaJS v2.13.1+

**Required Environment Variables:**
- All previous Lot requirements (DATABASE_URL, REDIS_URL, JWT_SECRET, etc.)
- `MONCASH_WEBHOOK_SECRET` - For webhook signature verification (optional but recommended)

---

## Installation Steps

### Step 1: Run Database Migrations

Execute all three new migrations in order:

```bash
# Run all pending migrations
npm run db:migrate

# Or specifically:
npm run db:migrate -- --path=backend/migrations/014_create_cart_sessions.sql
npm run db:migrate -- --path=backend/migrations/015_create_order_state_history.sql
npm run db:migrate -- --path=backend/migrations/016_create_tax_config.sql
```

**Verification:**

```sql
-- Connect to PostgreSQL
psql -U medusa -d medusa_db

-- Check cart_session table
\d cart_session
-- Expected columns: id, tenant_id, session_id, cart_data, expires_at, created_at, updated_at

-- Check order state columns
SELECT column_name FROM information_schema.columns
WHERE table_name = 'order' AND column_name IN ('state', 'reference_id');
-- Expected: state, reference_id

-- Check order_state_history table
\d order_state_history
-- Expected: id, tenant_id, order_id, from_state, to_state, transition_data, actor_id, actor_type, created_at

-- Verify RLS policies
SELECT tablename, policyname FROM pg_policies
WHERE tablename IN ('cart_session', 'order_state_history');
-- Expected: cart_session_tenant_isolation, order_state_history_tenant_isolation

-- Verify indexes
SELECT indexname FROM pg_indexes
WHERE tablename IN ('cart_session', 'order_state_history', 'order')
ORDER BY indexname;
```

### Step 2: Verify Module Registration

All modules are automatically registered by MedusaJS when placed in `src/modules/`:

- `src/modules/cart/` - CartService with Redis adapter
- `src/modules/order/` - OrderService with FSM
- `src/modules/tax/` - HaitiTaxProvider (TCA 10%)

**Verify registration:**

```bash
npm run build
npm run dev

# Check logs for:
# "[Cart Module] Cart service initialized successfully"
# "[Order Module] Order service with FSM initialized successfully"
# "[Tax Module] Haiti TCA provider initialized successfully"
```

### Step 3: Verify Endpoints

Test the new endpoints:

**Aggregated catalog (public):**

```bash
# Get published products with caching
curl -X GET "http://localhost:7001/store/catalog/aggregated?page=1&limit=20&in_stock=true" \
  -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000"

# Response (200):
# {
#   "success": true,
#   "products": [...],
#   "pagination": { "page": 1, "limit": 20, "total": 45, "pages": 3 },
#   "cached": false
# }
```

**MonCash webhook (for payment status updates):**

```bash
# Send test webhook
curl -X POST http://localhost:7001/webhooks/moncash \
  -H "Content-Type: application/json" \
  -H "x-moncash-signature: {computed_signature}" \
  -d '{
    "transactionId": "txn_123",
    "referenceId": "order_550e8400",
    "status": "completed",
    "amount": 1100,
    "currency": "HTG",
    "timestamp": "'$(date -u +%Y-%m-%dT%H:%M:%SZ)'"
  }'

# Response (200):
# { "success": true, "orderId": "order_123", "newState": "authorized" }
```

---

## Configuration

### Cart Configuration

Cart session TTL and Redis settings are in `src/modules/cart/index.ts`:

```typescript
const cartRedisAdapter = createCartRedisAdapter(
  redis,
  logger,
  604800  // 7 days in seconds
)
```

**To change TTL:**

```typescript
604800  // 7 days
86400   // 1 day
300     // 5 minutes (for testing)
```

### Order FSM States

States defined in `src/modules/order/fsm/states.ts`:

```typescript
OrderState.DRAFT              // Initial state
OrderState.PENDING_PAYMENT    // Payment awaiting
OrderState.AUTHORIZED         // Payment authorized
OrderState.CAPTURED           // Payment captured
OrderState.FULFILLED          // Delivered
OrderState.CANCELLED          // Cancelled (terminal)
OrderState.REFUNDED           // Refunded (terminal)
```

Valid transitions are enforced - cannot skip states.

### Tax Configuration

Default Haiti TCA (10%) configured in `src/modules/tax/index.ts`:

```typescript
const haitiTaxProvider = createHaitiTaxProvider(
  logger,
  db,
  {
    default_rate: 0.10,           // 10% TCA
    regional_rates: {
      "port-au-prince": 0.10,
      "cap-haitien": 0.10,
    },
    exempt_categories: [],         // No exemptions by default
  }
)
```

**To update per-tenant:**

```bash
# Update tax config via API (add endpoint in future)
UPDATE tax_config
SET config = jsonb_set(
  config,
  '{default_rate}',
  '0.10'
)
WHERE tenant_id = '{tenant_id}'
AND provider = 'haiti-tca';
```

### Catalog Caching

Aggregated catalog endpoint caches in Redis with 5-minute TTL in `src/api/store/catalog/aggregated/route.ts`:

```typescript
// Cache key format: catalog:{tenant_id}:{filter_hash}:{page}
// TTL: 300 seconds (5 minutes)
await redis.setex(cacheKey, 300, JSON.stringify(result))
```

**To change TTL:**

```typescript
300     // 5 minutes
60      // 1 minute
3600    // 1 hour
```

---

## Complete Checkout Flow

### 1. Create/Get Cart

```bash
# Session-based cart (no authentication needed)
curl -X GET "http://localhost:7001/store/cart" \
  -H "x-session-id: session_123" \
  -H "x-tenant-id: tenant_550e8400"
```

### 2. Add Items to Cart

```bash
# Add product to cart
curl -X POST "http://localhost:7001/store/cart/items" \
  -H "Content-Type: application/json" \
  -H "x-session-id: session_123" \
  -H "x-tenant-id: tenant_550e8400" \
  -d '{
    "product_id": "prod_123",
    "quantity": 2
  }'
```

### 3. View Cart with Tax

```bash
# Get cart with calculated tax (10% TCA)
curl -X GET "http://localhost:7001/store/cart" \
  -H "x-session-id: session_123" \
  -H "x-tenant-id: tenant_550e8400"

# Response includes:
# {
#   "items": [...],
#   "subtotal": 1000,
#   "tax_total": 100,
#   "total": 1100
# }
```

### 4. Initiate Payment (via existing MonCash provider)

```bash
# Create payment session (Lot 3)
curl -X POST "http://localhost:7001/payment/sessions" \
  -H "Content-Type: application/json" \
  -H "x-tenant-id: tenant_550e8400" \
  -d '{
    "cart_id": "cart_123",
    "amount": 1100,
    "currency_code": "HTG"
  }'

# Response:
# {
#   "payment_url": "https://moncash.ht/pay/...",
#   "reference_id": "order_123",
#   "expires_at": "2026-02-09T12:00:00Z"
# }
```

### 5. Complete Checkout (Order Creation)

```bash
# This is handled by the checkout workflow internally:
# completeCheckoutWorkflow.run({
#   cartId: "cart_123",
#   sessionId: "session_123",
#   tenantId: "tenant_550e8400"
# })
#
# Returns:
# {
#   "order": { "id": "order_123", "state": "pending_payment", ... },
#   "timestamp": "2026-02-08T10:00:00Z"
# }
```

### 6. Webhook Updates Order State

```bash
# MonCash calls webhook when payment completes:
# POST /webhooks/moncash
# {
#   "transactionId": "txn_123",
#   "referenceId": "order_123",  # Links to order
#   "status": "completed"         # Triggers authorized → inventory decrement
# }
#
# Result:
# - Order state: pending_payment → authorized
# - Inventory decremented
# - Cart cleared
```

---

## Multi-Tenant Isolation

All cart, order, and tax operations enforce tenant isolation:

### 1. API Level
- Every request requires `x-tenant-id` header
- Tenant context validated before any operation

### 2. Database Level
- RLS policies on `cart_session` table
- RLS policies on `order_state_history` table
- ORDER table tenant_id in queries

### 3. Service Level
- CartService validates tenant ownership
- OrderService validates tenant ownership
- TaxProvider tenant-specific configuration

**Example: Tenant A cannot access Tenant B's cart:**

```bash
# Tenant A tries to access Tenant B's cart → 403 Forbidden
curl -X GET "http://localhost:7001/store/cart" \
  -H "x-session-id: session_b" \
  -H "x-tenant-id: tenant_a_id"

# Error response:
# {
#   "error": "tenant_mismatch",
#   "message": "Cart not found or access denied"
# }
```

---

## Testing

### Run Integration Tests

```bash
# Run checkout flow tests
npm test checkout-flow.test.ts

# Expected output:
# ✓ Complete Checkout Flow Integration Tests (XX tests)
# ✓ Cart Management (4 tests)
# ✓ Tax Calculation (4 tests)
# ✓ Order Creation and FSM (5 tests)
# ✓ Inventory Management (4 tests)
# ✓ MonCash Webhook Processing (5 tests)
# ✓ Multi-Tenant Isolation (4 tests)
# ✓ Performance and Concurrency (4 tests)
```

### Manual Testing Checklist

```
✓ Cart CRUD operations work
✓ Tax calculation correct (10% TCA)
✓ Order creation with FSM
✓ State transitions valid
✓ Inventory decrements on authorized payment
✓ MonCash webhook triggers state change
✓ Multi-tenant isolation verified
✓ Redis caching functional
✓ Catalog endpoint returns published products
✓ Catalog caching works (check cache headers)
```

---

## Troubleshooting

### Issue: "Cart service not initialized"

**Cause:** Module registration failed
**Solution:**

```bash
# Check module registration
npm run build 2>&1 | grep -i cart

# Should see: "Module cart registered successfully"

# If not, verify src/modules/cart/index.ts exists and is valid
ls -la backend/src/modules/cart/
```

### Issue: "Order state transition failed"

**Cause:** Attempting invalid state transition
**Solution:**

```bash
# Check current order state
SELECT state FROM "order" WHERE id = 'order_123';

# Check valid next states from states.ts
# DRAFT → PENDING_PAYMENT, CANCELLED
# PENDING_PAYMENT → AUTHORIZED, CANCELLED
# AUTHORIZED → CAPTURED, CANCELLED
# etc.
```

### Issue: "Tax calculation not applied"

**Cause:** Tax provider not initialized
**Solution:**

```bash
# Check tax provider in logs
npm run dev 2>&1 | grep -i "tax"

# Should see: "[Tax Module] Haiti TCA provider initialized successfully"

# Verify tax_config table has entry
SELECT * FROM tax_config WHERE tenant_id = '{tenant_id}';
```

### Issue: "Webhook signature invalid"

**Cause:** MONCASH_WEBHOOK_SECRET not configured
**Solution:**

```bash
# Set webhook secret
export MONCASH_WEBHOOK_SECRET="your-secret-key-here"

# Or add to .env
echo "MONCASH_WEBHOOK_SECRET=your-secret-key-here" >> .env

# Restart server
npm run dev
```

### Issue: "Redis connection failed"

**Cause:** Redis not running or wrong URL
**Solution:**

```bash
# Check Redis is running
redis-cli ping
# Should return: PONG

# Verify Redis URL in .env
echo $REDIS_URL
# Should be: redis://localhost:6379

# If using different URL, update .env
export REDIS_URL=redis://your-redis-host:6379
```

---

## Performance Tuning

### Redis Cache Configuration

Current settings in `src/modules/cart/utils/cart-redis-adapter.ts`:

```typescript
private readonly cacheTTL: number = 604800 // 7 days
```

**Recommended values:**
- Development: 300 seconds (5 minutes)
- Staging: 3600 seconds (1 hour)
- Production: 604800 seconds (7 days)

### Catalog Cache

Current settings in `src/api/store/catalog/aggregated/route.ts`:

```typescript
await redis.setex(cacheKey, 300, JSON.stringify(result))
```

**Recommended values:**
- Fast-changing catalog: 60 seconds
- Moderate: 300 seconds (5 minutes)
- Static catalog: 3600 seconds (1 hour)

### Database Indexes

Created by migrations for performance:

```sql
CREATE INDEX idx_cart_session_tenant ON cart_session(tenant_id);
CREATE INDEX idx_cart_session_expires ON cart_session(expires_at);
CREATE INDEX idx_order_state ON "order"(state);
CREATE INDEX idx_order_reference ON "order"(reference_id);
```

---

## Security Best Practices

1. **Webhook Signature Verification**
   - Always set `MONCASH_WEBHOOK_SECRET`
   - Signature validated with timing-safe comparison
   - Prevents replay attacks with timestamp validation

2. **Multi-Tenant Isolation**
   - RLS enforced at database level
   - All queries include tenant_id
   - No cross-tenant data leakage possible

3. **Cart Session Security**
   - Sessions expire after 7 days
   - Sensitive data not stored in Redis alone
   - PostgreSQL is source of truth

4. **Order State Integrity**
   - FSM prevents invalid state transitions
   - Audit trail records all changes
   - Cannot skip steps or go backward

---

## Next Steps

1. ✅ Run all database migrations
2. ✅ Start server and verify module initialization
3. ✅ Test cart → order → payment flow manually
4. ✅ Run integration tests: `npm test checkout-flow.test.ts`
5. ✅ Configure webhook secret for production
6. ✅ Set appropriate cache TTLs for your use case
7. ✅ Monitor Redis cache hit rate
8. ✅ Load test with concurrent checkouts
9. ✅ Set up alerts for failed webhooks
10. ✅ Document any customizations

---

## Support

**Documentation Files:**
- `SETUP_GUIDE.md` (this file) - Installation and configuration
- `API_REFERENCE.md` - Complete endpoint documentation
- `CHECKOUT_FLOW.md` - Detailed checkout process documentation

**For Issues:**
1. Check troubleshooting section above
2. Review application logs for detailed errors
3. Verify all environment variables are set
4. Check database indexes are created
5. Confirm Redis is accessible
6. Contact support with requestId from error response
