import { Logger } from "@medusajs/framework/types"
import { decrementInventoryWorkflow } from "../workflows/inventory/decrement-inventory"

/**
 * Order Inventory Subscriber
 *
 * Listens for order creation events and automatically decrements product inventory.
 *
 * Events:
 * - order.created - Triggered when a new order is created
 *
 * Behavior:
 * - Extracts items from order
 * - Maps items to product inventory decrements
 * - Triggers decrementInventoryWorkflow
 * - Logs success/failure
 * - Handles errors gracefully (logs but doesn't fail the order)
 *
 * Error Handling:
 * - If inventory is insufficient, order creation may fail earlier in flow
 * - If workflow fails, error is logged but order remains created
 * - Consider implementing retry logic for transient failures
 */

export const orderInventorySubscriber = async (
  data: any,
  _context: any,
  container: any
) => {
  const logger: Logger = container.resolve("logger")

  const requestId = `order_inventory_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Order Inventory] ${requestId} Order created event received: ${data.id}`)

    // Extract order details
    const order = data
    const tenantId = order.tenant_id

    if (!tenantId) {
      logger.warn(`[Order Inventory] ${requestId} Order missing tenant_id: ${order.id}`)
      return
    }

    if (!order.items || order.items.length === 0) {
      logger.debug(`[Order Inventory] ${requestId} Order has no items: ${order.id}`)
      return
    }

    // Map order items to inventory decrements
    const items = order.items.map((item: any) => ({
      productId: item.product_id,
      quantity: item.quantity,
    }))

    logger.debug(
      `[Order Inventory] ${requestId} Processing ${items.length} items for order: ${order.id}`
    )

    // Trigger decrement inventory workflow
    const result = await decrementInventoryWorkflow.run({
      input: {
        tenantId,
        items,
      },
      container,
    })

    // Check for failures
    const failures = result.result.results.filter((r: any) => !r.success)

    if (failures.length > 0) {
      logger.warn(
        `[Order Inventory] ${requestId} ${failures.length} items failed to decrement inventory`
      )

      // Log each failure
      failures.forEach((failure: any) => {
        logger.error(
          `[Order Inventory] ${requestId} Failed to decrement ${failure.productId}: ${failure.error}`
        )
      })

      // Note: We don't fail the order here - inventory may have been partially decremented
      // Consider sending alert to admin if insufficient stock was detected
    } else {
      logger.info(
        `[Order Inventory] ${requestId} Successfully decremented inventory for all items in order: ${order.id}`
      )
    }
  } catch (error: any) {
    logger.error(
      `[Order Inventory] ${requestId} Subscriber error: ${error.message}`
    )

    // Don't throw - this would fail the order creation
    // Instead, log error and send alert for admin review
    // Could implement: notify admin, alert monitoring system, etc.
  }
}

/**
 * Subscriber Registration
 *
 * This would be registered in the MedusaJS configuration.
 * Typically added to: backend/src/subscribers/index.ts or medusa-config.ts
 *
 * Example registration:
 * export const subscribers = [
 *   {
 *     event: "order.created",
 *     handler: orderInventorySubscriber
 *   }
 * ]
 */
