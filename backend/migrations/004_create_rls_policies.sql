-- ============================================
-- Phase 3: PostgreSQL RLS Policies
-- ============================================

-- Enable RLS on product table
ALTER TABLE product ENABLE ROW LEVEL SECURITY;
CREATE POLICY product_tenant_isolation ON product
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY product_tenant_isolation ON product IS
  'Isolate product data by tenant using current_app_tenant()';

-- Enable RLS on order table
ALTER TABLE "order" ENABLE ROW LEVEL SECURITY;
CREATE POLICY order_tenant_isolation ON "order"
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY order_tenant_isolation ON "order" IS
  'Isolate order data by tenant using current_app_tenant()';

-- Enable RLS on cart table
ALTER TABLE cart ENABLE ROW LEVEL SECURITY;
CREATE POLICY cart_tenant_isolation ON cart
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY cart_tenant_isolation ON cart IS
  'Isolate cart data by tenant using current_app_tenant()';

-- Enable RLS on customer table
ALTER TABLE customer ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_tenant_isolation ON customer
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY customer_tenant_isolation ON customer IS
  'Isolate customer data by tenant using current_app_tenant()';

-- Enable RLS on payment_collection table
ALTER TABLE payment_collection ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_collection_tenant_isolation ON payment_collection
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY payment_collection_tenant_isolation ON payment_collection IS
  'Isolate payment_collection data by tenant using current_app_tenant()';

-- Enable RLS on fulfillment table
ALTER TABLE fulfillment ENABLE ROW LEVEL SECURITY;
CREATE POLICY fulfillment_tenant_isolation ON fulfillment
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY fulfillment_tenant_isolation ON fulfillment IS
  'Isolate fulfillment data by tenant using current_app_tenant()';

-- Enable RLS on user table
ALTER TABLE "user" ENABLE ROW LEVEL SECURITY;
CREATE POLICY user_tenant_isolation ON "user"
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY user_tenant_isolation ON "user" IS
  'Isolate user data by tenant using current_app_tenant()';

-- Enable RLS on sales_channel table
ALTER TABLE sales_channel ENABLE ROW LEVEL SECURITY;
CREATE POLICY sales_channel_tenant_isolation ON sales_channel
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY sales_channel_tenant_isolation ON sales_channel IS
  'Isolate sales_channel data by tenant using current_app_tenant()';

-- Enable RLS on inventory_item table
ALTER TABLE inventory_item ENABLE ROW LEVEL SECURITY;
CREATE POLICY inventory_item_tenant_isolation ON inventory_item
  FOR ALL
  USING (tenant_id = current_app_tenant())
  WITH CHECK (tenant_id = current_app_tenant());
COMMENT ON POLICY inventory_item_tenant_isolation ON inventory_item IS
  'Isolate inventory_item data by tenant using current_app_tenant()';

-- Grant RLS policies to medusa role
GRANT SELECT, INSERT, UPDATE, DELETE ON product TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON "order" TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON cart TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON customer TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON payment_collection TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON fulfillment TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON "user" TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON sales_channel TO medusa;
GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_item TO medusa;
