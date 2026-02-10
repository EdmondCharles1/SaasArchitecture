-- Migration 017: Create Password Reset Tokens Table
-- Purpose: Store temporary tokens for password reset flow
-- Features: Tenant isolation, expiration tracking, one-time use

-- Create password_reset_tokens table
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  user_id uuid NOT NULL,
  token varchar(255) NOT NULL UNIQUE,
  expires_at timestamp NOT NULL,
  used_at timestamp,
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now(),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES "user"(id) ON DELETE CASCADE
);

-- Create indexes for efficient lookups
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_tenant_token
  ON password_reset_tokens(tenant_id, token);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_tenant_user
  ON password_reset_tokens(tenant_id, user_id);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expires_at
  ON password_reset_tokens(expires_at);

-- Enable Row Level Security on password_reset_tokens
ALTER TABLE password_reset_tokens ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can only see tokens for their tenant
-- (In practice, we'll query this from backend with tenant_id validation)
CREATE POLICY IF NOT EXISTS password_reset_tokens_tenant_policy
  ON password_reset_tokens
  USING (tenant_id = current_setting('app.current_tenant')::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create function to clean up expired tokens (optional maintenance)
CREATE OR REPLACE FUNCTION cleanup_expired_password_reset_tokens()
RETURNS void AS $$
BEGIN
  DELETE FROM password_reset_tokens
  WHERE expires_at < now()
  AND used_at IS NULL;
END;
$$ LANGUAGE plpgsql;

-- Comment for documentation
COMMENT ON TABLE password_reset_tokens IS 'Temporary tokens for password reset flow. Tokens expire after 1 hour. One-time use enforced by checking used_at timestamp.';
COMMENT ON COLUMN password_reset_tokens.token IS '6-character alphanumeric token sent to user email';
COMMENT ON COLUMN password_reset_tokens.expires_at IS 'Token expiration timestamp (typically 1 hour from creation)';
COMMENT ON COLUMN password_reset_tokens.used_at IS 'Timestamp when token was used to reset password (NULL if unused)';
