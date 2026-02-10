-- Migration 018: Create Customer Addresses Table
-- Purpose: Store customer shipping and billing addresses
-- Features: Tenant isolation, address type (shipping/billing), default address tracking

-- Create addresses table
CREATE TABLE IF NOT EXISTS address (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  customer_id uuid NOT NULL,
  type varchar(50) DEFAULT 'shipping', -- 'shipping' or 'billing'
  first_name varchar(255) NOT NULL,
  last_name varchar(255) NOT NULL,
  phone varchar(20),
  address_1 varchar(255) NOT NULL,
  address_2 varchar(255),
  city varchar(100) NOT NULL,
  province varchar(100), -- State/Province/Region
  postal_code varchar(20) NOT NULL,
  country varchar(2) NOT NULL, -- ISO 2-letter country code
  is_default boolean DEFAULT false,
  metadata jsonb,
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now(),
  FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE,
  FOREIGN KEY (customer_id) REFERENCES customer(id) ON DELETE CASCADE
);

-- Create indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_address_tenant_customer
  ON address(tenant_id, customer_id);

CREATE INDEX IF NOT EXISTS idx_address_tenant_customer_type
  ON address(tenant_id, customer_id, type);

CREATE INDEX IF NOT EXISTS idx_address_is_default
  ON address(customer_id, is_default)
  WHERE is_default = true;

-- Enable Row Level Security on addresses
ALTER TABLE address ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can only see addresses for their tenant
CREATE POLICY IF NOT EXISTS address_tenant_policy
  ON address
  USING (tenant_id = current_setting('app.current_tenant')::uuid)
  WITH CHECK (tenant_id = current_setting('app.current_tenant')::uuid);

-- Create trigger to auto-update updated_at
CREATE OR REPLACE FUNCTION update_address_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS update_address_updated_at_trigger ON address;
CREATE TRIGGER update_address_updated_at_trigger
BEFORE UPDATE ON address
FOR EACH ROW
EXECUTE FUNCTION update_address_updated_at();

-- Comment for documentation
COMMENT ON TABLE address IS 'Customer shipping and billing addresses with tenant isolation';
COMMENT ON COLUMN address.type IS 'Address type: shipping (delivery) or billing (payment)';
COMMENT ON COLUMN address.is_default IS 'Whether this is the default address for its type (one per customer per type)';
COMMENT ON COLUMN address.metadata IS 'Additional address information (e.g., delivery instructions, apartment number)';
