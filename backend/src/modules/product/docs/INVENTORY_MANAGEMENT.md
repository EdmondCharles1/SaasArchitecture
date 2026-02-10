# Inventory Management Guide

**Version:** 1.0.0
**Last Updated:** 2026-02-08

---

## Overview

Inventory management tracks product stock levels and ensures:
- Stock decrements automatically when orders are created
- Prevents overselling (can't order more than available)
- Multi-tenant isolation (each store has separate inventory)
- Atomic operations prevent race conditions
- Full audit trail of inventory changes

---

## Inventory Quantities

### Setting Initial Inventory

When creating a product:

```bash
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -F "title=Laptop" \
  -F "inventory_quantity=100"

# Product created with inventory_quantity=100
```

### Default Inventory

If not specified, inventory defaults to 0:

```bash
curl -X POST http://localhost:7001/admin/products \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -F "title=Product"

# Defaults to: inventory_quantity=0
```

---

## Inventory Operations

### 1. View Current Inventory

Get product details to check inventory:

```bash
curl -X GET http://localhost:7001/admin/products/prod_123 \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"

# Response includes:
# {
#   "product": {
#     "id": "prod_123",
#     "title": "Laptop",
#     "inventory_quantity": 100,  # ← Current stock
#     ...
#   }
# }
```

### 2. Manually Update Inventory

Set inventory to an absolute value (manager adjustment):

```bash
# Set inventory to 50 (replaces current value)
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"quantity": 50}'

# Response:
# {
#   "product": {
#     "inventory_quantity": 50
#   }
# }
```

**Common Scenarios:**

```bash
# Stock take - reset to actual count
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -d '{"quantity": 47}'

# Clear stock (end of season)
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -d '{"quantity": 0}'

# Receive shipment (add to existing)
# First get current: 20
# Add 30: 20 + 30 = 50
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -d '{"quantity": 50}'
```

### 3. Automatic Decrement on Order

When a customer creates an order, inventory **automatically decrements**:

```
Order Creation Flow:
├── Create order with items
├── Trigger decrementInventoryWorkflow
│   ├── For each item:
│   │   ├── Lock product row (SELECT FOR UPDATE)
│   │   ├── Check: inventory >= quantity
│   │   ├── Update: inventory -= quantity
│   │   └── Return: new inventory quantity
│   └── Log inventory changes
└── Complete order
```

**Example:**

```
Initial state: Product A has inventory_quantity = 100

Customer Order #1:
├── Items: [Product A × 5]
├── Action: Decrement by 5
└── Result: inventory_quantity = 95

Customer Order #2:
├── Items: [Product A × 3]
├── Action: Decrement by 3
└── Result: inventory_quantity = 92

Customer Order #3 (Oversell attempt):
├── Items: [Product A × 100]
├── Action: Check fails (92 < 100)
└── Result: Order fails with "Insufficient inventory" error
```

---

## Inventory Constraints

### Minimum Inventory

Inventory cannot go negative (database constraint):

```sql
ALTER TABLE product
  ADD CONSTRAINT inventory_non_negative
  CHECK (inventory_quantity >= 0);
```

**Attempts to go negative are blocked at:**

1. **Database Level** - CHECK constraint
2. **Service Level** - decrementInventory() validation
3. **API Level** - PATCH request validation

### Maximum Inventory

No hard maximum, but practically limited by:
- Integer type max value (2^31 - 1 = 2,147,483,647)
- Storage capacity in DigitalOcean/warehouse

### Inventory Validation

All operations validate:

```typescript
// Cannot set negative
if (quantity < 0) {
  throw new Error("Quantity cannot be negative")
}

// Cannot decrement below zero
if (currentInventory < decrementAmount) {
  throw new Error("Insufficient inventory")
}

// Must be integer
if (!Number.isInteger(quantity)) {
  throw new Error("Quantity must be an integer")
}
```

---

## Inventory Workflow

### Workflow Steps

The decrement inventory workflow handles order item inventory changes:

```typescript
decrementInventoryWorkflow({
  input: {
    tenantId: "tenant_123",
    items: [
      { productId: "prod_1", quantity: 2 },  // Item 1: 2 units
      { productId: "prod_2", quantity: 1 }   // Item 2: 1 unit
    ]
  }
})
```

**Processing:**

1. **Parallel Processing** - Each item's inventory decremented in parallel
2. **Atomic Operations** - Each decrement is atomic (transaction)
3. **Validation** - Check sufficient inventory before decrementing
4. **Locking** - SELECT FOR UPDATE prevents race conditions
5. **Rollback** - If any item fails, that item's change is rolled back

### Workflow Response

```json
{
  "results": [
    {
      "productId": "prod_1",
      "quantity": 2,
      "newInventory": 98,
      "success": true
    },
    {
      "productId": "prod_2",
      "quantity": 1,
      "newInventory": 49,
      "success": true
    }
  ],
  "itemsProcessed": 2,
  "timestamp": "2026-02-08T10:30:00Z"
}
```

---

## Concurrency & Race Conditions

### Problem: Overselling

Without proper locking, concurrent orders can cause overselling:

```
Timeline (BAD - without locking):
├── 14:00:00 Order #1 checks inventory: 100
├── 14:00:01 Order #2 checks inventory: 100
├── 14:00:02 Order #1 decrements: 100 - 50 = 50
├── 14:00:03 Order #2 decrements: 100 - 60 = 40 ← WRONG!
│            Should be: 50 - 60 = ERROR
└── Result: Oversold by 10 units!
```

### Solution: SELECT FOR UPDATE Lock

Inventory decrement uses database-level locking:

```sql
-- Lock the product row, preventing concurrent updates
SELECT inventory_quantity FROM product
WHERE id = 'prod_123'
FOR UPDATE;

-- Check passes: 100 >= 50
-- Decrement: UPDATE product SET inventory_quantity = 50

-- Order #2 waits for lock to release
-- Then checks: 50 < 60 → FAILS
-- Error: "Insufficient inventory"
```

### Timeline (GOOD - with locking):

```
Timeline (GOOD - with SELECT FOR UPDATE):
├── 14:00:00 Order #1 acquires lock on Product
├── 14:00:01 Order #2 waits for lock...
├── 14:00:02 Order #1 checks: 100 >= 50? YES
├── 14:00:03 Order #1 decrements: 100 - 50 = 50
├── 14:00:04 Order #1 commits, releases lock
├── 14:00:05 Order #2 acquires lock
├── 14:00:06 Order #2 checks: 50 >= 60? NO
└── 14:00:07 Order #2 fails: "Insufficient inventory"
```

---

## Multi-Tenant Inventory Isolation

Each tenant's inventory is completely isolated:

### Example: Different Stores, Same Product

```
Product: "Laptop" exists on both stores:

Store A (tenant_123):
├── Laptop inventory_quantity = 100
└── Location: tenant_123/products/laptop

Store B (tenant_456):
├── Laptop inventory_quantity = 50
└── Location: tenant_456/products/laptop

Order on Store A decrements Store A's inventory ONLY
Order on Store B decrements Store B's inventory ONLY
```

### Isolation Implementation

1. **Tenant Context** - Set before all database operations
2. **RLS Policy** - Database automatically filters by tenant_id
3. **Query Filtering** - WHERE clause includes `tenant_id = current_app_tenant()`

```typescript
// Decrement for Store A
await decrementInventory({
  productId: "prod_laptop",
  quantity: 1,
  tenantId: "tenant_123"  // ← Only affects Store A
})

// Decrement for Store B
await decrementInventory({
  productId: "prod_laptop",
  quantity: 1,
  tenantId: "tenant_456"  // ← Only affects Store B
})

// Store A: 100 - 1 = 99
// Store B: 50 - 1 = 49
```

---

## Inventory Tracking & Audit

### Change Log

All inventory changes should be logged for audit trail:

```typescript
// Manual update
// Log: "Admin set inventory to 50"

// Order decrement
// Log: "Order #ORD123 decremented by 2"

// Restock
// Log: "Warehouse received shipment, inventory += 100"
```

### Query Audit Trail

To track inventory changes:

```sql
-- View product with timestamps
SELECT id, title, inventory_quantity, updated_at
FROM product
WHERE id = 'prod_123'
ORDER BY updated_at DESC;

-- View order impacts
SELECT order_id, product_id, quantity, created_at
FROM order_item
WHERE product_id = 'prod_123'
ORDER BY created_at DESC;
```

---

## Handling Insufficient Stock

### Scenario 1: Insufficient Stock Error

When customer orders more than available:

```bash
# Current inventory: 5 units
# Customer orders: 10 units

Order fails with:
{
  "error": "inventory_insufficient",
  "message": "Insufficient inventory for product. Available: 5, Requested: 10"
}
```

### Scenario 2: Backorder (Future Feature)

Currently not implemented, but can be added:

```
Option 1: Reject order
├── Customer must reorder with lower quantity
└── No backorder queue

Option 2: Backorder queue
├── Create order with status="backorder"
├── Await stock
└── Ship when available (future enhancement)

Option 3: Partial fulfillment
├── Ship available amount (5 units)
├── Create second order for remainder (5 units)
└── Requires separate payment/handling
```

---

## Low Stock Alerts

### Implementation (Future)

Monitor inventory levels and alert merchants:

```typescript
// Monitor low stock
const ALERT_THRESHOLD = 10

if (product.inventory_quantity < ALERT_THRESHOLD) {
  // Send alert to merchant
  sendEmail(merchant, {
    subject: `Low stock alert: ${product.title}`,
    body: `Only ${product.inventory_quantity} units left`
  })
}
```

### Webhook Notification

```javascript
// POST to merchant webhook
{
  "event": "inventory.low",
  "product_id": "prod_123",
  "title": "Laptop",
  "quantity": 8,
  "threshold": 10,
  "timestamp": "2026-02-08T10:30:00Z"
}
```

---

## Inventory Adjustments

### Common Reasons for Adjustment

| Reason | Action | Example |
|--------|--------|---------|
| Stock count discrepancy | Adjust to actual | Counted 95, had 100 → set to 95 |
| Damaged merchandise | Decrease | Drop damaged unit → -1 |
| Restocking | Increase | Received shipment → +50 |
| Correction error | Correct | Entered 150 by mistake → set to 100 |
| Return from customer | Increase | Customer returned product → +1 |
| Inventory write-off | Decrease | Expired/unusable → -20 |

### Adjustment Process

```bash
# 1. Get current inventory
curl -X GET http://localhost:7001/admin/products/prod_123 \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID"
# Result: inventory_quantity = 95

# 2. Calculate new value
# Current: 95
# Reason: Received shipment of 30 units
# New: 95 + 30 = 125

# 3. Update inventory
curl -X PATCH http://localhost:7001/admin/products/prod_123/inventory \
  -H "Authorization: Bearer $TOKEN" \
  -H "x-tenant-id: $TENANT_ID" \
  -H "Content-Type: application/json" \
  -d '{"quantity": 125}'

# Result: inventory_quantity = 125
```

---

## Performance Considerations

### Database Indexes

Optimize inventory lookups:

```sql
-- Fast queries for published products with inventory
CREATE INDEX idx_product_tenant_inventory
  ON product(tenant_id, inventory_quantity)
  WHERE status = 'published';

-- Fast queries for storefront (in-stock filter)
CREATE INDEX idx_product_tenant_status_inventory
  ON product(tenant_id, status, inventory_quantity)
  WHERE deleted_at IS NULL;
```

### Query Performance

List published products with inventory > 0:

```bash
# Efficient - uses index
curl -X GET "http://localhost:7001/store/products?in_stock=true" \
  -H "x-tenant-id: $TENANT_ID"

# Returns ~50ms response time (with index)
```

---

## Troubleshooting

### Issue: Inventory decrements not working

**Cause:** Order subscriber not registered
**Solution:**
1. Verify subscriber is registered in medusa-config.ts
2. Check logs for "Order Inventory" messages
3. Verify order has items with product_id

### Issue: Overselling still occurring

**Cause:** SELECT FOR UPDATE lock not being used
**Solution:**
1. Verify ProductService.decrementInventory() uses database lock
2. Check database connection is working
3. Look for transaction rollback logs

### Issue: Inventory shows wrong number

**Cause:** Concurrent updates or lost decrement
**Solution:**
1. Manual inventory adjustment to correct value
2. Review order logs for decrement failures
3. Check database transaction log

---

## Best Practices

✅ **DO:**
- Always check inventory before accepting order
- Use automatic decrement workflow for orders
- Set up low-stock alerts
- Perform regular inventory audits
- Log all manual adjustments
- Use atomic operations (decrement workflow)

❌ **DON'T:**
- Manually decrement inventory in code (use workflow)
- Allow negative inventory (database prevents this)
- Skip inventory check before fulfillment
- Use non-atomic updates
- Forget to log adjustments
- Oversell due to race conditions (locking prevents this)

---

## Future Enhancements

Planned inventory features:

1. **Inventory Forecast** - Predict stock needs based on sales trends
2. **Automatic Reorder** - Auto-trigger purchase orders when low
3. **Multiple Warehouses** - Track inventory across locations
4. **Backorder Queue** - Queue orders when stock unavailable
5. **Inventory History** - Full audit trail with timestamps
6. **Low Stock Webhooks** - Alert external systems
7. **Bulk Adjustments** - Update multiple products at once
8. **Stock Aging** - Track product age, auto-archive old stock

---

## Support

For inventory issues:
1. Check this guide's troubleshooting section
2. Review SETUP_GUIDE.md for environment setup
3. Check API_REFERENCE.md for endpoint details
4. Review order logs for decrement attempts
5. Contact support with error messages and requestId
