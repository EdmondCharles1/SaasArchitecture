-- Migration 015: Create order state machine and audit trail
-- Purpose: Implement order FSM with state history audit trail
-- Date: 2026-02-08

-- Add state column to order table (if not exists)
ALTER TABLE "order" ADD COLUMN IF NOT EXISTS state VARCHAR(50) DEFAULT 'draft';
ALTER TABLE "order" ADD COLUMN IF NOT EXISTS reference_id VARCHAR(255);

-- Create order_state_history table for FSM audit trail
CREATE TABLE IF NOT EXISTS order_state_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenant(id) ON DELETE CASCADE,
  order_id UUID NOT NULL REFERENCES "order"(id) ON DELETE CASCADE,
  from_state VARCHAR(50),
  to_state VARCHAR(50) NOT NULL,
  transition_data JSONB,
  actor_id UUID,
  actor_type VARCHAR(50),
  transition_reason VARCHAR(255),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE order_state_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY order_state_history_tenant_isolation ON order_state_history
  USING (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_order_state_history_order
  ON order_state_history(order_id);

CREATE INDEX IF NOT EXISTS idx_order_state_history_tenant
  ON order_state_history(tenant_id);

CREATE INDEX IF NOT EXISTS idx_order_state_history_state
  ON order_state_history(to_state);

CREATE INDEX IF NOT EXISTS idx_order_state_history_created
  ON order_state_history(created_at DESC);

-- Index on order table for state lookups
CREATE INDEX IF NOT EXISTS idx_order_state
  ON "order"(state);

CREATE INDEX IF NOT EXISTS idx_order_reference
  ON "order"(reference_id);

CREATE INDEX IF NOT EXISTS idx_order_tenant_state
  ON "order"(tenant_id, state);

-- Add comments
COMMENT ON TABLE order_state_history IS 'Audit trail for order state machine transitions. Used for order lifecycle tracking and debugging.';
COMMENT ON COLUMN order_state_history.transition_data IS 'Additional context for the state transition (e.g., payment_id, cancellation_reason)';
COMMENT ON COLUMN order_state_history.actor_type IS 'Type of actor: system, user, webhook, admin';
COMMENT ON COLUMN order.state IS 'Current order state: draft, pending_payment, authorized, captured, fulfilled, cancelled, refunded';
COMMENT ON COLUMN order.reference_id IS 'External reference for payment integration (e.g., MonCash transaction ID)';
