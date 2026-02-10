-- Migration 016: Create tax provider configuration
-- Purpose: Store per-tenant tax configuration for HaitiTaxProvider (TCA 10%)
-- Date: 2026-02-08

-- Create tax_config table
CREATE TABLE IF NOT EXISTS tax_config (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  provider VARCHAR(50) NOT NULL DEFAULT 'haiti-tca',
  config JSONB NOT NULL DEFAULT '{
    "default_rate": 0.10,
    "regional_rates": {
      "port-au-prince": 0.10,
      "cap-haitien": 0.10
    },
    "exempt_categories": []
  }'::jsonb,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW(),
  CONSTRAINT unique_tax_provider UNIQUE(tenant_id, provider)
);

-- Enable RLS
ALTER TABLE tax_config ENABLE ROW LEVEL SECURITY;

CREATE POLICY tax_config_tenant_isolation ON tax_config
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_tax_config_tenant
  ON tax_config(tenant_id);

CREATE INDEX IF NOT EXISTS idx_tax_config_provider
  ON tax_config(provider);

CREATE INDEX IF NOT EXISTS idx_tax_config_active
  ON tax_config(is_active);

-- Add comment
COMMENT ON TABLE tax_config IS 'Tax provider configuration per tenant. Default: Haiti TCA provider with 10% rate.';
COMMENT ON COLUMN tax_config.config IS 'Provider-specific configuration: {default_rate, regional_rates, exempt_categories}';
COMMENT ON COLUMN tax_config.provider IS 'Tax provider identifier: haiti-tca (currently only supported provider)';
