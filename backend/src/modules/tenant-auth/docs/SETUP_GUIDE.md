# Multi-Tenant Authentication Setup Guide

**Status:** ✅ Complete
**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Overview

This guide covers the setup and configuration of the Multi-Tenant Authentication Module (Lot 4) which enables:
- Merchant registration with automatic tenant creation
- Customer registration within existing tenants
- Same email on different tenants with separate credentials
- JWT tokens scoped by tenant_id
- Role-based access control (admin, merchant, customer)

---

## Prerequisites

**Required Lot Completions:**
- ✅ Lot 1: Infrastructure & Foundations
- ✅ Lot 2: Multi-tenant Architecture (RLS, AsyncLocalStorage, tenant context)
- ✅ Lot 3: MonCash Payment Module (security improvements)

**Environment Requirements:**
- Node.js 18+
- PostgreSQL 13+
- MedusaJS v2.13.1+

**Required Environment Variables:**
- `JWT_SECRET` - Secret key for JWT token signing (32+ characters)
- `COOKIE_SECRET` - Secret for session cookies (32+ characters)

---

## Installation Steps

### Step 1: Database Migration

Run the new migration to extend MedusaJS auth tables with tenant support:

```bash
# Run all pending migrations
npm run db:migrate

# Or specifically:
npm run db:migrate -- --path=backend/migrations/012_extend_auth_tables_for_tenancy.sql
```

**Verification:**
```sql
-- Check columns were added
\d auth_identity
\d provider_identity
\d "user"

-- Verify RLS policies
SELECT tablename, policyname FROM pg_policies
WHERE tablename IN ('auth_identity', 'provider_identity');

-- Check unique constraint
SELECT * FROM pg_indexes
WHERE tablename = 'provider_identity'
AND indexname LIKE '%tenant%';
```

### Step 2: Update Environment Variables

Add required variables to `.env`:

```env
# JWT & Cookie Secrets (Generate secure random values)
JWT_SECRET=your-random-32-char-secret-key-here
COOKIE_SECRET=your-random-32-char-secret-key-here

# Optional: Token expiration (default: 24h)
JWT_EXPIRES_IN=24h
```

**Generate secure secrets:**
```bash
# Linux/Mac
openssl rand -base64 32

# Or use Node
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Step 3: Register Tenant-Auth Module

The module is automatically registered by MedusaJS when placed in `src/modules/tenant-auth/`.

**Verify registration:**
```bash
npm run build
npm run dev

# Check logs for:
# "Module tenant-auth registered successfully"
```

### Step 4: Verify Endpoints

Once the application starts, verify the new endpoints exist:

```bash
# Test merchant registration endpoint
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {
      "slug": "test-store",
      "name": "Test Store"
    },
    "user": {
      "email": "admin@teststore.com",
      "password": "SecurePassword123!",
      "first_name": "Admin",
      "last_name": "User"
    }
  }'

# Expected response (201):
# {
#   "success": true,
#   "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
#   "tenant": { "id": "...", "slug": "test-store", "name": "Test Store" },
#   "user": { "id": "...", "email": "admin@teststore.com", "role": "admin" }
# }
```

---

## Configuration

### JWT Token Expiration

Control how long JWT tokens remain valid:

```env
# Options: "1h", "24h", "7d", "30d", or seconds: 3600
JWT_EXPIRES_IN=24h
```

### Role Definitions

Users can have these roles:

| Role | Description | Permissions |
|------|-------------|-------------|
| `admin` | Tenant administrator | Full store access, user management, settings |
| `merchant` | Store owner | Manage products, orders, payments |
| `customer` | Store customer | Browse products, place orders, manage account |

---

## Endpoint Documentation

### Merchant Registration

**POST** `/admin/tenants/register`

Creates a new tenant (store) with an admin user account.

**Request:**
```json
{
  "tenant": {
    "slug": "store-unique-id",
    "name": "Store Display Name",
    "email": "admin@example.com"
  },
  "user": {
    "email": "admin@example.com",
    "password": "SecurePassword123!",
    "first_name": "John",
    "last_name": "Doe"
  }
}
```

**Response (201):**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "tenant": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "slug": "store-unique-id",
    "name": "Store Display Name"
  },
  "user": {
    "id": "user_123",
    "email": "admin@example.com",
    "role": "admin"
  }
}
```

**Errors:**
- `400 Bad Request` - Missing required fields
- `409 Conflict` - Duplicate slug or email
- `500 Internal Server Error` - Database error

---

### Customer Registration

**POST** `/store/auth/register`

Creates a new customer account within an existing tenant.

**Required:** `x-tenant-id` header or subdomain-based tenant context

**Request:**
```json
{
  "email": "customer@example.com",
  "password": "SecurePassword123!",
  "first_name": "Jane",
  "last_name": "Smith"
}
```

**Request (with header):**
```bash
curl -X POST http://localhost:7001/store/auth/register \
  -H "Content-Type: application/json" \
  -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000" \
  -d '{...}'
```

**Response (201):**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "customer": {
    "id": "customer_123",
    "email": "customer@example.com"
  }
}
```

**Errors:**
- `400 Bad Request` - Invalid email or weak password
- `403 Forbidden` - Missing tenant context
- `409 Conflict` - Duplicate email on same tenant
- `500 Internal Server Error` - Database error

---

## Testing Guide

### 1. Test Merchant Registration

```bash
# Register new merchant
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "merchant1", "name": "Merchant 1"},
    "user": {"email": "merchant1@example.com", "password": "Password123!"}
  }'

# Extract token from response
TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
TENANT_ID="550e8400-e29b-41d4-a716-446655440000"
```

### 2. Test Same Email on Different Tenants

```bash
# Register email on Tenant A
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "tenant-a", "name": "Tenant A"},
    "user": {"email": "sameemail@example.com", "password": "Password123!"}
  }'

# Register same email on Tenant B (should succeed)
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "tenant-b", "name": "Tenant B"},
    "user": {"email": "sameemail@example.com", "password": "Password123!"}
  }'

# Both registrations should succeed with different tokens
```

### 3. Test Customer Registration

```bash
# Get tenant ID from merchant registration
TENANT_ID="550e8400-e29b-41d4-a716-446655440000"

# Register customer on tenant
curl -X POST http://localhost:7001/store/auth/register \
  -H "Content-Type: application/json" \
  -H "x-tenant-id: $TENANT_ID" \
  -d '{
    "email": "customer@example.com",
    "password": "Password123!",
    "first_name": "John",
    "last_name": "Doe"
  }'
```

### 4. Test JWT Token Scoping

```bash
# Register on Tenant A
TENANT_A_RESPONSE=$(curl -s -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{...}')
TOKEN_A=$(echo $TENANT_A_RESPONSE | jq -r '.token')
TENANT_A_ID=$(echo $TENANT_A_RESPONSE | jq -r '.tenant.id')

# Register on Tenant B
TENANT_B_RESPONSE=$(curl -s -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{...}')
TENANT_B_ID=$(echo $TENANT_B_RESPONSE | jq -r '.tenant.id')

# Try to use Token A on Tenant B (should fail with 403)
curl -X GET http://localhost:7001/admin/stores \
  -H "Authorization: Bearer $TOKEN_A" \
  -H "x-tenant-id: $TENANT_B_ID"

# Expected: 403 Forbidden with error "tenant_mismatch"
```

### 5. Run Integration Tests

```bash
# Run all tests
npm test

# Run specific test file
npm test tenant-auth.test.ts

# Run with coverage
npm test -- --coverage
```

---

## Troubleshooting

### Issue: Migration fails with "auth_identity table not found"

**Cause:** MedusaJS auth migrations haven't run yet
**Solution:** Ensure MedusaJS module is properly registered in `medusa-config.ts`

```typescript
{
  resolve: "@medusajs/auth",
  // ... config
}
```

### Issue: "JWT_SECRET not configured" error

**Cause:** Environment variable missing
**Solution:** Add `JWT_SECRET` to `.env` file

```bash
JWT_SECRET=$(openssl rand -base64 32)
echo "JWT_SECRET=$JWT_SECRET" >> .env
```

### Issue: Same email registration fails on different tenants

**Cause:** Old unique constraint still exists
**Solution:** Verify migration ran correctly

```sql
SELECT * FROM pg_indexes
WHERE tablename = 'provider_identity'
AND indexname LIKE '%tenant%';

-- Should show: IDX_provider_identity_tenant_provider_entity
-- Should NOT show old index
```

### Issue: 403 Forbidden when registering customer

**Cause:** Missing tenant context (x-tenant-id header)
**Solution:** Include tenant header in request

```bash
curl -X POST http://localhost:7001/store/auth/register \
  -H "x-tenant-id: <TENANT_ID>" \
  ...
```

---

## Security Best Practices

1. **Never log passwords** - Passwords are hashed with scrypt-kdf, never stored as plain text
2. **Use HTTPS in production** - JWT tokens should only be transmitted over HTTPS
3. **Rotate JWT_SECRET regularly** - Change JWT_SECRET every 90 days
4. **Implement rate limiting** - Prevent brute force attacks on registration/login endpoints
5. **Enable CORS properly** - Restrict to known domains in production
6. **Validate email addresses** - Consider email verification for customer accounts
7. **Implement MFA** - Optional: Add multi-factor authentication for admin accounts

---

## Next Steps

1. ✅ Complete setup and verify endpoints work
2. ✅ Run integration tests to ensure multi-tenant isolation
3. ✅ Test same email registration on different tenants
4. ✅ Deploy to staging environment
5. ✅ Monitor JWT token generation and validation
6. ✅ Document any custom roles or permissions needed
7. ✅ Train support team on merchant/customer account management

---

## Support

For issues or questions:
1. Check this SETUP_GUIDE for common troubleshooting
2. Review ARCHITECTURE.md for system design
3. Check API_REFERENCE.md for endpoint details
4. Review integration tests for usage examples

**Documentation Files:**
- `SETUP_GUIDE.md` (this file) - Setup and configuration
- `ARCHITECTURE.md` - System design and JWT structure
- `API_REFERENCE.md` - Endpoint documentation
