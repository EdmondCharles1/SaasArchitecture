-- ============================================
-- Phase 3: Add tenant_id to Main Tables
-- ============================================

-- Add tenant_id to product table
ALTER TABLE product ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE product ADD CONSTRAINT product_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_product_tenant_id ON product(tenant_id);
CREATE INDEX idx_product_tenant_status ON product(tenant_id, status);

-- Add tenant_id to order table
ALTER TABLE "order" ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE "order" ADD CONSTRAINT order_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_order_tenant_id ON "order"(tenant_id);
CREATE INDEX idx_order_tenant_created ON "order"(tenant_id, created_at DESC);

-- Add tenant_id to cart table
ALTER TABLE cart ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE cart ADD CONSTRAINT cart_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_cart_tenant_id ON cart(tenant_id);
CREATE INDEX idx_cart_tenant_customer ON cart(tenant_id, customer_id);

-- Add tenant_id to customer table
ALTER TABLE customer ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE customer ADD CONSTRAINT customer_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_customer_tenant_id ON customer(tenant_id);
CREATE INDEX idx_customer_tenant_email ON customer(tenant_id, email);

-- Add tenant_id to payment_collection table (if exists)
ALTER TABLE payment_collection ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE payment_collection ADD CONSTRAINT payment_collection_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_payment_collection_tenant_id ON payment_collection(tenant_id);

-- Add tenant_id to fulfillment table (if exists)
ALTER TABLE fulfillment ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE fulfillment ADD CONSTRAINT fulfillment_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_fulfillment_tenant_id ON fulfillment(tenant_id);

-- Add tenant_id to user table
ALTER TABLE "user" ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE "user" ADD CONSTRAINT user_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_user_tenant_id ON "user"(tenant_id);

-- Add tenant_id to sales_channel table (if exists)
ALTER TABLE sales_channel ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE sales_channel ADD CONSTRAINT sales_channel_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_sales_channel_tenant_id ON sales_channel(tenant_id);

-- Add tenant_id to inventory_item table (if exists)
ALTER TABLE inventory_item ADD COLUMN tenant_id UUID REFERENCES tenants(id);
ALTER TABLE inventory_item ADD CONSTRAINT inventory_item_tenant_not_null CHECK (tenant_id IS NOT NULL);
CREATE INDEX idx_inventory_item_tenant_id ON inventory_item(tenant_id);
