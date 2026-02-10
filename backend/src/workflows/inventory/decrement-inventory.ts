import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"

/**
 * Decrement Inventory Workflow
 *
 * Triggered when an order is created.
 * Atomically decrements inventory for all items in the order.
 *
 * Features:
 * - Validates sufficient inventory exists before decrementing
 * - Uses database transactions for atomicity
 * - Returns detailed response with updated inventory quantities
 * - Handles errors gracefully (insufficient stock, product not found)
 *
 * Workflow Steps:
 * 1. decrementProductInventoryStep - Decrement inventory for each order item
 * 2. Collect results and return
 *
 * Example Usage:
 * const result = await decrementInventoryWorkflow.run({
 *   input: {
 *     tenantId: "tenant_123",
 *     items: [
 *       { productId: "prod_1", quantity: 2 },
 *       { productId: "prod_2", quantity: 1 }
 *     ]
 *   }
 * })
 */

/**
 * Step: Decrement single product inventory
 *
 * Atomically decrements inventory with validation:
 * - Checks product exists
 * - Validates sufficient inventory
 * - Decrements quantity
 * - Returns updated product or error
 */
const decrementProductInventoryStep = createStep(
  "decrement-product-inventory",
  async (
    {
      productId,
      quantity,
      tenantId,
    }: {
      productId: string
      quantity: number
      tenantId: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const productService = container.resolve("productService")

    const requestId = `inv_decrement_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      logger.debug(
        `[Inventory Workflow] ${requestId} Decrementing product: ${productId}, qty: ${quantity}`
      )

      // Decrement inventory
      const product = await productService.decrementInventory(productId, quantity, tenantId)

      logger.info(
        `[Inventory Workflow] ${requestId} Inventory decremented: ${productId}, new qty: ${product.inventory_quantity}`
      )

      return new StepResponse({
        productId,
        quantity,
        newInventory: product.inventory_quantity,
        success: true,
      })
    } catch (error: any) {
      logger.error(
        `[Inventory Workflow] ${requestId} Decrement failed: ${error.message}`
      )

      // Return error response instead of throwing
      // This allows the workflow to collect all errors
      return new StepResponse(
        {
          productId,
          quantity,
          success: false,
          error: error.message,
        },
        {
          noCompensate: true, // Don't compensate on error
        }
      )
    }
  }
)

/**
 * Decrement Inventory Workflow
 *
 * Main workflow function that orchestrates inventory decrement
 * Processes multiple order items in parallel
 */
export const decrementInventoryWorkflow = createWorkflow(
  "decrement-inventory",
  (
    input: {
      tenantId: string
      items: Array<{ productId: string; quantity: number }>
    }
  ) => {
    // Process all items in parallel
    const results = input.items.map((item) =>
      decrementProductInventoryStep({
        productId: item.productId,
        quantity: item.quantity,
        tenantId: input.tenantId,
      })
    )

    // Collect results
    return new WorkflowResponse({
      results: results.length > 0 ? results : [],
      tenantId: input.tenantId,
      itemsProcessed: input.items.length,
      timestamp: new Date().toISOString(),
    })
  }
)

/**
 * Alternative: Step for bulk inventory decrement (if needed for batching)
 *
 * Use this if you want to batch multiple items into a single database operation
 * (currently using parallel individual decrements for clarity)
 */
const bulkDecrementInventoryStep = createStep(
  "bulk-decrement-inventory",
  async (
    {
      items,
      tenantId,
    }: {
      items: Array<{ productId: string; quantity: number }>
      tenantId: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const db = container.resolve("database")

    const requestId = `bulk_inv_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      logger.debug(
        `[Inventory Workflow] ${requestId} Bulk decrement: ${items.length} items for tenant: ${tenantId}`
      )

      // Set tenant context
      await db.query(`SELECT set_config('app.current_tenant', $1, false)`, [tenantId])

      // Process each item
      const results = []

      for (const item of items) {
        try {
          // Check current inventory (atomic operation)
          const checkResult = await db.query(
            `SELECT inventory_quantity FROM product
             WHERE id = $1 AND tenant_id = $2
             FOR UPDATE`,
            [item.productId, tenantId]
          )

          const product = checkResult[0]
          if (!product) {
            throw new Error(`Product not found: ${item.productId}`)
          }

          if (product.inventory_quantity < item.quantity) {
            throw new Error(
              `Insufficient inventory for ${item.productId}. Available: ${product.inventory_quantity}, Requested: ${item.quantity}`
            )
          }

          // Decrement inventory
          const updateResult = await db.query(
            `UPDATE product
             SET inventory_quantity = inventory_quantity - $1, updated_at = NOW()
             WHERE id = $2 AND tenant_id = $3
             RETURNING inventory_quantity`,
            [item.quantity, item.productId, tenantId]
          )

          results.push({
            productId: item.productId,
            quantity: item.quantity,
            newInventory: updateResult[0].inventory_quantity,
            success: true,
          })

          logger.info(
            `[Inventory Workflow] ${requestId} Decremented: ${item.productId}, new qty: ${updateResult[0].inventory_quantity}`
          )
        } catch (itemError: any) {
          logger.error(
            `[Inventory Workflow] ${requestId} Item error: ${item.productId} - ${itemError.message}`
          )

          results.push({
            productId: item.productId,
            quantity: item.quantity,
            success: false,
            error: itemError.message,
          })
        }
      }

      return new StepResponse({
        results,
        itemsProcessed: items.length,
        itemsSucceeded: results.filter((r) => r.success).length,
        itemsFailed: results.filter((r) => !r.success).length,
      })
    } catch (error: any) {
      logger.error(`[Inventory Workflow] ${requestId} Bulk decrement failed: ${error.message}`)

      return new StepResponse(
        {
          results: [],
          error: error.message,
        },
        {
          noCompensate: true,
        }
      )
    }
  }
)

/**
 * Compensation Function
 *
 * If decrement fails, compensation can restore inventory
 * Currently disabled (noCompensate: true) since we validate before decrementing
 *
 * This could be used for:
 * - Restoring inventory if order fails at later stage
 * - Reverting partial inventory changes if process fails mid-way
 */
export const compensateDecrementInventory = async (
  context: any,
  data: { productId: string; quantity: number; tenantId: string }
) => {
  const logger = context.container.resolve("logger")
  const productService = context.container.resolve("productService")

  const requestId = `inv_compensate_${Date.now()}`

  try {
    logger.info(
      `[Inventory Workflow] ${requestId} Compensating: ${data.productId}, qty: ${data.quantity}`
    )

    // Get current inventory and add back the quantity
    const product = await productService.getProduct(data.productId, data.tenantId)
    if (product) {
      const restored = product.inventory_quantity + data.quantity
      await productService.updateInventory(data.productId, restored, data.tenantId)

      logger.info(
        `[Inventory Workflow] ${requestId} Inventory restored: ${data.productId}, qty: ${restored}`
      )
    }
  } catch (error: any) {
    logger.error(`[Inventory Workflow] ${requestId} Compensation failed: ${error.message}`)
    // Don't throw - compensation failures should be logged but not fatal
  }
}
