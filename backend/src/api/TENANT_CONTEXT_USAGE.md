# Tenant Context Usage Guide

## Overview

The Tenant Context Middleware automatically handles:
1. **Tenant Resolution** — Extract tenant ID from request headers or subdomain
2. **AsyncLocalStorage** — Isolate tenant context per request
3. **PostgreSQL RLS** — Set `app.current_tenant` session variable

## How It Works

### Request Flow

```
HTTP Request
    ↓
TenantContextMiddleware
    ├─ Extract x-tenant-id header or subdomain
    ├─ Validate tenant exists & is active
    ├─ Set AsyncLocalStorage context
    ├─ Set PostgreSQL session variable
    └─ Continue to route handler
```

## Using Tenant Context in Code

### Getting Current Tenant

```typescript
import { getTenantContext, assertTenantContext } from "@/api/tenant-context"

// Option 1: Get context (may be undefined)
const context = getTenantContext()
if (context) {
  console.log(`Current tenant: ${context.tenantId}`)
}

// Option 2: Assert context exists (throws if not found)
const context = assertTenantContext()
console.log(`Tenant ID: ${context.tenantId}`)
console.log(`Tenant Slug: ${context.tenantSlug}`)
console.log(`Tenant Name: ${context.tenantName}`)
```

## Making Requests with Tenant ID

### Option 1: Using x-tenant-id Header

```bash
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000" \
     http://localhost:9000/api/products
```

```typescript
fetch("http://localhost:9000/api/products", {
  headers: {
    "x-tenant-id": "550e8400-e29b-41d4-a716-446655440000"
  }
})
```

### Option 2: Using Subdomain

```bash
curl http://tenant-a.example.com/api/products
```

The middleware will extract `tenant-a` and look up the tenant by slug.

## Database Queries with RLS

Once the middleware runs, all PostgreSQL queries automatically respect RLS:

```typescript
// This query only returns products for the current tenant
// RLS policy automatically filters by tenant_id = current_app_tenant()
const products = await db.query("SELECT * FROM product")
```

## Error Handling

### Missing Tenant ID

```
Error: Tenant ID not provided (x-tenant-id header or subdomain required)
Response: 403 Forbidden
```

### Invalid/Inactive Tenant

```
Error: Tenant not found or inactive: invalid-slug
Response: 403 Forbidden
```

## Testing Tenant Isolation

### Test 1: Verify Different Tenants See Different Data

```bash
# Tenant A requests products
curl -H "x-tenant-id: tenant-a-id" http://localhost:9000/api/products

# Tenant B requests products
curl -H "x-tenant-id: tenant-b-id" http://localhost:9000/api/products

# Results should show different products due to RLS policy
```

### Test 2: Verify Session Variable is Set

```sql
-- Connect to database
docker exec tds-postgres psql -U medusa -d medusa_db

-- Check current tenant in session
SELECT current_setting('app.current_tenant', true);
```

## Performance Considerations

### AsyncLocalStorage
- **Zero overhead** when context is retrieved in the same async context
- Request-isolated: concurrent requests have separate contexts
- No shared state between requests

### PostgreSQL RLS
- **Policy evaluation** happens for every query
- **Indexes on tenant_id** optimize filtering
- **Composite indexes** on (tenant_id, other_columns) for frequent queries

### Tenant Validation Cache (Phase 7)

Currently validates tenant on every request. Phase 7 adds Redis caching:

```typescript
// Before: Direct DB lookup
validateTenant(tenantSlug) // → SELECT FROM tenants WHERE slug = ...

// After: Redis cache with TTL
validateTenant(tenantSlug) // → Cache hit (fast) or DB lookup
```

## Security Notes

1. **RLS is mandatory** — Preventing tenant_id modification at the app layer is not enough
2. **Trigger lock** — Prevents accidental tenant_id updates via application bug
3. **Header validation** — x-tenant-id is validated against database
4. **Subdomain validation** — Only valid tenant slugs are accepted

## Troubleshooting

### "Tenant context not found" Error

This means a function was called without going through the TenantContextMiddleware.

**Solution**: Ensure the middleware is applied to your route:

```typescript
// In src/api/middlewares.ts
routes: [
  {
    matcher: "/*",
    method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    middlewares: [createTenantContextMiddleware()],
  },
]
```

### RLS Policy Not Filtering Results

Check that:
1. `current_app_tenant()` function exists in PostgreSQL
2. RLS is enabled: `ALTER TABLE product ENABLE ROW LEVEL SECURITY;`
3. Policy exists: `SELECT * FROM pg_policies WHERE tablename = 'product';`
4. Session variable is set: `SELECT current_setting('app.current_tenant', true);`

## Next Steps (Phase 7)

Implement Redis caching for tenant resolution to avoid database lookup on every request.
