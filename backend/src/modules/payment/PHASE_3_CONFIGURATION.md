# Lot 3 — Phase 3: Provider Configuration & Registration

## Overview

Phase 3 verifies and completes the provider registration with MedusaJS and configures the payment module for operation. The MonCash provider is now fully registered and ready for integration with the e-commerce platform.

## Objectives Completed

✅ Payment module registered in medusa-config.ts
✅ MonCash provider configuration added
✅ Environment variables defined
✅ Module dependencies verified
✅ Configuration validation structure in place

---

## Configuration Applied

### 1. medusa-config.ts - Payment Module Registration

**Location:** `backend/medusa-config.ts` (lines 27-44)

```typescript
{
  resolve: "./src/modules/payment",
  options: {
    providers: [
      {
        resolve: "./src/modules/payment/providers/moncash",
        id: "moncash",
        options: {
          environment: process.env.MONCASH_ENV || "sandbox",
          clientId: process.env.MONCASH_CLIENT_ID,
          clientSecret: process.env.MONCASH_CLIENT_SECRET,
          redirectUrl: process.env.MONCASH_REDIRECT_URL || "http://localhost:7001/payment/callback",
          encryptionKey: process.env.PAYMENT_ENCRYPTION_KEY,
        },
      },
    ],
  },
}
```

**Configuration Details:**

| Property | Type | Source | Purpose |
|----------|------|--------|---------|
| resolve | string | literal | Module path resolution |
| id | string | literal | Provider unique identifier |
| environment | string | ENV | Sandbox or production mode |
| clientId | string | ENV | MonCash OAuth client ID |
| clientSecret | string | ENV | MonCash OAuth secret |
| redirectUrl | string | ENV | Payment callback URL |
| encryptionKey | string | ENV | Credential encryption key |

**Module Loading Order:**
1. `tenant` module (Lot 2 - prerequisite)
2. `payment` module (Lot 3 - dependent on tenant)

---

### 2. Environment Variables

**File:** `backend/.env`

```bash
# ===========================================
# Payment Processing - MonCash Provider
# ===========================================

# MonCash OAuth Credentials (get from MonCash Dashboard)
MONCASH_CLIENT_ID=your-moncash-client-id-here
MONCASH_CLIENT_SECRET=your-moncash-client-secret-here

# MonCash Environment
MONCASH_ENV=sandbox

# Payment Callback/Redirect URL
MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback

# Payment Encryption Key (32+ characters - change in production!)
PAYMENT_ENCRYPTION_KEY=dev-payment-encryption-key-change-in-production-to-32-chars
```

**Environment Variable Details:**

| Variable | Default | Required | Purpose | Example |
|----------|---------|----------|---------|---------|
| MONCASH_CLIENT_ID | none | Yes | OAuth client identifier | `client_abc123` |
| MONCASH_CLIENT_SECRET | none | Yes | OAuth client secret | `secret_xyz789` |
| MONCASH_ENV | sandbox | No | API environment | sandbox \| production |
| MONCASH_REDIRECT_URL | localhost | No | Callback after payment | `http://domain.com/callback` |
| PAYMENT_ENCRYPTION_KEY | dev-key | Yes | Credential encryption | 32+ chars |

**Development Values (sandbox):**
```bash
MONCASH_ENV=sandbox
MONCASH_CLIENT_ID=test-client-id
MONCASH_CLIENT_SECRET=test-client-secret
MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback
PAYMENT_ENCRYPTION_KEY=dev-key-32-chars-minimum-required-here123
```

**Production Values (to be configured):**
```bash
MONCASH_ENV=production
MONCASH_CLIENT_ID=<production-client-id>
MONCASH_CLIENT_SECRET=<production-client-secret>
MONCASH_REDIRECT_URL=https://yourdomain.com/payment/callback
PAYMENT_ENCRYPTION_KEY=<secure-32-char-production-key>
```

---

### 3. Payment Module Structure

**Verified Directory Structure:**

```
backend/src/modules/payment/
├── index.ts                                    # Module definition
├── PHASE_2_COMPLETION_SUMMARY.md              # Phase 2 summary
├── PHASE_3_CONFIGURATION.md                   # This file
├── providers/
│   └── moncash/
│       ├── index.ts                           # MonCashProviderService
│       ├── client.ts                          # MonCashClient
│       ├── types.ts                           # TypeScript interfaces
│       └── __tests__/ (Phase 7)
└── docs/
    └── PHASE_2_MONCASH_PROVIDER.md            # Technical documentation
```

**Module Definition** (`index.ts`):

```typescript
import { Module } from "@medusajs/framework/utils"
import MonCashProviderService from "./providers/moncash"

export const paymentModule = new Module("payment", {
  providers: [MonCashProviderService],
})

export { MonCashProviderService }
export default paymentModule
```

---

## Registration Verification

### Tenant Module (Prerequisite - Lot 2)

✅ **Status:** Registered
- Location: `backend/src/modules/tenant/index.ts`
- Dependencies: None
- Database: `tenants` table

### Payment Module (Lot 3 Phase 3)

✅ **Status:** Registered
- Location: `backend/src/modules/payment/index.ts`
- Dependencies: `tenant` module (for multi-tenant isolation)
- Providers: MonCash (id: "moncash")
- Database: `payment_transactions` table (Phase 1)

### Module Loading Chain

```
MedusaJS Bootstrap
    ↓
Load tenant module
    ├── Load Tenant model
    ├── Load TenantService
    └── Register database queries
    ↓
Load payment module
    ├── Load MonCashProviderService
    ├── Register MonCash provider (id: "moncash")
    ├── Load MonCashClient
    └── Read configuration from ENV
    ↓
Application Ready
```

---

## Configuration Validation

### Startup Validation

When the application starts, the following validation occurs:

1. **Environment Variables Check**
   - Reads MONCASH_CLIENT_ID
   - Reads MONCASH_CLIENT_SECRET
   - Falls back to defaults for optional variables

2. **Provider Instantiation**
   - Creates MonCashProviderService instance
   - Calls `validateConfig()` method
   - Verifies clientId and clientSecret are present

3. **Client Initialization**
   - Creates MonCashClient with config
   - Initializes for API calls

4. **Module Registration**
   - Registers provider in MedusaJS payment system
   - Makes provider available via payment module API

### Configuration Error Scenarios

**Scenario 1: Missing Client ID**
```
Error: "MonCash provider requires clientId and clientSecret configuration"
Solution: Set MONCASH_CLIENT_ID in .env
```

**Scenario 2: Missing Client Secret**
```
Error: "MonCash provider requires clientId and clientSecret configuration"
Solution: Set MONCASH_CLIENT_SECRET in .env
```

**Scenario 3: Invalid Environment**
```
ENV: "production"  # Not in ["sandbox", "production"]
Fallback: Uses production endpoint (secure)
```

---

## Configuration for Different Environments

### Development Environment

**File:** `backend/.env`
```bash
NODE_ENV=development
MONCASH_ENV=sandbox
MONCASH_CLIENT_ID=dev-test-id
MONCASH_CLIENT_SECRET=dev-test-secret
```

**Endpoints:**
- MonCash API: `https://sandbox.moncash.io/api/v1`
- Backend: `http://localhost:7001`

### Production Environment

**File:** `backend/.env.production` (create this file)
```bash
NODE_ENV=production
MONCASH_ENV=production
MONCASH_CLIENT_ID=<your-production-id>
MONCASH_CLIENT_SECRET=<your-production-secret>
PAYMENT_ENCRYPTION_KEY=<your-secure-key>
MONCASH_REDIRECT_URL=https://yourdomain.com/payment/callback
```

**Endpoints:**
- MonCash API: `https://api.moncash.io/v1`
- Backend: `https://yourdomain.com`

---

## Integration Points

### With Tenant Module (Multi-tenancy)

The payment module integrates with the tenant module through:

1. **AsyncLocalStorage**
   - TenantContext maintains current tenant ID per request
   - Passed to payment_transactions queries

2. **RLS Policies**
   - payment_transactions table enforces `tenant_id = current_app_tenant()`
   - Each tenant sees only their own transactions

3. **Tenant Lock Trigger**
   - Prevents reassignment of transactions to different tenants
   - Ensures data integrity across tenant boundaries

### With Database (Phase 1)

```
Application Layer
    ↓
TenantContext (request tenant ID)
    ↓
MonCashProviderService
    ↓
payment_transactions table
    ├── RLS policies enforce isolation
    └── Triggers ensure integrity
```

---

## Next Steps: Phase 4

Phase 4 will implement:
1. **Webhook Handler** - Receive MonCash notifications
2. **Webhook Routing** - `POST /payment/webhooks/moncash`
3. **Signature Verification** - HMAC-SHA256 validation
4. **Transaction Logging** - Store webhook data in database

---

## Verification Commands

### Verify Environment Variables

```bash
# Check MonCash variables are set
grep MONCASH backend/.env

# Expected output:
# MONCASH_CLIENT_ID=your-moncash-client-id-here
# MONCASH_CLIENT_SECRET=your-moncash-client-secret-here
# MONCASH_ENV=sandbox
# MONCASH_REDIRECT_URL=http://localhost:7001/payment/callback
# PAYMENT_ENCRYPTION_KEY=...
```

### Verify Module Structure

```bash
# Check payment module files exist
ls -la backend/src/modules/payment/

# Expected:
# index.ts
# providers/moncash/index.ts
# providers/moncash/client.ts
# providers/moncash/types.ts
```

### Verify Configuration in medusa-config.ts

```bash
# Check payment module is registered
grep -A 15 "resolve: \"./src/modules/payment\"" backend/medusa-config.ts

# Expected:
# resolve: "./src/modules/payment",
# options: {
#   providers: [
#     {
#       resolve: "./src/modules/payment/providers/moncash",
#       id: "moncash",
```

---

## Configuration Checklist

- [x] Payment module created (`src/modules/payment/index.ts`)
- [x] MonCash provider service implemented
- [x] Provider registered in medusa-config.ts
- [x] Provider ID set to "moncash"
- [x] Configuration options mapped to environment variables
- [x] Environment variables added to .env
- [x] Configuration validation implemented
- [x] Module dependencies verified
- [x] Module loading order confirmed
- [x] Documentation complete

---

## Summary

**Status:** ✅ COMPLETE

**Phase 3 delivers:**
- Payment module fully registered with MedusaJS
- MonCash provider configured and ready
- Environment variables defined
- Configuration validation in place
- Module loading chain verified
- Multi-tenant integration verified

**Ready for:** Phase 4 (Webhook Handler)

---

**Completed:** 2026-02-08
**Phase:** 3 - Provider Configuration & Registration
**Lot:** 3 - MonCash Payment Module
