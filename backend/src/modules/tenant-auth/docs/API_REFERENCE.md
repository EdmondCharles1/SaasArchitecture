# Multi-Tenant Authentication API Reference

**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Table of Contents

1. [Merchant Registration](#merchant-registration)
2. [Customer Registration](#customer-registration)
3. [Error Codes](#error-codes)
4. [HTTP Status Codes](#http-status-codes)
5. [Examples](#examples)

---

## Merchant Registration

### Endpoint

```
POST /admin/tenants/register
```

### Description

Creates a new merchant tenant (store) with an admin user account in a single atomic transaction.

### Authentication

**Required:** None (public endpoint)

### Request Body

```json
{
  "tenant": {
    "slug": "string (required, unique)",
    "name": "string (required)",
    "email": "string (optional)"
  },
  "user": {
    "email": "string (required)",
    "password": "string (required, min 8 chars)",
    "first_name": "string (optional)",
    "last_name": "string (optional)"
  }
}
```

### Request Parameters

#### tenant object

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `slug` | string | Yes | Unique store identifier (alphanumeric, hyphens only). Used in URLs: `https://slug.example.com` |
| `name` | string | Yes | Display name for the store (1-255 chars) |
| `email` | string | No | Store contact email. If not provided, uses user.email |

**Validation Rules:**
- `slug`: Must be unique, 3-50 chars, alphanumeric + hyphens
- `name`: Required, 1-255 chars
- `email`: Valid email format if provided

#### user object

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | string | Yes | Admin user email address |
| `password` | string | Yes | Minimum 8 characters (recommend 12+) |
| `first_name` | string | No | First name of admin user |
| `last_name` | string | No | Last name of admin user |

**Validation Rules:**
- `email`: Valid email format, not already registered on this tenant
- `password`: Minimum 8 characters, no complexity requirements (users choose what's secure for them)

### Response

#### Success (201 Created)

```json
{
  "success": true,
  "requestId": "register_1707357600000_abc123",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhY3Rvcl9pZCI6InVzZXJfMTIzIiwiYWN0b3JfdHlwZSI6InVzZXIiLCJhcHBfbWV0YWRhdGEiOnsiYXV0aF9pZCI6ImF1dGhfNDU2IiwidGVuYW50X2lkIjoidGVuYW50Xzc4OSIsInJvbGUiOiJhZG1pbiJ9fQ.signature",
  "tenant": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "slug": "my-store",
    "name": "My Store"
  },
  "user": {
    "id": "user_550e8400e29b",
    "email": "admin@mystore.com",
    "role": "admin"
  },
  "message": "Merchant registration successful. Welcome to the platform!"
}
```

#### Error Responses

### 400 Bad Request

Missing or invalid required fields.

```json
{
  "error": "invalid_request",
  "message": "Tenant slug and name are required"
}
```

### 409 Conflict

Duplicate slug or email.

```json
{
  "error": "duplicate_slug",
  "message": "This store identifier is already taken. Please choose a different one."
}
```

OR

```json
{
  "error": "duplicate_email",
  "message": "Email already registered. Please use a different email."
}
```

### 500 Internal Server Error

Server-side error during registration.

```json
{
  "error": "registration_failed",
  "message": "Merchant registration failed. Please try again.",
  "requestId": "register_1707357600000_abc123"
}
```

---

## Customer Registration

### Endpoint

```
POST /store/auth/register
```

### Description

Creates a new customer account within an existing merchant store.

### Authentication

**Required:** No JWT needed, but requires tenant context via header

### Required Headers

```
x-tenant-id: <UUID>
```

OR (alternate) use subdomain-based tenant routing:
```
Host: my-store.example.com
```

### Request Body

```json
{
  "email": "string (required)",
  "password": "string (required, min 8 chars)",
  "first_name": "string (optional)",
  "last_name": "string (optional)"
}
```

### Request Parameters

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `email` | string | Yes | Customer email address |
| `password` | string | Yes | Minimum 8 characters |
| `first_name` | string | No | Customer first name |
| `last_name` | string | No | Customer last name |

**Validation Rules:**
- `email`: Valid email format, not already registered on this store
- `password`: Minimum 8 characters

### Response

#### Success (201 Created)

```json
{
  "success": true,
  "requestId": "register_1707357600000_def456",
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhY3Rvcl9pZCI6ImN1c3RvbWVyXzEyMyIsImFjdG9yX3R5cGUiOiJjdXN0b21lciIsImFwcF9tZXRhZGF0YSI6eyJ0ZW5hbnRfaWQiOiJ0ZW5hbnRfNzg5Iiwicm9sZSI6ImN1c3RvbWVyIn19.signature",
  "customer": {
    "id": "customer_550e8400e29b",
    "email": "customer@example.com"
  },
  "message": "Welcome! Your account has been created successfully."
}
```

#### Error Responses

### 400 Bad Request

Missing required fields or validation failure.

```json
{
  "error": "invalid_request",
  "message": "Email and password are required"
}
```

OR (invalid email)

```json
{
  "error": "invalid_email",
  "message": "Please provide a valid email address"
}
```

OR (weak password)

```json
{
  "error": "weak_password",
  "message": "Password must be at least 8 characters long"
}
```

### 403 Forbidden

Missing or invalid tenant context.

```json
{
  "error": "missing_tenant_context",
  "message": "Tenant context required. Please provide x-tenant-id header or use subdomain-based access."
}
```

### 409 Conflict

Email already registered on this store.

```json
{
  "error": "duplicate_email",
  "message": "Email already registered on this store. Please login or use a different email."
}
```

### 500 Internal Server Error

Server-side error during registration.

```json
{
  "error": "registration_failed",
  "message": "Registration failed. Please try again.",
  "requestId": "register_1707357600000_def456"
}
```

---

## Error Codes

Complete list of error codes returned by authentication endpoints.

### Registration Errors

| Error Code | HTTP Status | Meaning | Resolution |
|-----------|-------------|---------|-----------|
| `invalid_request` | 400 | Missing required fields | Check request body includes all required fields |
| `invalid_email` | 400 | Email format is invalid | Provide valid email address (user@example.com) |
| `weak_password` | 400 | Password is too short | Use password with at least 8 characters |
| `duplicate_slug` | 409 | Store slug already exists | Choose different slug (must be unique) |
| `duplicate_email` | 409 | Email already registered on this store | Use different email or login |
| `tenant_not_found` | 404 | Tenant ID doesn't exist | Verify tenant context is correct |
| `missing_tenant_context` | 403 | No tenant context in request | Include x-tenant-id header |
| `registration_failed` | 500 | Server error during registration | Contact support with requestId |

---

## HTTP Status Codes

| Status | Meaning | When |
|--------|---------|------|
| `201 Created` | Registration successful | User account created successfully |
| `400 Bad Request` | Invalid input | Missing fields, invalid formats |
| `403 Forbidden` | Access denied | Missing tenant context, permission denied |
| `404 Not Found` | Resource not found | Referenced tenant doesn't exist |
| `409 Conflict` | Duplicate resource | Email/slug already exists |
| `500 Internal Server Error` | Server error | Database error, unexpected exception |

---

## Examples

### Example 1: Merchant Registration

```bash
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {
      "slug": "coffee-shop",
      "name": "Best Coffee Shop",
      "email": "hello@bestcoffeeshop.com"
    },
    "user": {
      "email": "owner@bestcoffeeshop.com",
      "password": "SuperSecurePassword123!",
      "first_name": "John",
      "last_name": "Barista"
    }
  }'
```

**Response (201):**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "tenant": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "slug": "coffee-shop",
    "name": "Best Coffee Shop"
  },
  "user": {
    "id": "user_123",
    "email": "owner@bestcoffeeshop.com",
    "role": "admin"
  }
}
```

### Example 2: Customer Registration

```bash
TENANT_ID="550e8400-e29b-41d4-a716-446655440000"

curl -X POST http://localhost:7001/store/auth/register \
  -H "Content-Type: application/json" \
  -H "x-tenant-id: $TENANT_ID" \
  -d '{
    "email": "customer@example.com",
    "password": "MySecurePassword123!",
    "first_name": "Jane",
    "last_name": "Customer"
  }'
```

**Response (201):**
```json
{
  "success": true,
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "customer": {
    "id": "customer_456",
    "email": "customer@example.com"
  }
}
```

### Example 3: Same Email on Different Stores

```bash
# Register on Store A
STORE_A=$(curl -s -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "store-a", "name": "Store A"},
    "user": {"email": "john@example.com", "password": "Password123!"}
  }')

STORE_A_ID=$(echo $STORE_A | jq -r '.tenant.id')
TOKEN_A=$(echo $STORE_A | jq -r '.token')

# Register SAME EMAIL on Store B
STORE_B=$(curl -s -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "store-b", "name": "Store B"},
    "user": {"email": "john@example.com", "password": "Password123!"}
  }')

STORE_B_ID=$(echo $STORE_B | jq -r '.tenant.id')
TOKEN_B=$(echo $STORE_B | jq -r '.token')

# Verify both registrations succeeded
echo "Store A ID: $STORE_A_ID"
echo "Store B ID: $STORE_B_ID"
# Output: Different UUIDs, same email successfully registered on both stores
```

### Example 4: Error - Duplicate Slug

```bash
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "existing-store", "name": "New Store"},
    "user": {"email": "admin@example.com", "password": "Password123!"}
  }'

# Response (409 Conflict):
# {
#   "error": "duplicate_slug",
#   "message": "This store identifier is already taken. Please choose a different one."
# }
```

### Example 5: Error - Missing Tenant Context

```bash
curl -X POST http://localhost:7001/store/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "customer@example.com",
    "password": "Password123!"
  }'

# Response (403 Forbidden):
# {
#   "error": "missing_tenant_context",
#   "message": "Tenant context required. Please provide x-tenant-id header or use subdomain-based access."
# }
```

---

## JWT Token Format

Returned tokens have this structure:

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJhY3Rvcl9pZCI6InVzZXJfMTIzIiwia...}.signature
```

Decoded payload:

```json
{
  "actor_id": "user_123",
  "actor_type": "user",
  "auth_identity_id": "auth_456",
  "app_metadata": {
    "user_id": "user_123",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "role": "admin"
  },
  "iat": 1707357600,
  "exp": 1707444000
}
```

### Using JWT Tokens

Include in subsequent requests:

```bash
curl -X GET http://localhost:7001/store/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
```

---

## Rate Limiting

Currently no rate limiting on registration endpoints. Future versions may implement:
- Per-IP rate limiting
- Per-email rate limiting
- Verification requirements (email confirmation)

---

## Pagination

Endpoints are single-resource operations (POST) and don't support pagination.

---

## Versioning

API version: 1.0.0
No versioning prefix in URLs (v1, v2, etc.)

Future breaking changes will use new major version with migration guide.

---

## Security Notes

1. **All passwords are hashed** using scrypt-kdf before storage
2. **JWT tokens expire** after 24 hours (configurable)
3. **Tokens are tenant-scoped** - can't be used across stores
4. **HTTPS only** - HTTP requests not encrypted (use HTTPS in production)
5. **No password reset** yet - contact admin for account recovery

---

## Support

For API issues:
1. Check request/response examples above
2. Verify tenant context is included
3. Check error codes section for interpretation
4. Use `requestId` from error response when contacting support
