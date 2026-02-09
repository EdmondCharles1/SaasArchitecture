-- ============================================
-- Phase 1: RLS Policies for Payment Transactions
-- ============================================

-- Enable RLS on payment_transactions table
ALTER TABLE payment_transactions ENABLE ROW LEVEL SECURITY;

-- Create policy for SELECT operations
CREATE POLICY payment_transactions_select ON payment_transactions
  FOR SELECT
  USING (tenant_id = current_app_tenant());
COMMENT ON POLICY payment_transactions_select ON payment_transactions IS
  'Allow tenants to view only their own payment transactions';

-- Create policy for INSERT operations
CREATE POLICY payment_transactions_insert ON payment_transactions
  FOR INSERT
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY payment_transactions_insert ON payment_transactions IS
  'Allow tenants to insert only their own payment transactions';

-- Create policy for UPDATE operations
CREATE POLICY payment_transactions_update ON payment_transactions
  FOR UPDATE
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY payment_transactions_update ON payment_transactions IS
  'Allow tenants to update only their own payment transactions';

-- Create policy for DELETE operations
CREATE POLICY payment_transactions_delete ON payment_transactions
  FOR DELETE
  USING (tenant_id = current_app_tenant());
COMMENT ON POLICY payment_transactions_delete ON payment_transactions IS
  'Allow tenants to delete only their own payment transactions';
