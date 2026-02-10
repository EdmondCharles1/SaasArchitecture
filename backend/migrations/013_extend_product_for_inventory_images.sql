/**
 * Migration 013: Extend Product Table with Inventory and Image Support
 *
 * Purpose: Add inventory_quantity and image_url columns to support product
 * management features including stock tracking and image storage.
 *
 * Changes:
 * 1. Add inventory_quantity column (default 0, CHECK constraint >= 0)
 * 2. Add image_url column (VARCHAR 512)
 * 3. Create indexes for performance
 * 4. Add column comments for documentation
 *
 * Rollback: Remove columns and indexes
 */

-- Add inventory_quantity column
ALTER TABLE product
  ADD COLUMN IF NOT EXISTS inventory_quantity INTEGER DEFAULT 0
  CHECK (inventory_quantity >= 0);

-- Add comment for documentation
COMMENT ON COLUMN product.inventory_quantity IS
  'Current available stock quantity (>= 0). Auto-decremented when orders are created.';

-- Create index for fast lookups of published products by inventory
CREATE INDEX IF NOT EXISTS idx_product_tenant_inventory
  ON product(tenant_id, inventory_quantity)
  WHERE status = 'published';

-- Add image_url column for primary product image
ALTER TABLE product
  ADD COLUMN IF NOT EXISTS image_url VARCHAR(512);

-- Add comment for documentation
COMMENT ON COLUMN product.image_url IS
  'URL to primary product image stored in DigitalOcean Spaces. Format: https://bucket.nyc3.cdn.digitaloceanspaces.com/tenant_ID/products/FILENAME';

-- Create index for image lookups (for galleries, etc)
CREATE INDEX IF NOT EXISTS idx_product_image_url
  ON product(image_url)
  WHERE image_url IS NOT NULL;

-- Create index for fast retrieval of products with inventory for storefront
CREATE INDEX IF NOT EXISTS idx_product_tenant_status_inventory
  ON product(tenant_id, status, inventory_quantity)
  WHERE deleted_at IS NULL;

-- Log migration completion
DO $$
BEGIN
  RAISE NOTICE 'Migration 013: Product table extended with inventory_quantity and image_url';
  RAISE NOTICE 'Indexes created: idx_product_tenant_inventory, idx_product_image_url, idx_product_tenant_status_inventory';
END $$;
