-- ============================================
-- Phase 1: Create Webhook Delivery Tracking
-- ============================================
-- Tracks webhook deliveries to prevent replay attacks
-- and enables duplicate detection

-- Create webhook_deliveries table
CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  provider VARCHAR(50) NOT NULL,
  webhook_id VARCHAR(255),
  transaction_id VARCHAR(255) NOT NULL,
  payload_hash VARCHAR(64) NOT NULL,
  status VARCHAR(50) NOT NULL CHECK (status IN ('received', 'processed', 'failed')),
  received_at TIMESTAMP NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMP,
  error_message TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Add unique constraint on webhook_id (prevents duplicate processing)
ALTER TABLE webhook_deliveries
  ADD CONSTRAINT webhook_deliveries_webhook_id_unique UNIQUE (webhook_id);

-- Create indexes for performance
CREATE INDEX idx_webhook_deliveries_tenant_id ON webhook_deliveries(tenant_id);
CREATE INDEX idx_webhook_deliveries_webhook_id ON webhook_deliveries(webhook_id);
CREATE INDEX idx_webhook_deliveries_transaction_id ON webhook_deliveries(transaction_id);
CREATE INDEX idx_webhook_deliveries_received_at ON webhook_deliveries(received_at DESC);
CREATE INDEX idx_webhook_deliveries_payload_hash ON webhook_deliveries(payload_hash);
CREATE INDEX idx_webhook_deliveries_status ON webhook_deliveries(status);
CREATE INDEX idx_webhook_deliveries_tenant_transaction ON webhook_deliveries(tenant_id, transaction_id);

-- Create trigger function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_webhook_deliveries_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to webhook_deliveries table
CREATE TRIGGER trg_webhook_deliveries_updated_at BEFORE UPDATE ON webhook_deliveries
  FOR EACH ROW EXECUTE FUNCTION update_webhook_deliveries_updated_at();

-- Enable RLS on webhook_deliveries
ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;

-- Create policy for SELECT operations
CREATE POLICY webhook_deliveries_select ON webhook_deliveries
  FOR SELECT
  USING (tenant_id = current_app_tenant());
COMMENT ON POLICY webhook_deliveries_select ON webhook_deliveries IS
  'Allow tenants to view only their own webhook deliveries';

-- Create policy for INSERT operations
CREATE POLICY webhook_deliveries_insert ON webhook_deliveries
  FOR INSERT
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY webhook_deliveries_insert ON webhook_deliveries IS
  'Allow tenants to insert only their own webhook deliveries';

-- Create policy for UPDATE operations
CREATE POLICY webhook_deliveries_update ON webhook_deliveries
  FOR UPDATE
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY webhook_deliveries_update ON webhook_deliveries IS
  'Allow tenants to update only their own webhook deliveries';

-- Create policy for DELETE operations (admin only - future)
CREATE POLICY webhook_deliveries_delete ON webhook_deliveries
  FOR DELETE
  USING (false);  -- Prevent deletion by default
COMMENT ON POLICY webhook_deliveries_delete ON webhook_deliveries IS
  'Webhooks are immutable (audit trail)';

-- Create cleanup function to remove old deliveries (> 90 days)
CREATE OR REPLACE FUNCTION cleanup_old_webhook_deliveries()
RETURNS void AS $$
BEGIN
  DELETE FROM webhook_deliveries
  WHERE created_at < NOW() - INTERVAL '90 days';
END;
$$ LANGUAGE plpgsql;
