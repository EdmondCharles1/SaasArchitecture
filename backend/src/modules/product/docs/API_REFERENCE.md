# Product Management API Reference

**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Table of Contents

1. [Admin Endpoints](#admin-endpoints)
2. [Store (Public) Endpoints](#store-public-endpoints)
3. [Error Codes](#error-codes)
4. [HTTP Status Codes](#http-status-codes)
5. [Examples](#examples)

---

## Admin Endpoints

All admin endpoints require:
- **Authentication:** JWT token (Bearer token in Authorization header)
- **Authorization:** admin or merchant role
- **Tenant Context:** x-tenant-id header or subdomain

### POST /admin/products

Create a new product with optional image upload.

**Request:**
- **Method:** POST
- **Content-Type:** multipart/form-data
- **Required Headers:**
  - `Authorization: Bearer {token}`
  - `x-tenant-id: {tenant-uuid}`

**Request Body (Form Data):**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | Yes | Product name (1-255 chars) |
| `description` | string | No | Product description |
| `status` | enum | No | "draft" \| "published" \| "archived" (default: "draft") |
| `inventory_quantity` | number | No | Initial stock quantity >= 0 (default: 0) |
| `image` | file | No | Product image (max 5MB, JPEG/PNG/WEBP/GIF) |

**Response (201 Created):**

```json
{
  "success": true,
  "product": {
    "id": "prod_550e8400e29b",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Laptop",
    "description": "High-performance laptop",
    "status": "published",
    "inventory_quantity": 10,
    "image_url": "https://bucket.nyc3.cdn.digitaloceanspaces.com/tenant_550e8400.../products/laptop-1707357600000.jpg",
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:00:00Z"
  },
  "message": "Product created successfully",
  "requestId": "create_1707357600000_abc123"
}
```

**Errors:**
- `400 Bad Request` - Missing title or invalid fields
- `403 Forbidden` - Missing tenant context or unauthorized
- `500 Internal Server Error` - Database or upload error

---

### GET /admin/products

List all products for current tenant with filtering and pagination.

**Request:**
- **Method:** GET
- **Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `status` | string | - | Filter by status: "draft" \| "published" \| "archived" |
| `search` | string | - | Search in title or description (case-insensitive) |
| `page` | number | 1 | Page number (1-based) |
| `limit` | number | 20 | Items per page (max 100) |

**Response (200 OK):**

```json
{
  "success": true,
  "products": [
    {
      "id": "prod_123",
      "title": "Laptop",
      "description": "High-performance laptop",
      "status": "published",
      "inventory_quantity": 10,
      "image_url": "https://...",
      "created_at": "2026-02-08T10:00:00Z",
      "updated_at": "2026-02-08T10:00:00Z"
    },
    {
      "id": "prod_456",
      "title": "Mouse",
      "description": "Wireless mouse",
      "status": "draft",
      "inventory_quantity": 0,
      "image_url": null,
      "created_at": "2026-02-08T09:00:00Z",
      "updated_at": "2026-02-08T09:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "pages": 3
  },
  "requestId": "list_1707357600000_abc123"
}
```

---

### GET /admin/products/:id

Get a specific product's details.

**Request:**
- **Method:** GET
- **Path Parameters:**
  - `id` (string, required) - Product UUID

**Response (200 OK):**

```json
{
  "success": true,
  "product": {
    "id": "prod_550e8400e29b",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "Laptop",
    "description": "High-performance laptop",
    "status": "published",
    "inventory_quantity": 10,
    "image_url": "https://...",
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:00:00Z"
  },
  "requestId": "get_1707357600000_abc123"
}
```

**Errors:**
- `404 Not Found` - Product doesn't exist or access denied

---

### PUT /admin/products/:id

Update product details (with optional new image).

**Request:**
- **Method:** PUT
- **Content-Type:** multipart/form-data or application/json
- **Path Parameters:**
  - `id` (string, required) - Product UUID

**Request Body (Form Data):**

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `title` | string | No | New product name |
| `description` | string | No | New description |
| `status` | enum | No | New status |
| `image` | file | No | New product image |

**Response (200 OK):**

```json
{
  "success": true,
  "product": {
    "id": "prod_550e8400e29b",
    "title": "Updated Laptop",
    "description": "Updated description",
    "status": "published",
    "inventory_quantity": 10,
    "image_url": "https://bucket.../new-image.jpg",
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:30:00Z"
  },
  "message": "Product updated successfully",
  "requestId": "update_1707357600000_abc123"
}
```

**Notes:**
- Old image is NOT deleted from Spaces (kept for audit)
- Only provided fields are updated
- If no changes provided, returns existing product

---

### DELETE /admin/products/:id

Soft delete a product (marks as deleted but keeps in database).

**Request:**
- **Method:** DELETE
- **Path Parameters:**
  - `id` (string, required) - Product UUID

**Response (200 OK):**

```json
{
  "success": true,
  "message": "Product deleted successfully",
  "requestId": "delete_1707357600000_abc123"
}
```

**Notes:**
- Soft delete sets `deleted_at` timestamp
- Product no longer appears in list queries
- Image is NOT deleted from Spaces
- Can query deleted products if needed (include deleted_at in WHERE)

**Errors:**
- `404 Not Found` - Product doesn't exist or already deleted

---

### PATCH /admin/products/:id/inventory

Update product inventory to an absolute quantity.

**Request:**
- **Method:** PATCH
- **Content-Type:** application/json
- **Path Parameters:**
  - `id` (string, required) - Product UUID

**Request Body:**

```json
{
  "quantity": 50
}
```

| Field | Type | Required | Constraints |
|-------|------|----------|-------------|
| `quantity` | number | Yes | >= 0, must be integer |

**Response (200 OK):**

```json
{
  "success": true,
  "product": {
    "id": "prod_550e8400e29b",
    "inventory_quantity": 50,
    "title": "Laptop",
    "updated_at": "2026-02-08T10:30:00Z"
  },
  "message": "Inventory updated successfully",
  "requestId": "inventory_1707357600000_abc123"
}
```

**Errors:**
- `400 Bad Request` - quantity < 0 or invalid type
- `404 Not Found` - Product doesn't exist

---

## Store (Public) Endpoints

Public endpoints for customer storefront access.

**Note:** These endpoints only return published products and don't require authentication.

### GET /store/products

List all published products available for customers.

**Request:**
- **Method:** GET
- **Required Headers:**
  - `x-tenant-id: {tenant-uuid}` (or use subdomain-based routing)

**Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `search` | string | - | Search in title/description |
| `page` | number | 1 | Page number |
| `limit` | number | 20 | Items per page (max 100) |
| `in_stock` | boolean | false | Only show products with inventory > 0 |

**Response (200 OK):**

```json
{
  "success": true,
  "products": [
    {
      "id": "prod_123",
      "title": "Laptop",
      "description": "High-performance laptop",
      "status": "published",
      "inventory_quantity": 10,
      "image_url": "https://bucket.nyc3.cdn.digitaloceanspaces.com/...",
      "created_at": "2026-02-08T10:00:00Z",
      "updated_at": "2026-02-08T10:00:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "pages": 3
  },
  "requestId": "list_1707357600000_abc123"
}
```

**Notes:**
- Only status="published" products shown
- Draft and archived products never returned
- If `in_stock=true`, only shows products with inventory_quantity > 0

---

### GET /store/products/:id

Get a specific published product for display in storefront.

**Request:**
- **Method:** GET
- **Path Parameters:**
  - `id` (string, required) - Product UUID
- **Required Headers:**
  - `x-tenant-id: {tenant-uuid}`

**Response (200 OK):**

```json
{
  "success": true,
  "product": {
    "id": "prod_550e8400e29b",
    "title": "Laptop",
    "description": "High-performance laptop",
    "status": "published",
    "inventory_quantity": 10,
    "image_url": "https://...",
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:00:00Z"
  },
  "requestId": "get_1707357600000_abc123"
}
```

**Errors:**
- `404 Not Found` - Product not found, not published, or belongs to different tenant

---

## Error Codes

| Error Code | HTTP Status | Meaning | Resolution |
|-----------|-------------|---------|-----------|
| `invalid_request` | 400 | Missing required fields or invalid data | Check request body |
| `invalid_file` | 400 | File type not supported or too large | Use JPEG/PNG/WEBP/GIF, max 5MB |
| `file_too_large` | 400 | Image exceeds 5MB limit | Compress image or reduce size |
| `product_not_found` | 404 | Product doesn't exist or access denied | Verify product ID and tenant |
| `missing_tenant_context` | 403 | No x-tenant-id header provided | Include x-tenant-id header |
| `tenant_mismatch` | 403 | Token tenant doesn't match request tenant | Use correct tenant ID |
| `unauthorized` | 401 | Missing or invalid JWT token | Provide valid JWT token |
| `forbidden` | 403 | Insufficient permissions (role check failed) | Verify user has admin/merchant role |
| `product_create_failed` | 500 | Server error during creation | Retry, check logs |
| `product_get_failed` | 500 | Server error fetching product | Retry, check logs |
| `product_update_failed` | 500 | Server error updating product | Retry, check logs |
| `product_delete_failed` | 500 | Server error deleting product | Retry, check logs |
| `product_list_failed` | 500 | Server error listing products | Retry, check logs |
| `inventory_update_failed` | 500 | Server error updating inventory | Retry, check logs |

---

## HTTP Status Codes

| Status | Meaning | When |
|--------|---------|------|
| `200 OK` | Request successful | GET, PUT, PATCH success |
| `201 Created` | Resource created | POST /admin/products success |
| `400 Bad Request` | Invalid request | Missing fields, invalid data types |
| `401 Unauthorized` | Missing/invalid JWT | No token or expired token |
| `403 Forbidden` | Access denied | Wrong tenant, missing role, missing context |
| `404 Not Found` | Resource not found | Product doesn't exist |
| `500 Internal Server Error` | Server error | Database error, upload failed, etc. |

---

## Examples

### Example 1: Create Product with Image

```bash
# Prepare variables
TENANT_ID="550e8400-e29b-41d4-a716-446655440000"
TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

# Create product with image
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -F "title=Laptop Pro" \
  -F "description=High-performance laptop for professionals" \
  -F "status=published" \
  -F "inventory_quantity=15" \
  -F "image=@/path/to/laptop.jpg"

# Save the product ID
PRODUCT_ID="prod_550e8400e29b"
```

### Example 2: Update Inventory on Order

```bash
# When order is created, decrement inventory
curl -X PATCH http://localhost:7001/admin/products/prod_550e8400e29b/inventory \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "quantity": 13
  }'

# Inventory decremented from 15 to 13
```

### Example 3: Search Products

```bash
# Search for "laptop" in published products
curl -X GET "http://localhost:7001/admin/products?search=laptop&status=published" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"

# Response includes all products matching "laptop"
```

### Example 4: Public Storefront - List Products

```bash
# No authentication required for store endpoint
curl -X GET "http://localhost:7001/store/products?page=1&limit=20&in_stock=true" \
  -H "x-tenant-id: $TENANT_ID"

# Returns only published products with inventory > 0
```

### Example 5: Error Handling

```bash
# Missing required field
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"description": "No title"}'

# Response (400):
# {
#   "error": "invalid_request",
#   "message": "Product title is required",
#   "requestId": "create_1707357600000_abc123"
# }
```

### Example 6: Image Upload Error

```bash
# File too large (> 5MB)
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -F "title=Product" \
  -F "image=@/path/to/huge-image.jpg"

# Response (400):
# {
#   "error": "file_too_large",
#   "message": "File size exceeds maximum allowed (5MB). Received: 10.50MB",
#   "requestId": "create_1707357600000_abc123"
# }
```

---

## Pagination Format

All list endpoints return pagination info:

```json
{
  "pagination": {
    "page": 1,           // Current page (1-based)
    "limit": 20,         // Items per page
    "total": 145,        // Total items in database
    "pages": 8           // Total pages
  }
}
```

**Pagination Logic:**
- `offset = (page - 1) * limit`
- `pages = ceil(total / limit)`
- Default limit: 20, Max limit: 100
- If page > pages, returns empty array but correct total

---

## Rate Limiting

Currently no rate limiting on product endpoints. Future versions may implement:
- Per-merchant rate limits
- Per-IP rate limits
- Global rate limits

---

## Image URL Format

Images uploaded to DigitalOcean Spaces follow pattern:

```
https://{bucket}.{region}.cdn.digitaloceanspaces.com/tenant_{tenantId}/products/{filename}
```

**Example:**
```
https://tds-products.nyc3.cdn.digitaloceanspaces.com/tenant_550e8400-e29b-41d4-a716-446655440000/products/laptop-1707357600000-abc123.jpg
```

**Components:**
- `{bucket}` - DigitalOcean Spaces bucket name
- `{region}` - Spaces region (nyc3, sfo3, etc.)
- `tenant_{tenantId}` - Tenant-scoped path for isolation
- `{filename}` - Auto-generated safe filename

---

## Multi-Tenant Isolation

All endpoints enforce tenant isolation:

1. **API Level:** x-tenant-id header checked
2. **Database Level:** RLS policy filters by tenant_id
3. **Service Level:** Product ownership validated

**Example:** Tenant A cannot see Tenant B's products:

```bash
# Even with valid token, using wrong tenant_id returns 403:
curl -X GET http://localhost:7001/admin/products/prod_456 \
  -H "Authorization: Bearer $TENANT_A_TOKEN" \
  -H "x-tenant-id: $TENANT_B_ID"

# Response (403):
# {
#   "error": "tenant_mismatch",
#   "message": "You do not have permission to access this store"
# }
```

---

## Support

For API issues:
1. Check examples above
2. Verify x-tenant-id header is included
3. Check error codes section for meaning
4. Include requestId when contacting support
5. Check application logs for detailed errors
