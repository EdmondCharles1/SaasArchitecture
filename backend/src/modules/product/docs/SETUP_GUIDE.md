# Product Management Module - Setup Guide

**Status:** ✅ Complete
**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Overview

This guide covers setup and configuration of the Product Management Module (Lot 5) which enables:
- Merchant product catalog management (CRUD operations)
- Product inventory tracking with stock decrement on orders
- Product image uploads to DigitalOcean Spaces (S3-compatible)
- Product lifecycle management (draft, published, archived)
- Multi-tenant product isolation with RLS enforcement

---

## Prerequisites

**Required Lot Completions:**
- ✅ Lot 1: Infrastructure & Foundations
- ✅ Lot 2: Multi-tenant Architecture (RLS, AsyncLocalStorage, tenant context)
- ✅ Lot 3: MonCash Payment Module
- ✅ Lot 4: Multi-Tenant User & Authentication

**Environment Requirements:**
- Node.js 18+
- PostgreSQL 13+ with UUID support
- DigitalOcean Spaces account (or AWS S3)
- MedusaJS v2.13.1+

**Required Environment Variables:**
- All previous requirements (JWT_SECRET, COOKIE_SECRET, DATABASE_URL, etc.)
- `SPACES_ENDPOINT` - DigitalOcean Spaces API endpoint
- `SPACES_REGION` - Spaces region (e.g., "nyc3")
- `SPACES_BUCKET` - Bucket name
- `SPACES_ACCESS_KEY_ID` - Access key
- `SPACES_SECRET_ACCESS_KEY` - Secret key
- `SPACES_CDN_URL` - CDN URL for public file access (optional)

---

## Installation Steps

### Step 1: Install Dependencies

Add the required npm packages:

```bash
npm install @aws-sdk/client-s3 @aws-sdk/s3-request-presigner multer
npm install --save-dev @types/multer
```

**Verify installation:**
```bash
npm list @aws-sdk/client-s3 multer
```

### Step 2: Run Database Migration

Execute the migration to extend the product table:

```bash
# Run all pending migrations
npm run db:migrate

# Or specifically:
npm run db:migrate -- --path=backend/migrations/013_extend_product_for_inventory_images.sql
```

**Verification:**
```sql
-- Connect to PostgreSQL
psql -U medusa -d medusa_db

-- Check product table schema
\d product

-- Verify new columns exist
SELECT column_name, data_type FROM information_schema.columns
WHERE table_name = 'product'
AND column_name IN ('inventory_quantity', 'image_url');

-- Verify RLS policy still active
SELECT tablename, policyname FROM pg_policies
WHERE tablename = 'product';

-- Verify indexes created
SELECT indexname FROM pg_indexes
WHERE tablename = 'product' AND indexname LIKE '%inventory%';
```

**Expected output:**
```
 column_name        | data_type
--------------------+-----------
 inventory_quantity | integer
 image_url          | character varying
```

### Step 3: Configure DigitalOcean Spaces

**Create a Spaces bucket:**
1. Login to DigitalOcean Console
2. Navigate to: Spaces → Create New Space
3. Choose region (e.g., NYC3)
4. Set name (e.g., "tds-products")
5. Make CORS settings:
   - Allow GET, PUT, DELETE
   - Allow origin: * (or your domain)

**Get API credentials:**
1. Spaces → Your Space → Settings → API Keys
2. Create or copy existing API Key (access key + secret key)
3. Note the endpoint URL and region

### Step 4: Update Environment Variables

Add to `.env` file:

```env
# DigitalOcean Spaces Configuration
SPACES_ENDPOINT=https://nyc3.digitaloceanspaces.com
SPACES_REGION=nyc3
SPACES_BUCKET=your-bucket-name-here
SPACES_ACCESS_KEY_ID=your-access-key-here
SPACES_SECRET_ACCESS_KEY=your-secret-key-here

# Optional: CDN URL for faster downloads
SPACES_CDN_URL=https://your-bucket-name-here.nyc3.cdn.digitaloceanspaces.com
```

**Security reminder:** Keep these credentials secret! Use different values per environment.

### Step 5: Verify Module Registration

The product module is automatically registered by MedusaJS when placed in `src/modules/product/`.

**Verify registration:**
```bash
npm run build
npm run dev

# Check logs for:
# "Module product registered successfully"
# "[SpacesClient] Initialized for bucket: your-bucket-name"
```

### Step 6: Test Endpoints

Once the server is running (localhost:7001), test the endpoints:

**Create a product:**
```bash
# First, register a merchant to get tenant ID and token
curl -X POST http://localhost:7001/admin/tenants/register \
  -H "Content-Type: application/json" \
  -d '{
    "tenant": {"slug": "test-store", "name": "Test Store"},
    "user": {"email": "admin@test.com", "password": "SecurePassword123!"}
  }'

# Response includes: token, tenant.id
# Save these values for next requests

TENANT_ID="550e8400-e29b-41d4-a716-446655440000"
TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
```

**Create product with image:**
```bash
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -F "title=Laptop" \
  -F "description=High-performance laptop" \
  -F "status=published" \
  -F "inventory_quantity=10" \
  -F "image=@/path/to/image.jpg"

# Response (201):
# {
#   "success": true,
#   "product": {
#     "id": "prod_123",
#     "title": "Laptop",
#     "inventory_quantity": 10,
#     "image_url": "https://bucket.nyc3.cdn.digitaloceanspaces.com/...",
#     "status": "published"
#   }
# }
```

**List products:**
```bash
curl -X GET "http://localhost:7001/admin/products?page=1&limit=20&status=published" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
```

**Get product:**
```bash
curl -X GET http://localhost:7001/admin/products/prod_123 \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
```

**Update inventory:**
```bash
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"quantity": 25}'
```

**Delete product (soft delete):**
```bash
curl -X DELETE http://localhost:7001/admin/products/prod_123 \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
```

**View published products (public):**
```bash
# Public endpoint - no auth required
curl -X GET "http://localhost:7001/store/products?page=1&limit=20" \
  -H "x-tenant-id: $TENANT_ID"
```

---

## Configuration

### File Size Limits

Set in `src/api/upload-middleware.ts`:

```typescript
limits: {
  fileSize: 5 * 1024 * 1024,  // 5MB max
  files: 1                     // 1 file per request
}
```

**To change:**
```typescript
limits: {
  fileSize: 10 * 1024 * 1024,  // 10MB
  files: 1
}
```

### Allowed Image Types

Configured in `src/api/upload-middleware.ts`:

```typescript
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
]
```

**To add more types:**
```typescript
const ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml"  // Add SVG
]
```

### Inventory Constraints

Database CHECK constraint prevents negative inventory:

```sql
ALTER TABLE product
  ADD CONSTRAINT inventory_non_negative
  CHECK (inventory_quantity >= 0);
```

This is enforced at:
1. **Database level** - CHECK constraint blocks negative values
2. **Service level** - decrementInventory() validates before update
3. **API level** - Endpoints validate quantity >= 0

---

## Troubleshooting

### Issue: "SPACES_BUCKET not configured"

**Cause:** Missing environment variable
**Solution:**
```bash
# Check .env file has all Spaces variables
cat .env | grep SPACES_

# Expected output:
# SPACES_ENDPOINT=...
# SPACES_REGION=...
# SPACES_BUCKET=...
# SPACES_ACCESS_KEY_ID=...
# SPACES_SECRET_ACCESS_KEY=...
```

### Issue: Image upload fails with 403

**Cause:** Spaces credentials invalid or bucket doesn't exist
**Solution:**
```bash
# Verify credentials in DigitalOcean Console
# Verify bucket exists and is accessible
# Check endpoint URL is correct for region

# Test with AWS CLI:
aws s3 ls --endpoint-url https://nyc3.digitaloceanspaces.com \
  s3://your-bucket-name
```

### Issue: "Product not found" on valid product ID

**Cause:** Tenant context mismatch or RLS policy issue
**Solution:**
```bash
# Verify x-tenant-id header matches product's tenant_id
# Check RLS policy is active:
SELECT tablename, policyname FROM pg_policies
WHERE tablename = 'product';

# Should show: product | product_tenant_isolation
```

### Issue: Migration fails with "column already exists"

**Cause:** Migration 013 already ran
**Solution:**
```sql
-- Check if columns already exist
\d product

-- If columns exist, you can safely re-run:
npm run db:migrate

-- Or check migration status:
SELECT * FROM migrations;
```

### Issue: Inventory not decrementing on order

**Cause:** Order subscriber not registered or workflow not triggered
**Solution:**
```bash
# Check subscriber is registered in medusa-config.ts
# Verify workflow is exported from decrement-inventory.ts
# Check logs for workflow execution
# Verify tenantId is set on order

# Manual test of workflow:
const result = await decrementInventoryWorkflow.run({
  input: {
    tenantId: "tenant_123",
    items: [{ productId: "prod_1", quantity: 2 }]
  },
  container
})
```

---

## Security Best Practices

1. **Credentials:**
   - Use different Spaces keys per environment
   - Rotate keys every 90 days
   - Never commit .env to version control

2. **Image Uploads:**
   - Validate file type (done by middleware)
   - Limit file size to 5MB (configurable)
   - Generate random filenames to prevent overwrites

3. **Multi-Tenant:**
   - Always include x-tenant-id header
   - Verify tenant ownership before delete/update
   - RLS policy enforces isolation at database level

4. **Inventory:**
   - Use atomic operations (SELECT FOR UPDATE)
   - Validate inventory >= 0 before decrement
   - Log all inventory changes for audit trail

---

## Performance Tuning

### Database Indexes

Created by migration 013:

```sql
-- Fast tenant + inventory lookups
CREATE INDEX idx_product_tenant_inventory
  ON product(tenant_id, inventory_quantity)
  WHERE status = 'published';

-- Fast image lookups
CREATE INDEX idx_product_image_url
  ON product(image_url)
  WHERE image_url IS NOT NULL;

-- Fast storefront queries
CREATE INDEX idx_product_tenant_status_inventory
  ON product(tenant_id, status, inventory_quantity)
  WHERE deleted_at IS NULL;
```

### Spaces CDN

Configure CDN URL for faster image downloads:

```env
SPACES_CDN_URL=https://your-bucket-name.nyc3.cdn.digitaloceanspaces.com
```

Images served through CDN (~200ms latency) instead of API (~500ms).

### Query Optimization

Product list queries use pagination and filtering:

```typescript
// List with pagination (efficient)
const { products, count } = await productService.listProducts(
  tenantId,
  { status: "published" },
  { page: 1, limit: 20 }
)

// Automatic RLS filtering at database level
// Uses indexes for fast queries
```

---

## Next Steps

1. ✅ Run all installation steps above
2. ✅ Test endpoints with curl or Postman
3. ✅ Verify images upload to Spaces successfully
4. ✅ Test inventory decrement on order creation
5. ✅ Monitor logs for errors or warnings
6. ✅ Run integration tests: `npm test product-crud.test.ts`
7. ✅ Deploy to staging environment
8. ✅ Load test with concurrent orders
9. ✅ Document any customizations

---

## Support

**Documentation Files:**
- `SETUP_GUIDE.md` (this file) - Installation and configuration
- `API_REFERENCE.md` - Complete endpoint documentation
- `INVENTORY_MANAGEMENT.md` - Inventory tracking and workflows

**For Issues:**
1. Check troubleshooting section above
2. Review API error responses
3. Check application logs for details
4. Verify environment variables are set correctly
5. Contact support with requestId from error response
