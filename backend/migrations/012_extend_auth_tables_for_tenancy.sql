-- ============================================
-- Migration 012: Extend Auth Tables for Multi-Tenancy
-- ============================================
-- Purpose: Add tenant_id to MedusaJS auth tables and implement role-based access
--
-- This migration extends the auth_identity and provider_identity tables created by
-- MedusaJS with tenant_id support, enabling multi-tenant authentication where the
-- same email can exist on different tenants.
--
-- Key changes:
-- 1. Add tenant_id to auth_identity and provider_identity
-- 2. Update unique constraint: (entity_id, provider) → (tenant_id, entity_id, provider)
-- 3. Add role field to user table
-- 4. Enable RLS policies on auth tables
-- 5. Apply tenant lock triggers

-- ============================================
-- Phase 1: Add tenant_id to auth_identity
-- ============================================

ALTER TABLE auth_identity
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id);

CREATE INDEX IF NOT EXISTS idx_auth_identity_tenant_id
  ON auth_identity(tenant_id)
  WHERE tenant_id IS NOT NULL;

COMMENT ON COLUMN auth_identity.tenant_id IS
  'Tenant that owns this auth identity. Enables multi-tenant authentication.';

-- ============================================
-- Phase 2: Add tenant_id to provider_identity
-- ============================================

ALTER TABLE provider_identity
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id);

CREATE INDEX IF NOT EXISTS idx_provider_identity_tenant_id
  ON provider_identity(tenant_id)
  WHERE tenant_id IS NOT NULL;

COMMENT ON COLUMN provider_identity.tenant_id IS
  'Tenant that owns this provider identity. Part of composite unique key.';

-- ============================================
-- Phase 3: Update Unique Constraint on provider_identity
-- ============================================
-- Old constraint allowed: (email, provider) to be unique globally
-- New constraint ensures: (tenant_id, email, provider) is unique per tenant
-- This allows the same email on different tenants

-- Drop old constraint if it exists
ALTER TABLE provider_identity
  DROP CONSTRAINT IF EXISTS "IDX_provider_identity_provider_entity_id" CASCADE;

-- Remove old unique index if it exists (in case it was created differently)
DROP INDEX IF EXISTS "IDX_provider_identity_provider_entity_id";

-- Create new composite unique index: (tenant_id, entity_id, provider)
CREATE UNIQUE INDEX IF NOT EXISTS "IDX_provider_identity_tenant_provider_entity"
  ON provider_identity(tenant_id, entity_id, provider)
  WHERE deleted_at IS NULL;

COMMENT ON INDEX "IDX_provider_identity_tenant_provider_entity" IS
  'Unique constraint per tenant: same email allowed on different tenants,
   but not within same tenant for same provider.';

-- ============================================
-- Phase 4: Add role field to user table
-- ============================================

ALTER TABLE "user"
  ADD COLUMN IF NOT EXISTS role VARCHAR(50)
  DEFAULT 'customer'
  CHECK (role IN ('customer', 'merchant', 'admin'));

CREATE INDEX IF NOT EXISTS idx_user_tenant_role
  ON "user"(tenant_id, role)
  WHERE deleted_at IS NULL;

COMMENT ON COLUMN "user".role IS
  'User role: customer (default), merchant (store owner), or admin (platform admin).';

-- ============================================
-- Phase 5: Enable RLS on auth_identity
-- ============================================

ALTER TABLE auth_identity ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS auth_identity_tenant_isolation ON auth_identity;

-- Create new RLS policy for auth_identity
CREATE POLICY auth_identity_tenant_isolation ON auth_identity
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());

COMMENT ON POLICY auth_identity_tenant_isolation ON auth_identity IS
  'Restrict access to auth identities owned by current tenant.';

-- ============================================
-- Phase 6: Enable RLS on provider_identity
-- ============================================

ALTER TABLE provider_identity ENABLE ROW LEVEL SECURITY;

-- Drop old policies if they exist
DROP POLICY IF EXISTS provider_identity_tenant_isolation ON provider_identity;

-- Create new RLS policy for provider_identity
CREATE POLICY provider_identity_tenant_isolation ON provider_identity
  FOR ALL
  USING (
    tenant_id = current_app_tenant()
    AND auth_identity_id IN (
      SELECT id FROM auth_identity
      WHERE tenant_id = current_app_tenant()
    )
  )
  WITH CHECK (
    tenant_id = current_app_tenant()
    AND auth_identity_id IN (
      SELECT id FROM auth_identity
      WHERE tenant_id = current_app_tenant()
    )
  );

COMMENT ON POLICY provider_identity_tenant_isolation ON provider_identity IS
  'Restrict access to provider identities for current tenant.';

-- ============================================
-- Phase 7: Apply Tenant Lock Triggers
-- ============================================
-- Prevent tenant_id modification on existing records (immutable)

DROP TRIGGER IF EXISTS trg_lock_auth_identity_tenant ON auth_identity;
CREATE TRIGGER trg_lock_auth_identity_tenant
  BEFORE UPDATE ON auth_identity
  FOR EACH ROW
  EXECUTE FUNCTION lock_tenant_id_update();

COMMENT ON TRIGGER trg_lock_auth_identity_tenant ON auth_identity IS
  'Prevent tenant_id modification for existing auth identity records.';

DROP TRIGGER IF EXISTS trg_lock_provider_identity_tenant ON provider_identity;
CREATE TRIGGER trg_lock_provider_identity_tenant
  BEFORE UPDATE ON provider_identity
  FOR EACH ROW
  EXECUTE FUNCTION lock_tenant_id_update();

COMMENT ON TRIGGER trg_lock_provider_identity_tenant ON provider_identity IS
  'Prevent tenant_id modification for existing provider identity records.';

-- ============================================
-- Verification Queries (for manual testing)
-- ============================================
-- Run these after migration to verify schema:
--
-- SELECT column_name, data_type, is_nullable
-- FROM information_schema.columns
-- WHERE table_name IN ('auth_identity', 'provider_identity', 'user')
-- AND column_name = 'tenant_id';
--
-- SELECT * FROM pg_indexes
-- WHERE tablename IN ('auth_identity', 'provider_identity', 'user')
-- AND indexname LIKE '%tenant%';
--
-- SELECT tablename, policyname
-- FROM pg_policies
-- WHERE tablename IN ('auth_identity', 'provider_identity');
--
-- SELECT trigger_name, event_object_table
-- FROM information_schema.triggers
-- WHERE event_object_table IN ('auth_identity', 'provider_identity');
