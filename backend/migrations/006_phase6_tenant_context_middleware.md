# Phase 6: TenantContextMiddleware (Node.js/TypeScript)

## Overview

Phase 6 implements the application-level tenant context middleware that:
1. Extracts tenant ID from HTTP requests (header or subdomain)
2. Validates tenant exists and is active
3. Sets up AsyncLocalStorage for request-level isolation
4. Sets PostgreSQL session variable for RLS enforcement

## Files Created

### 1. `src/api/tenant-context.ts`
AsyncLocalStorage setup for per-request tenant isolation.

**Exports:**
- `TenantContext` interface
- `tenantAsyncLocalStorage` — AsyncLocalStorage instance
- `getTenantContext()` — Retrieve current context (may be undefined)
- `assertTenantContext()` — Assert context exists (throws if not)

**Usage:**
```typescript
import { getTenantContext, assertTenantContext } from "@/api/tenant-context"

const context = getTenantContext()
const context = assertTenantContext() // throws if not found
```

### 2. `src/api/tenant-context-handler.ts`
Middleware implementation that resolves tenant and sets context.

**Key Functions:**
- `resolveTenant(req)` — Extract and validate tenant from request
- `createTenantContextMiddleware()` — Create middleware handler
- `validateTenant(req, identifier)` — Verify tenant exists in database

**Tenant Resolution Priority:**
1. `x-tenant-id` header
2. Subdomain (e.g., `tenant-a.example.com`)

**Database Session Setup:**
```sql
SELECT set_config('app.current_tenant', '550e8400-...', false)
```

### 3. `src/api/middlewares.ts` (Updated)
Registered TenantContextMiddleware on all routes.

```typescript
routes: [
  {
    matcher: "/*",
    method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
    middlewares: [createTenantContextMiddleware()],
  },
]
```

### 4. `src/modules/tenant/models/tenant.ts`
TypeORM model for the tenants table.

**Columns:**
- `id` (UUID, Primary Key)
- `slug` (VARCHAR, UNIQUE)
- `name` (VARCHAR)
- `email`, `phone` (VARCHAR, nullable)
- `payment_config` (JSONB)
- `currency_code`, `country_code`, `timezone`
- `status` (active|suspended|archived)
- `is_active` (Boolean)
- `created_at`, `updated_at` (Timestamps)

### 5. `src/modules/tenant/service.ts`
MedusaService for tenant operations.

**Methods:**
- `retrieve(tenantId, config)` — Get tenant by ID
- `list(filters, config)` — List tenants
- `create(data)` — Create tenant
- `update(tenantId, data)` — Update tenant
- `delete(tenantId)` — Delete tenant

### 6. `src/modules/tenant/index.ts`
Module definition and exports.

### 7. `medusa-config.ts` (Updated)
Registered tenant module in configuration.

```typescript
modules: [
  {
    resolve: "./src/modules/tenant",
  },
]
```

### 8. `src/api/routes/hello.ts`
Example route demonstrating tenant context usage.

**Example Request:**
```bash
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000" \
     http://localhost:9000/hello
```

**Response:**
```json
{
  "message": "Hello from multi-tenant API",
  "tenant": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "slug": "tenant-a",
    "name": "Tenant A"
  }
}
```

## How It Works

### Request Lifecycle

```
1. HTTP Request arrives
   ├─ GET /api/products
   └─ Header: x-tenant-id: 550e8400-...

2. TenantContextMiddleware
   ├─ Extract x-tenant-id from header
   ├─ Query database: SELECT * FROM tenants WHERE id = ... AND is_active = true
   ├─ Validate tenant found
   └─ Create TenantContext object

3. AsyncLocalStorage.run()
   ├─ Store context (isolated per-request)
   ├─ Execute: SET app.current_tenant = '550e8400-...'
   └─ Next middleware/route handler

4. Route Handler Executes
   ├─ Can call getTenantContext() → returns current context
   ├─ Database queries use RLS policy
   │  └─ WHERE tenant_id = current_app_tenant() [automatic]
   └─ Return response

5. Response Sent
   └─ Next request gets fresh context
```

## Security Flow

```
Request → TenantContextMiddleware → Validation
                                        ↓
                            ┌─────────────────┐
                            │ Tenant in DB?   │
                            │ is_active?      │
                            └─────────────────┘
                                    ↓
                    ┌───────────────────────────┐
                    │ Set app.current_tenant    │
                    │ PostgreSQL Session Var    │
                    └───────────────────────────┘
                                    ↓
                    ┌───────────────────────────┐
                    │ RLS Policies Enforced     │
                    │ SELECT * FROM product     │
                    │ WHERE tenant_id = ...     │
                    └───────────────────────────┘
```

## Testing the Middleware

### Test 1: Valid Tenant Header

```bash
curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000" \
     http://localhost:9000/hello
```

**Expected Response:**
```json
{
  "message": "Hello from multi-tenant API",
  "tenant": {
    "id": "550e8400-...",
    "slug": "tenant-a",
    "name": "Tenant A"
  }
}
```

### Test 2: Missing Tenant Header

```bash
curl http://localhost:9000/hello
```

**Expected Response:**
```json
{
  "error": "Tenant resolution failed",
  "message": "Tenant ID not provided (x-tenant-id header or subdomain required)"
}
```

### Test 3: Invalid Tenant ID

```bash
curl -H "x-tenant-id: invalid-uuid" \
     http://localhost:9000/hello
```

**Expected Response:**
```json
{
  "error": "Tenant resolution failed",
  "message": "Tenant not found or inactive: invalid-uuid"
}
```

## Error Handling

| Scenario | HTTP Status | Response |
|----------|------------|----------|
| No tenant ID provided | 403 | "Tenant ID not provided..." |
| Tenant not found | 403 | "Tenant not found or inactive..." |
| Tenant is inactive | 403 | "Tenant not found or inactive..." |
| Database error | 403 | "Failed to initialize database session" |
| RLS policy violation | 403 | Query returns empty result |

## Performance Characteristics

### AsyncLocalStorage
- **Time Complexity:** O(1) per getTenantContext() call
- **Space Complexity:** Minimal (single object per request)
- **No shared state** between concurrent requests
- **Garbage collected** after request completes

### Tenant Validation
- **Current:** Database lookup on every request
- **Database query:** Single indexed lookup by ID or slug
- **Next step (Phase 7):** Redis cache with 1-hour TTL

## Integration with Database

All database queries automatically use RLS:

```typescript
// Before middleware
SELECT * FROM product
// → Returns nothing (no tenant set)

// After middleware with RLS
SELECT * FROM product
// → WHERE tenant_id = current_app_tenant()
// → Only returns tenant's products
```

## Next Steps

### Phase 7: Redis Cache
- Cache tenant lookup results
- TTL: 1 hour per tenant
- Invalidate on tenant updates

### Phase 8: Integration Tests
- Test 2+ tenants with data isolation
- Verify RLS blocks cross-tenant access
- Test cache hit/miss scenarios

## Deployment Notes

### Environment Variables Required
```env
DATABASE_URL=postgres://medusa:medusa@localhost:5432/medusa_db
REDIS_URL=redis://localhost:6379
```

### Database Verification
Before deploying, ensure:
1. Tenants table exists
2. RLS is enabled on multi-tenant tables
3. Tenant lock triggers are in place
4. `current_app_tenant()` function exists

```bash
# Verify setup
docker exec tds-postgres psql -U medusa -d medusa_db << EOF
SELECT count(*) FROM tenants;
SELECT count(*) FROM pg_policies;
SELECT routine_name FROM information_schema.routines WHERE routine_name = 'current_app_tenant';
EOF
```

## Troubleshooting

### "Tenant context not found" Error
Ensure route goes through TenantContextMiddleware. Check `src/api/middlewares.ts` matcher and method configuration.

### "Tenant not found or inactive" Error
- Verify tenant exists: `SELECT * FROM tenants WHERE id = '...'`
- Check is_active: `SELECT is_active FROM tenants WHERE id = '...'`
- Verify slug if using subdomain resolution

### RLS Not Working
1. Check RLS enabled: `SELECT relrowsecurity FROM pg_class WHERE relname = 'product'`
2. Verify policy exists: `SELECT * FROM pg_policies WHERE tablename = 'product'`
3. Test session variable: `SELECT current_setting('app.current_tenant', true)`
