# Lot 6 - Cart & Order Management API Reference

**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Table of Contents

1. [Cart Endpoints](#cart-endpoints)
2. [Order Endpoints](#order-endpoints)
3. [Catalog Endpoints](#catalog-endpoints)
4. [Webhook Endpoints](#webhook-endpoints)
5. [Error Codes](#error-codes)
6. [Examples](#examples)

---

## Cart Endpoints

### GET /store/cart

Get or create shopping cart for current session.

**Request:**
- **Method:** GET
- **Headers:**
  - `x-session-id`: Session identifier (cookie or header)
  - `x-tenant-id`: Tenant UUID

**Response (200 OK):**

```json
{
  "success": true,
  "cart": {
    "id": "cart_550e8400",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "session_id": "session_abc123",
    "items": [
      {
        "id": "line_123",
        "product_id": "prod_456",
        "product_title": "Laptop",
        "unit_price": 1000,
        "quantity": 1,
        "subtotal": 1000
      }
    ],
    "subtotal": 1000,
    "tax_total": 100,
    "total": 1100,
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:05:00Z"
  },
  "requestId": "cart_1707357600000_abc123"
}
```

---

### POST /store/cart/items

Add item to cart.

**Request:**
- **Method:** POST
- **Content-Type:** application/json
- **Headers:**
  - `x-session-id`: Session identifier
  - `x-tenant-id`: Tenant UUID

**Request Body:**

```json
{
  "product_id": "prod_123",
  "quantity": 2
}
```

**Response (200 OK):**

```json
{
  "success": true,
  "cart": {
    "id": "cart_550e8400",
    "items": [
      {
        "id": "line_123",
        "product_id": "prod_123",
        "quantity": 2,
        "unit_price": 500,
        "subtotal": 1000
      }
    ],
    "subtotal": 1000,
    "tax_total": 100,
    "total": 1100
  },
  "message": "Item added to cart",
  "requestId": "cart_add_1707357600000_abc123"
}
```

**Errors:**
- `400 Bad Request` - Invalid product_id or quantity
- `404 Not Found` - Product doesn't exist
- `409 Conflict` - Insufficient inventory

---

### PATCH /store/cart/items/:lineItemId

Update item quantity in cart.

**Request:**
- **Method:** PATCH
- **Content-Type:** application/json
- **Path Parameters:**
  - `lineItemId` (string, required) - Line item ID

**Request Body:**

```json
{
  "quantity": 3
}
```

**Response (200 OK):**

```json
{
  "success": true,
  "cart": {
    "id": "cart_550e8400",
    "items": [
      {
        "id": "line_123",
        "product_id": "prod_123",
        "quantity": 3,
        "subtotal": 1500
      }
    ],
    "total": 1650
  },
  "message": "Item updated",
  "requestId": "cart_update_1707357600000_abc123"
}
```

**Special Case - Quantity 0:**
If quantity is set to 0, item is removed from cart.

---

### DELETE /store/cart/items/:lineItemId

Remove item from cart.

**Request:**
- **Method:** DELETE
- **Path Parameters:**
  - `lineItemId` (string, required) - Line item ID

**Response (200 OK):**

```json
{
  "success": true,
  "cart": {
    "id": "cart_550e8400",
    "items": [],
    "subtotal": 0,
    "tax_total": 0,
    "total": 0
  },
  "message": "Item removed from cart",
  "requestId": "cart_remove_1707357600000_abc123"
}
```

---

## Order Endpoints

### POST /store/checkout

Complete checkout and create order from cart.

**Request:**
- **Method:** POST
- **Content-Type:** application/json
- **Headers:**
  - `x-session-id`: Session identifier
  - `x-tenant-id`: Tenant UUID
  - `Authorization`: Bearer {token} (optional, for logged-in customers)

**Request Body:**

```json
{
  "cart_id": "cart_550e8400",
  "customer_id": "cust_123",
  "region": "port-au-prince"
}
```

**Response (201 Created):**

```json
{
  "success": true,
  "order": {
    "id": "order_550e8400",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "state": "pending_payment",
    "reference_id": "order_550e8400",
    "items": [
      {
        "product_id": "prod_123",
        "product_title": "Laptop",
        "quantity": 2,
        "unit_price": 500,
        "subtotal": 1000
      }
    ],
    "subtotal": 1000,
    "tax_total": 100,
    "total": 1100,
    "metadata": {
      "tax_rate": 0.10,
      "tax_lines": [
        {
          "code": "TCA-HT",
          "name": "Haiti TCA",
          "rate": 0.10,
          "amount": 100
        }
      ],
      "checkout_timestamp": "2026-02-08T10:00:00Z"
    },
    "created_at": "2026-02-08T10:00:00Z"
  },
  "inventory": {
    "results": [
      {
        "productId": "prod_123",
        "quantity": 2,
        "newInventory": 98,
        "success": true
      }
    ]
  },
  "timestamp": "2026-02-08T10:00:00Z",
  "requestId": "checkout_1707357600000_abc123"
}
```

**Errors:**
- `400 Bad Request` - Empty cart, missing fields
- `409 Conflict` - Insufficient inventory
- `500 Internal Server Error` - Tax calculation or order creation failed

---

### GET /store/orders

List customer's orders (requires authentication).

**Request:**
- **Method:** GET
- **Headers:**
  - `Authorization`: Bearer {token}
  - `x-tenant-id`: Tenant UUID

**Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `state` | string | - | Filter by state: draft, pending_payment, authorized, captured, fulfilled, cancelled, refunded |
| `page` | number | 1 | Page number |
| `limit` | number | 20 | Items per page (max 100) |

**Response (200 OK):**

```json
{
  "success": true,
  "orders": [
    {
      "id": "order_550e8400",
      "state": "authorized",
      "reference_id": "order_550e8400",
      "subtotal": 1000,
      "tax_total": 100,
      "total": 1100,
      "created_at": "2026-02-08T10:00:00Z",
      "updated_at": "2026-02-08T10:05:00Z"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 45,
    "pages": 3
  },
  "requestId": "orders_list_1707357600000_abc123"
}
```

---

### GET /store/orders/:id

Get order details (requires authentication).

**Request:**
- **Method:** GET
- **Path Parameters:**
  - `id` (string, required) - Order UUID

**Response (200 OK):**

```json
{
  "success": true,
  "order": {
    "id": "order_550e8400",
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000",
    "state": "authorized",
    "reference_id": "order_550e8400",
    "customer_id": "cust_123",
    "items": [
      {
        "product_id": "prod_123",
        "product_title": "Laptop",
        "quantity": 2,
        "unit_price": 500,
        "subtotal": 1000
      }
    ],
    "subtotal": 1000,
    "tax_total": 100,
    "total": 1100,
    "state_history": [
      {
        "from_state": "draft",
        "to_state": "pending_payment",
        "created_at": "2026-02-08T10:00:00Z"
      },
      {
        "from_state": "pending_payment",
        "to_state": "authorized",
        "created_at": "2026-02-08T10:05:00Z"
      }
    ],
    "created_at": "2026-02-08T10:00:00Z",
    "updated_at": "2026-02-08T10:05:00Z"
  },
  "requestId": "order_get_1707357600000_abc123"
}
```

**Errors:**
- `404 Not Found` - Order doesn't exist or access denied
- `401 Unauthorized` - Missing or invalid authentication

---

## Catalog Endpoints

### GET /store/catalog/aggregated

Optimized storefront catalog endpoint with Redis caching.

**Request:**
- **Method:** GET
- **Headers:**
  - `x-tenant-id`: Tenant UUID

**Query Parameters:**

| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `search` | string | - | Search in title/description (case-insensitive) |
| `in_stock` | boolean | false | Only products with inventory > 0 |
| `page` | number | 1 | Page number |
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
      "image_url": "https://bucket.nyc3.cdn.digitaloceanspaces.com/tenant_550e8400.../laptop.jpg",
      "images": [],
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
  "cached": true,
  "requestId": "catalog_1707357600000_abc123"
}
```

**Notes:**
- Only `status="published"` products are returned
- Results cached in Redis for 5 minutes
- `cached: true` indicates result was from Redis cache
- Search supports full-text matching

**Errors:**
- `500 Internal Server Error` - Database or search query failed

---

## Webhook Endpoints

### POST /webhooks/moncash

MonCash payment webhook handler. Receives payment status updates and transitions orders.

**Headers Required:**
- `x-moncash-signature`: HMAC-SHA256 signature for verification

**Request Body:**

```json
{
  "transactionId": "txn_550e8400",
  "referenceId": "order_550e8400",
  "status": "completed",
  "amount": 1100,
  "currency": "HTG",
  "timestamp": "2026-02-08T10:00:00Z",
  "metadata": {
    "tenant_id": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

**Response (200 OK):**

```json
{
  "success": true,
  "message": "Webhook processed successfully",
  "transactionId": "txn_550e8400",
  "action": "order_authorized",
  "tenantId": "550e8400-e29b-41d4-a716-446655440000",
  "orderStateTransitioned": true,
  "newOrderState": "authorized",
  "requestId": "webhook_1707357600000_abc123",
  "timestamp": "2026-02-08T10:00:00Z"
}
```

**Payment Status Mappings:**

| MonCash Status | Order State | Action |
|---|---|---|
| `completed`, `success` | `authorized` | Inventory decremented |
| `failed`, `declined` | `cancelled` | Order cancelled |
| `cancelled` | `cancelled` | Order cancelled |
| `expired` | `cancelled` | Order cancelled |
| `pending`, `processing` | No change | Awaiting final status |

**Errors:**
- `401 Unauthorized` - Invalid webhook signature
- `400 Bad Request` - Missing required fields
- `202 Accepted` - Webhook accepted but manual review required (tenant not found)

---

## Error Codes

| Error Code | HTTP Status | Meaning | Resolution |
|-----------|-------------|---------|-----------|
| `invalid_request` | 400 | Missing required fields | Check request body |
| `product_not_found` | 404 | Product doesn't exist | Verify product ID |
| `order_not_found` | 404 | Order doesn't exist | Verify order ID |
| `cart_not_found` | 404 | Cart doesn't exist | Create new cart |
| `insufficient_inventory` | 409 | Not enough stock | Reduce quantity or choose different product |
| `invalid_state_transition` | 400 | Order FSM transition invalid | Check current state and valid next states |
| `tenant_mismatch` | 403 | Tenant context mismatch | Verify x-tenant-id header |
| `invalid_signature` | 401 | Webhook signature invalid | Verify MONCASH_WEBHOOK_SECRET |
| `unauthorized` | 401 | Missing or invalid token | Include valid Bearer token |
| `forbidden` | 403 | Insufficient permissions | Verify user role |
| `database_error` | 500 | Database operation failed | Check logs, retry |
| `processing_error` | 500 | Server error processing request | Retry, check logs |

---

## Examples

### Example 1: Complete Checkout Flow

```bash
# Step 1: Get cart
TENANT_ID="550e8400-e29b-41d4-a716-446655440000"
SESSION_ID="session_$(date +%s)"

curl -X GET "http://localhost:7001/store/cart" \
  -H "x-session-id: $SESSION_ID" \
  -H "x-tenant-id: $TENANT_ID"

CART_ID="cart_550e8400"

# Step 2: Add item
curl -X POST "http://localhost:7001/store/cart/items" \
  -H "Content-Type: application/json" \
  -H "x-session-id: $SESSION_ID" \
  -H "x-tenant-id: $TENANT_ID" \
  -d '{
    "product_id": "prod_123",
    "quantity": 2
  }'

# Step 3: View cart with tax
curl -X GET "http://localhost:7001/store/cart" \
  -H "x-session-id: $SESSION_ID" \
  -H "x-tenant-id: $TENANT_ID"

# Response includes: items, subtotal (200), tax_total (20), total (220)

# Step 4: Complete checkout
curl -X POST "http://localhost:7001/store/checkout" \
  -H "Content-Type: application/json" \
  -H "x-session-id: $SESSION_ID" \
  -H "x-tenant-id: $TENANT_ID" \
  -d '{
    "cart_id": "'$CART_ID'"
  }'

# Response: order created in pending_payment state with reference_id

# Step 5: Send payment to MonCash
# Customer completes payment via MonCash portal

# Step 6: MonCash webhook notifies us
curl -X POST "http://localhost:7001/webhooks/moncash" \
  -H "Content-Type: application/json" \
  -H "x-moncash-signature: {signature}" \
  -d '{
    "transactionId": "txn_123",
    "referenceId": "order_550e8400",
    "status": "completed",
    "amount": 220,
    "currency": "HTG"
  }'

# Order state: pending_payment → authorized, inventory decremented
```

### Example 2: Search Catalog

```bash
# Search for laptops in stock
curl -X GET "http://localhost:7001/store/catalog/aggregated?search=laptop&in_stock=true&page=1&limit=20" \
  -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000"

# Response:
# {
#   "success": true,
#   "products": [...5 published laptops with inventory > 0...],
#   "pagination": { "page": 1, "limit": 20, "total": 5, "pages": 1 },
#   "cached": true
# }
```

### Example 3: Check Order Status

```bash
TOKEN="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."

curl -X GET "http://localhost:7001/store/orders/order_550e8400" \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000"

# Response includes:
# {
#   "state": "authorized",
#   "state_history": [
#     { "from_state": "draft", "to_state": "pending_payment", ... },
#     { "from_state": "pending_payment", "to_state": "authorized", ... }
#   ]
# }
```

### Example 4: Tax Calculation Breakdown

```bash
# Cart with 1000 HTG subtotal:
# - Subtotal: 1000 HTG
# - Tax (10% TCA): 100 HTG
# - Total: 1100 HTG

# Tax breakdown in response:
# {
#   "metadata": {
#     "tax_rate": 0.10,
#     "tax_lines": [
#       {
#         "code": "TCA-HT",
#         "name": "Haiti TCA (Taxe sur la Consommation)",
#         "rate": 0.10,
#         "amount": 100
#       }
#     ]
#   }
# }
```

---

## HTTP Status Codes

| Status | Meaning | When |
|--------|---------|------|
| `200 OK` | Successful | GET, PATCH, webhook success |
| `201 Created` | Resource created | POST /checkout success |
| `202 Accepted` | Webhook accepted for review | Webhook without tenant context |
| `400 Bad Request` | Invalid request | Missing fields, invalid data |
| `401 Unauthorized` | Invalid/missing token | No auth for protected endpoint |
| `403 Forbidden` | Access denied | Wrong tenant, no permission |
| `404 Not Found` | Resource not found | Order/product doesn't exist |
| `409 Conflict` | State conflict | Insufficient inventory |
| `500 Internal Server Error` | Server error | Database/processing error |

---

## Rate Limiting

Currently no rate limiting on Lot 6 endpoints. Future versions may implement:
- Per-merchant rate limits
- Per-IP rate limits
- Per-endpoint rate limits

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
