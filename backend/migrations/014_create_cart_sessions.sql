-- Migration 014: Create cart session table with RLS policies
-- Purpose: Store cart sessions for Redis cache persistence
-- Date: 2026-02-08

-- Create cart_session table
CREATE TABLE IF NOT EXISTS cart_session (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  session_id VARCHAR(255) NOT NULL,
  cart_data JSONB NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT unique_cart_session UNIQUE(tenant_id, session_id)
);

-- Add RLS policy
ALTER TABLE cart_session ENABLE ROW LEVEL SECURITY;

CREATE POLICY cart_session_tenant_isolation ON cart_session
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create indexes for performance
-- Index for tenant lookups
CREATE INDEX IF NOT EXISTS idx_cart_session_tenant
  ON cart_session(tenant_id);

-- Index for session expiration cleanup
CREATE INDEX IF NOT EXISTS idx_cart_session_expires
  ON cart_session(expires_at);

-- Index for tenant + session lookups (primary query)
CREATE INDEX IF NOT EXISTS idx_cart_session_tenant_session
  ON cart_session(tenant_id, session_id);

-- Add comment for documentation
COMMENT ON TABLE cart_session IS 'Stores cart session data persisted from Redis for recovery on restart. TTL: 7 days (604800s)';
COMMENT ON COLUMN cart_session.session_id IS 'Session identifier from cookie or request header';
COMMENT ON COLUMN cart_session.cart_data IS 'Full cart state as JSON: {items: [], totals: {}, metadata: {}}';
COMMENT ON COLUMN cart_session.expires_at IS 'Session expiration time for cleanup jobs';
