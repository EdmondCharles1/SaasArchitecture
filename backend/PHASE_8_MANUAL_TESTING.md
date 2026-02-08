# Phase 8: Manual Testing Guide

Complete manual testing guide to verify multi-tenant isolation without running tests.

## Prerequisites

- Docker containers running (PostgreSQL, Redis, Medusa)
- psql installed or use: `docker exec -it tds-postgres psql -U medusa -d medusa_db`
- curl installed
- Redis CLI or use: `docker exec -it tds-redis redis-cli`

## Test Setup

### Create Test Data

```bash
# Connect to PostgreSQL
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- Create test tenants
INSERT INTO tenants (id, slug, name, is_active)
VALUES
  ('550e8400-e29b-41d4-a716-446655440001', 'tenant-a', 'Tenant A', true),
  ('550e8400-e29b-41d4-a716-446655440002', 'tenant-b', 'Tenant B', true);

-- Create products for Tenant A
INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
VALUES
  ('prod-a-001', 'Product A1', 'product-a1', false, 'published', '550e8400-e29b-41d4-a716-446655440001'),
  ('prod-a-002', 'Product A2', 'product-a2', false, 'published', '550e8400-e29b-41d4-a716-446655440001');

-- Create products for Tenant B
INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
VALUES
  ('prod-b-001', 'Product B1', 'product-b1', false, 'published', '550e8400-e29b-41d4-a716-446655440002'),
  ('prod-b-002', 'Product B2', 'product-b2', false, 'published', '550e8400-e29b-41d4-a716-446655440002');

-- Verify data
SELECT count(*) as total_tenants FROM tenants;
SELECT count(*) as total_products FROM product;
```

---

## Test 1: RLS Policy - Tenant Data Isolation

**Objective:** Verify that each tenant only sees their own data via RLS policies.

### Step 1A: View All Products (No Tenant Set)

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- No tenant context set - RLS should block all access
SELECT id, title, tenant_id FROM product;
-- Expected: (0 rows)
```

### Step 1B: Set Tenant A Context

```sql
-- Set session variable for Tenant A
SELECT set_config('app.current_tenant', '550e8400-e29b-41d4-a716-446655440001', false);

-- Query products
SELECT id, title, tenant_id FROM product;
-- Expected: 2 rows (Product A1, Product A2)
```

### Step 1C: Set Tenant B Context

```sql
-- Set session variable for Tenant B
SELECT set_config('app.current_tenant', '550e8400-e29b-41d4-a716-446655440002', false);

-- Query products
SELECT id, title, tenant_id FROM product;
-- Expected: 2 rows (Product B1, Product B2)
-- Tenant A products should NOT be visible
```

### Step 1D: Clear Context

```sql
-- Reset context
SELECT set_config('app.current_tenant', NULL, false);

-- Query products again
SELECT id, title, tenant_id FROM product;
-- Expected: (0 rows) - RLS blocks without tenant context
```

✅ **Test 1 Complete** — RLS is enforcing data isolation

---

## Test 2: Tenant Lock Trigger - Prevent tenant_id Modification

**Objective:** Verify trigger blocks updates to tenant_id column.

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

### Step 2A: Attempt to Update tenant_id (Should Fail)

```sql
-- Set context for Tenant A
SELECT set_config('app.current_tenant', '550e8400-e29b-41d4-a716-446655440001', false);

-- Try to change tenant_id to Tenant B
UPDATE product
SET tenant_id = '550e8400-e29b-41d4-a716-446655440002'
WHERE id = 'prod-a-001';

-- Expected: ERROR - Cannot modify tenant_id for an existing record
```

### Step 2B: Verify Other Columns Can Be Updated

```sql
-- Update title (should work)
UPDATE product
SET title = 'Updated Product A1'
WHERE id = 'prod-a-001';

-- Expected: UPDATE 1

-- Verify change
SELECT id, title FROM product WHERE id = 'prod-a-001';
-- Expected: prod-a-001 | Updated Product A1
```

✅ **Test 2 Complete** — Trigger is protecting tenant_id

---

## Test 3: Composite Indexes - Performance Optimization

**Objective:** Verify composite indexes are created for query optimization.

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- List all tenant-related indexes
SELECT indexname, tablename
FROM pg_indexes
WHERE tablename IN ('product', 'order', 'cart', 'customer', 'payment_collection', 'fulfillment', 'user', 'sales_channel', 'inventory_item')
AND indexname LIKE 'idx_%tenant%'
ORDER BY tablename, indexname;

-- Expected: 13 rows with indexes like:
-- idx_product_tenant_id
-- idx_product_tenant_status
-- idx_order_tenant_id
-- idx_order_tenant_created
-- etc.
```

✅ **Test 3 Complete** — All indexes exist

---

## Test 4: Middleware - Tenant Context via HTTP Header

**Objective:** Verify middleware correctly extracts and validates tenant from x-tenant-id header.

### Step 4A: Valid Tenant Header

```bash
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440001" \
     http://localhost:9000/hello
```

**Expected Response:**
```json
{
  "message": "Hello from multi-tenant API",
  "tenant": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "slug": "tenant-a",
    "name": "Tenant A"
  }
}
```

### Step 4B: Missing Tenant Header

```bash
curl http://localhost:9000/hello
```

**Expected Response (403):**
```json
{
  "error": "Tenant resolution failed",
  "message": "Tenant ID not provided (x-tenant-id header or subdomain required)"
}
```

### Step 4C: Invalid Tenant ID

```bash
curl -H "x-tenant-id: invalid-uuid" \
     http://localhost:9000/hello
```

**Expected Response (403):**
```json
{
  "error": "Tenant resolution failed",
  "message": "Tenant not found or inactive: invalid-uuid"
}
```

✅ **Test 4 Complete** — Middleware is working

---

## Test 5: Redis Cache - Performance Improvement

**Objective:** Verify Redis cache is reducing database queries.

### Step 5A: Monitor Redis Cache Activity

**Terminal 1:**
```bash
docker exec -it tds-redis redis-cli MONITOR
```

**Terminal 2:**
```bash
# First request (cache miss - hits database)
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440001" \
     http://localhost:9000/hello

# Second request (cache hit - Redis)
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440001" \
     http://localhost:9000/hello

# Third request (cache hit - Redis)
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440001" \
     http://localhost:9000/hello
```

**Expected Terminal 1 Output:**
```
GET tenant:550e8400-e29b-41d4-a716-446655440001     ← Lookup (miss)
SET tenant:550e8400-... ...                         ← Store in cache
GET tenant:550e8400-e29b-41d4-a716-446655440001     ← Lookup (hit)
GET tenant:550e8400-e29b-41d4-a716-446655440001     ← Lookup (hit)
```

### Step 5B: Check Cache Stats

```bash
docker exec -it tds-redis redis-cli
```

```
> KEYS tenant:*
1) "tenant:550e8400-e29b-41d4-a716-446655440001"
2) "tenant:550e8400-e29b-41d4-a716-446655440002"

> GET tenant:550e8400-e29b-41d4-a716-446655440001
"{\"id\":\"550e8400-...\",\"slug\":\"tenant-a\",\"name\":\"Tenant A\",\"is_active\":true}"

> TTL tenant:550e8400-e29b-41d4-a716-446655440001
(integer) 3599  # Expires in ~1 hour
```

✅ **Test 5 Complete** — Cache is working and storing data

---

## Test 6: Current_app_tenant() Function

**Objective:** Verify PostgreSQL function for tenant context retrieval.

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- Function should exist
SELECT routine_name FROM information_schema.routines
WHERE routine_name = 'current_app_tenant';
-- Expected: current_app_tenant

-- Test function behavior
-- When no tenant is set
SELECT current_app_tenant();
-- Expected: NULL

-- When tenant is set
SELECT set_config('app.current_tenant', '550e8400-e29b-41d4-a716-446655440001', false);
SELECT current_app_tenant();
-- Expected: 550e8400-e29b-41d4-a716-446655440001

-- Clear and verify
SELECT set_config('app.current_tenant', NULL, false);
SELECT current_app_tenant();
-- Expected: NULL
```

✅ **Test 6 Complete** — Function is working

---

## Test 7: RLS Policies - All Tables Protected

**Objective:** Verify RLS is enabled and policies exist on all multi-tenant tables.

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- Check RLS is enabled
SELECT tablename, rowsecurity
FROM pg_tables
WHERE tablename IN ('product', 'order', 'cart', 'customer', 'payment_collection', 'fulfillment', 'user', 'sales_channel', 'inventory_item')
ORDER BY tablename;

-- Expected: 9 rows, all with rowsecurity = t (true)

-- Check policies exist
SELECT tablename, policyname
FROM pg_policies
WHERE tablename IN ('product', 'order', 'cart', 'customer', 'payment_collection', 'fulfillment', 'user', 'sales_channel', 'inventory_item')
ORDER BY tablename;

-- Expected: 9 rows (one policy per table)
```

✅ **Test 7 Complete** — RLS is properly configured

---

## Test 8: Complete End-to-End Scenario

**Objective:** Simulate real multi-tenant workflow.

### Step 8A: Setup

```bash
# Create test tenants
docker exec -it tds-postgres psql -U medusa -d medusa_db << 'EOF'
INSERT INTO tenants (id, slug, name, is_active) VALUES
  ('e2e-tenant-1', 'acme-corp', 'ACME Corp', true),
  ('e2e-tenant-2', 'widgets-inc', 'Widgets Inc', true);

INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id) VALUES
  ('acme-prod-1', 'ACME Product 1', 'acme-prod-1', false, 'published', 'e2e-tenant-1'),
  ('widget-prod-1', 'Widget Product 1', 'widget-prod-1', false, 'published', 'e2e-tenant-2');
EOF
```

### Step 8B: Test ACME Corp Access

```bash
# ACME Corp requests their products
curl -H "x-tenant-id: e2e-tenant-1" \
     http://localhost:9000/api/products

# Expected: Only ACME products (RLS filters automatically)
```

### Step 8C: Test Widgets Inc Access

```bash
# Widgets Inc requests their products
curl -H "x-tenant-id: e2e-tenant-2" \
     http://localhost:9000/api/products

# Expected: Only Widgets products (RLS filters automatically)
```

### Step 8D: Verify Isolation at Database Level

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db
```

```sql
-- ACME context
SELECT set_config('app.current_tenant', 'e2e-tenant-1', false);
SELECT id, title FROM product;
-- Expected: 1 row (acme-prod-1)

-- Widgets context
SELECT set_config('app.current_tenant', 'e2e-tenant-2', false);
SELECT id, title FROM product;
-- Expected: 1 row (widget-prod-1)
```

✅ **Test 8 Complete** — E2E workflow successful

---

## Performance Metrics

Record these metrics during testing:

```bash
# Measure response times
time curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440001" \
     http://localhost:9000/hello

# First request (cache miss):  ~50-100ms
# Subsequent requests (cache hit): ~5-20ms
```

---

## Cleanup

```bash
docker exec -it tds-postgres psql -U medusa -d medusa_db << 'EOF'
-- Remove test data
DELETE FROM product WHERE id LIKE 'prod-%' OR id LIKE 'acme-%' OR id LIKE 'widget-%';
DELETE FROM tenants WHERE slug LIKE 'tenant-%' OR slug LIKE 'acme-%' OR slug LIKE 'widgets-%';
EOF

# Clear Redis cache
docker exec -it tds-redis redis-cli FLUSHDB
```

---

## Summary Checklist

- [ ] Test 1: RLS isolation works ✅
- [ ] Test 2: Trigger blocks tenant_id modification ✅
- [ ] Test 3: Composite indexes exist ✅
- [ ] Test 4: Middleware validates tenants ✅
- [ ] Test 5: Redis cache improves performance ✅
- [ ] Test 6: current_app_tenant() function works ✅
- [ ] Test 7: RLS policies protect all tables ✅
- [ ] Test 8: E2E workflow successful ✅

**All tests passed = Lot 2 complete and production-ready! 🚀**
