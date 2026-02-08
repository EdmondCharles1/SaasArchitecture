-- ============================================
-- Phase 4: Trigger lock_tenant_id_update
-- ============================================

-- Create the trigger function that prevents tenant_id modifications
CREATE OR REPLACE FUNCTION lock_tenant_id_update()
RETURNS TRIGGER AS $$
BEGIN
  IF (OLD.tenant_id IS DISTINCT FROM NEW.tenant_id) THEN
    RAISE EXCEPTION 'Cannot modify tenant_id for an existing record';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to product table
CREATE TRIGGER trg_lock_product_tenant BEFORE UPDATE ON product
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to order table
CREATE TRIGGER trg_lock_order_tenant BEFORE UPDATE ON "order"
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to cart table
CREATE TRIGGER trg_lock_cart_tenant BEFORE UPDATE ON cart
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to customer table
CREATE TRIGGER trg_lock_customer_tenant BEFORE UPDATE ON customer
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to payment_collection table
CREATE TRIGGER trg_lock_payment_collection_tenant BEFORE UPDATE ON payment_collection
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to fulfillment table
CREATE TRIGGER trg_lock_fulfillment_tenant BEFORE UPDATE ON fulfillment
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to user table
CREATE TRIGGER trg_lock_user_tenant BEFORE UPDATE ON "user"
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to sales_channel table
CREATE TRIGGER trg_lock_sales_channel_tenant BEFORE UPDATE ON sales_channel
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();

-- Apply trigger to inventory_item table
CREATE TRIGGER trg_lock_inventory_item_tenant BEFORE UPDATE ON inventory_item
  FOR EACH ROW EXECUTE FUNCTION lock_tenant_id_update();
