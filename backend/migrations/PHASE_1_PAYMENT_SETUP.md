# Lot 3 — Phase 1: Database Setup (pgcrypto + Payment Tables)

## Overview

Phase 1 of the MonCash Payment Module implementation establishes the foundational database infrastructure for payment transaction processing with built-in encryption and multi-tenant isolation.

## Objectives Completed

✅ Enable PostgreSQL pgcrypto extension for encryption/decryption
✅ Create payment_transactions table with tenant isolation
✅ Implement Row-Level Security (RLS) policies for payment data
✅ Create triggers for data integrity (tenant_id lock, updated_at auto-update)
✅ Add performance indexes for transaction lookups

---

## Migration Files Created

### 008_enable_pgcrypto.sql
**Purpose:** Enable encryption extension

**Commands:**
```sql
CREATE EXTENSION IF NOT EXISTS pgcrypto;
GRANT USAGE ON SCHEMA public TO medusa;
```

**Status:** ✅ Applied
**Verification:**
```sql
SELECT extname FROM pg_extension WHERE extname='pgcrypto';
-- Returns: pgcrypto
```

---

### 009_create_payment_transactions.sql
**Purpose:** Create payment transaction logging infrastructure

**Table Structure:**
```
Column                Type              Nullable   Constraints
id                   UUID              NOT NULL   PRIMARY KEY, Default: gen_random_uuid()
tenant_id            UUID              NOT NULL   REFERENCES tenants(id), Immutable
payment_id           VARCHAR(255)      NULL       External payment provider ID
transaction_id       VARCHAR(255)      NULL       MonCash transaction ID
provider             VARCHAR(50)       NOT NULL   Payment provider name (e.g., 'moncash')
amount               NUMERIC(12,2)     NOT NULL   Transaction amount
currency_code        VARCHAR(3)        NOT NULL   Currency (e.g., 'HTG', 'USD')
status               VARCHAR(50)       NOT NULL   CHECK: pending|completed|failed|refunded|cancelled
data                 JSONB             NULL       Provider-specific metadata (default: {})
error_message        TEXT              NULL       Error details if failed
created_at           TIMESTAMP         NOT NULL   Default: NOW()
updated_at           TIMESTAMP         NOT NULL   Default: NOW(), Auto-updated
```

**Status:** ✅ Applied

**Verification:**
```sql
\d payment_transactions
-- Shows all columns with types and constraints
```

---

### 010_create_payment_rls_policies.sql
**Purpose:** Implement Row-Level Security for multi-tenant isolation

**RLS Policies Applied:**

1. **payment_transactions_select** (FOR SELECT)
   ```sql
   USING (tenant_id = current_app_tenant())
   ```
   - Tenants see only their own transactions

2. **payment_transactions_insert** (FOR INSERT)
   ```sql
   WITH CHECK (tenant_id = current_app_tenant())
   ```
   - Tenants can only insert transactions for their own tenant_id

3. **payment_transactions_update** (FOR UPDATE)
   ```sql
   USING (tenant_id = current_app_tenant())
   WITH CHECK (tenant_id = current_app_tenant())
   ```
   - Tenants can only update their own transactions

4. **payment_transactions_delete** (FOR DELETE)
   ```sql
   USING (tenant_id = current_app_tenant())
   ```
   - Tenants can only delete their own transactions

**Status:** ✅ Applied

**Verification:**
```sql
SELECT policyname, cmd FROM pg_policies WHERE tablename='payment_transactions' ORDER BY policyname;
-- Returns 4 policies: delete, insert, select, update
```

---

## Indexes Created

| Index Name | Columns | Type | Purpose |
|---|---|---|---|
| `payment_transactions_pkey` | id | PRIMARY | Unique transaction identification |
| `idx_payment_transactions_tenant_id` | tenant_id | BTREE | Fast tenant filtering (core isolation) |
| `idx_payment_transactions_payment_id` | payment_id | BTREE | Lookup by external payment ID |
| `idx_payment_transactions_status` | status | BTREE | Filter transactions by status |
| `idx_payment_transactions_created` | created_at DESC | BTREE | Recent transactions first |
| `idx_payment_transactions_tenant_provider` | tenant_id, provider | COMPOSITE | Fast lookup of MonCash transactions per tenant |
| `idx_payment_transactions_tenant_status` | tenant_id, status | COMPOSITE | Query pending/completed transactions per tenant |

**Status:** ✅ All 7 indexes applied

**Verification:**
```sql
SELECT indexname FROM pg_indexes WHERE tablename='payment_transactions' ORDER BY indexname;
-- Returns 7 indexes
```

---

## Triggers Implemented

### 1. trg_payment_transactions_updated_at
**Function:** `update_payment_transactions_updated_at()`
**Event:** BEFORE UPDATE
**Action:** Automatically updates `updated_at` timestamp to NOW()

**Status:** ✅ Applied

**Purpose:** Ensures updated_at column always reflects last modification time

**Verification:**
```sql
SELECT tgname FROM pg_trigger WHERE tgrelid='payment_transactions'::regclass AND tgname LIKE '%updated%';
-- Returns: trg_payment_transactions_updated_at
```

### 2. trg_lock_payment_transactions_tenant
**Function:** `lock_payment_transactions_tenant_id()`
**Event:** BEFORE UPDATE
**Action:** Prevents modification of tenant_id after insert

**Status:** ✅ Applied

**Purpose:** Immutability enforcement - ensures transactions cannot be reassigned to different tenants

**Behavior:**
- If UPDATE attempts to change tenant_id, raises exception:
  ```
  Cannot modify tenant_id for an existing payment transaction
  ```

**Verification:**
```sql
SELECT tgname FROM pg_trigger WHERE tgrelid='payment_transactions'::regclass AND tgname LIKE '%lock%';
-- Returns: trg_lock_payment_transactions_tenant
```

---

## Data Integrity Constraints

### Check Constraints
```sql
CONSTRAINT payment_status_check CHECK (status IN ('pending', 'completed', 'failed', 'refunded', 'cancelled'))
CONSTRAINT payment_transactions_tenant_not_null CHECK (tenant_id IS NOT NULL)
```

### Foreign Key Constraints
```sql
FOREIGN KEY (tenant_id) REFERENCES tenants(id)
```
- Ensures all transactions reference valid tenants
- Automatic cleanup: If tenant deleted, CASCADE behavior depends on future configuration

---

## Security Architecture

### Triple-Layer Isolation (Lot 2 + Phase 1)

**Layer 1: Application Middleware**
- AsyncLocalStorage maintains request-level tenant context
- TenantContextHandler middleware validates tenant on every request

**Layer 2: PostgreSQL RLS Policies**
- Database enforces `tenant_id = current_app_tenant()` for all operations
- Even privileged users see only their tenant's data

**Layer 3: Trigger Immutability**
- Once created, payment transactions cannot be reassigned to different tenants
- Prevents accidental or malicious cross-tenant data movement

### Encryption Support

pgcrypto extension enables:
- Credential storage encryption: `pgp_sym_encrypt(credentials, encryption_key)`
- Credential retrieval decryption: `pgp_sym_decrypt(encrypted_data, encryption_key)`
- Used in Phase 5 for MonCash credential management

---

## Testing Checklist

- [x] pgcrypto extension created and functional
- [x] payment_transactions table created with correct structure
- [x] All 7 indexes created
- [x] RLS enabled on table
- [x] All 4 RLS policies created (SELECT, INSERT, UPDATE, DELETE)
- [x] updated_at trigger functioning
- [x] tenant_id lock trigger functioning
- [x] Foreign key constraint enforced

---

## Next Steps (Phase 2)

Phase 2 will implement the MonCashProviderService that:
- Uses payment_transactions table for logging
- Stores encrypted MonCash credentials
- Implements AbstractPaymentProvider interface
- Integrates with pgcrypto for credential encryption

---

## SQL Quick Reference

### Create sample transaction (as tenant)
```sql
INSERT INTO payment_transactions (tenant_id, provider, amount, currency_code, status)
VALUES (current_app_tenant(), 'moncash', 100.00, 'HTG', 'pending');
```

### Query tenant's pending transactions
```sql
SELECT id, payment_id, amount, created_at
FROM payment_transactions
WHERE status = 'pending'
ORDER BY created_at DESC;
```

### Verify RLS isolation (set tenant context first)
```sql
SET app.current_tenant = 'your-uuid-here';
SELECT COUNT(*) FROM payment_transactions;  -- Only shows current tenant's records
```

### Test encryption
```sql
SELECT pgp_sym_encrypt('MonCash_API_Key_12345', 'my_encryption_key')::TEXT;
```

---

## Phase 1 Completion Summary

| Component | Status | Details |
|-----------|--------|---------|
| pgcrypto Extension | ✅ | Enabled and tested |
| payment_transactions Table | ✅ | 12 columns, all constraints applied |
| Indexes | ✅ | 6 performance indexes created |
| RLS Policies | ✅ | 4 isolation policies (SELECT, INSERT, UPDATE, DELETE) |
| Triggers | ✅ | 2 triggers for integrity (updated_at, tenant_id lock) |
| Multi-tenant Isolation | ✅ | Database-enforced via RLS + triggers |
| Encryption Ready | ✅ | pgcrypto available for Phase 5 |

**All Phase 1 objectives completed successfully.**

---

## Environment Variables for Phase 2+

```bash
# Will be added in Phase 3 (.env)
MONCASH_ENV=sandbox
PAYMENT_ENCRYPTION_KEY=<32+ character key>
```

---

**Created:** 2026-02-08
**Lot:** 3 - MonCash Payment Module
**Phase:** 1 - Database Setup
**Status:** ✅ COMPLETE
