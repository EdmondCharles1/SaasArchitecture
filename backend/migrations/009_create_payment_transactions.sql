-- ============================================
-- Phase 1: Create Payment Transactions Table
-- ============================================

-- Create payment_transactions table for logging MonCash and other payment provider transactions
CREATE TABLE IF NOT EXISTS payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  payment_id VARCHAR(255),
  transaction_id VARCHAR(255),
  provider VARCHAR(50) NOT NULL,
  amount NUMERIC(12, 2) NOT NULL,
  currency_code VARCHAR(3) NOT NULL,
  status VARCHAR(50) NOT NULL,
  CONSTRAINT payment_status_check CHECK (status IN ('pending', 'completed', 'failed', 'refunded', 'cancelled')),
  data JSONB DEFAULT '{}',
  error_message TEXT,
  created_at TIMESTAMP DEFAULT NOW(),
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Add NOT NULL constraint for tenant_id
ALTER TABLE payment_transactions ADD CONSTRAINT payment_transactions_tenant_not_null CHECK (tenant_id IS NOT NULL);

-- Create indexes for performance
CREATE INDEX idx_payment_transactions_tenant_id ON payment_transactions(tenant_id);
CREATE INDEX idx_payment_transactions_payment_id ON payment_transactions(payment_id);
CREATE INDEX idx_payment_transactions_status ON payment_transactions(status);
CREATE INDEX idx_payment_transactions_created ON payment_transactions(created_at DESC);
CREATE INDEX idx_payment_transactions_tenant_provider ON payment_transactions(tenant_id, provider);
CREATE INDEX idx_payment_transactions_tenant_status ON payment_transactions(tenant_id, status);

-- Create trigger function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_payment_transactions_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to payment_transactions table
CREATE TRIGGER trg_payment_transactions_updated_at BEFORE UPDATE ON payment_transactions
  FOR EACH ROW EXECUTE FUNCTION update_payment_transactions_updated_at();

-- Create trigger function that prevents tenant_id modifications
CREATE OR REPLACE FUNCTION lock_payment_transactions_tenant_id()
RETURNS TRIGGER AS $$
BEGIN
  IF (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id) THEN
    RAISE EXCEPTION 'Cannot modify tenant_id for an existing payment transaction';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to prevent tenant_id modification
CREATE TRIGGER trg_lock_payment_transactions_tenant BEFORE UPDATE ON payment_transactions
  FOR EACH ROW EXECUTE FUNCTION lock_payment_transactions_tenant_id();
