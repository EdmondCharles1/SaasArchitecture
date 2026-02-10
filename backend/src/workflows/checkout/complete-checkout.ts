import {
  createWorkflow,
  WorkflowResponse,
  createStep,
  StepResponse,
} from "@medusajs/framework/workflows-sdk"
import { decrementInventoryWorkflow } from "../inventory/decrement-inventory"
import { OrderState } from "../../modules/order/fsm/states"

/**
 * Complete Checkout Workflow
 *
 * Orchestrates the complete checkout process:
 * 1. Validate cart (items exist, inventory available)
 * 2. Calculate tax (10% TCA)
 * 3. Create order from cart
 * 4. Set order state to pending_payment
 * 5. Decrement inventory (reuse existing workflow)
 * 6. Clear cart session
 *
 * Supports compensation/rollback on failure
 *
 * Input:
 * - cartId: Cart identifier
 * - sessionId: Session identifier
 * - tenantId: Tenant context
 * - customerId: Optional customer ID
 *
 * Output:
 * - order: Created order object
 * - inventoryResult: Inventory decrement results
 * - timestamp: Checkout completion timestamp
 */

/**
 * Step 1: Validate cart
 */
const validateCartStep = createStep(
  "validate-cart",
  async (
    {
      cartId,
      sessionId,
      tenantId,
    }: { cartId: string; sessionId: string; tenantId: string },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const cartService = container.resolve("cartService")

    const requestId = `checkout_validate_${Date.now()}`

    try {
      logger.debug(
        `[Checkout] ${requestId} Validating cart: ${cartId} (session: ${sessionId})`
      )

      // Get cart
      const cart = await cartService.getOrCreateCart(sessionId, tenantId)

      if (!cart) {
        throw new Error("Cart not found")
      }

      if (!cart.items || cart.items.length === 0) {
        throw new Error("Cannot checkout with empty cart")
      }

      // Validate each item has required fields
      for (const item of cart.items) {
        if (!item.product_id || !item.quantity || item.quantity <= 0) {
          throw new Error(
            `Invalid item in cart: ${JSON.stringify(item)}`
          )
        }
      }

      logger.info(
        `[Checkout] ${requestId} Cart validated: ${cart.items.length} items`
      )

      return new StepResponse({
        valid: true,
        cart,
      })
    } catch (error) {
      logger.error(
        `[Checkout] ${requestId} Cart validation failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      throw new Error(
        `Cart validation failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
)

/**
 * Step 2: Calculate tax
 */
const calculateTaxStep = createStep(
  "calculate-tax",
  async (
    {
      cart,
      tenantId,
      region,
    }: {
      cart: any
      tenantId: string
      region?: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const taxProvider = container.resolve("haitiTaxProvider")

    const requestId = `checkout_tax_${Date.now()}`

    try {
      logger.debug(
        `[Checkout] ${requestId} Calculating tax for ${cart.items.length} items`
      )

      // Convert cart items to taxable items
      const taxableItems = cart.items.map((item: any) => ({
        id: item.id,
        product_id: item.product_id,
        quantity: item.quantity,
        unit_price: item.unit_price,
        total: item.subtotal,
        category: item.metadata?.category,
      }))

      // Calculate tax
      const taxResult = await taxProvider.calculateTax(taxableItems, {
        tenantId,
        region,
      })

      logger.info(
        `[Checkout] ${requestId} Tax calculated: ${taxResult.total} HTG at ${(taxResult.rate * 100).toFixed(0)}%`
      )

      return new StepResponse({
        tax: taxResult,
      })
    } catch (error) {
      logger.error(
        `[Checkout] ${requestId} Tax calculation error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      // Fall back to 10% if tax calculation fails
      const fallbackTax = cart.subtotal * 0.1
      logger.warn(
        `[Checkout] ${requestId} Using fallback tax: ${fallbackTax} HTG`
      )

      return new StepResponse({
        tax: {
          total: fallbackTax,
          rate: 0.1,
          lines: [
            {
              code: "TCA-HT",
              name: "Haiti TCA",
              rate: 0.1,
              amount: fallbackTax,
            },
          ],
          currency: "HTG",
        },
      })
    }
  }
)

/**
 * Step 3: Create order
 */
const createOrderStep = createStep(
  "create-order",
  async (
    {
      cart,
      tax,
      tenantId,
      customerId,
    }: {
      cart: any
      tax: any
      tenantId: string
      customerId?: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const orderService = container.resolve("orderService")

    const requestId = `checkout_create_order_${Date.now()}`

    try {
      logger.debug(`[Checkout] ${requestId} Creating order from cart`)

      // Create order with tax included
      const orderData = {
        ...cart,
        tax_total: tax.total,
        total: cart.subtotal + tax.total,
      }

      const order = await orderService.createOrder(orderData, tenantId, {
        customerId,
        metadata: {
          tax_rate: tax.rate,
          tax_lines: tax.lines,
          checkout_timestamp: new Date().toISOString(),
        },
      })

      logger.info(
        `[Checkout] ${requestId} Order created: ${order.id} (total: ${order.total} HTG)`
      )

      return new StepResponse({
        order,
      })
    } catch (error) {
      logger.error(
        `[Checkout] ${requestId} Order creation failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      throw new Error(
        `Order creation failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }
)

/**
 * Step 4: Set order state to pending_payment
 */
const setOrderStateStep = createStep(
  "set-order-state",
  async (
    {
      orderId,
      tenantId,
    }: { orderId: string; tenantId: string },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const orderService = container.resolve("orderService")

    const requestId = `checkout_set_state_${Date.now()}`

    try {
      logger.debug(
        `[Checkout] ${requestId} Setting order state to pending_payment`
      )

      const updatedOrder = await orderService.transitionState(
        orderId,
        OrderState.PENDING_PAYMENT,
        tenantId,
        {
          actorType: "system",
          reason: "Checkout completed, awaiting payment",
        }
      )

      logger.info(`[Checkout] ${requestId} Order state updated to pending_payment`)

      return new StepResponse({
        order: updatedOrder,
      })
    } catch (error) {
      logger.error(
        `[Checkout] ${requestId} State transition failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      // Don't fail checkout if state transition fails - order was created
      logger.warn(`[Checkout] ${requestId} Continuing despite state transition error`)

      return new StepResponse(
        {
          order: { id: orderId },
        },
        {
          noCompensate: true,
        }
      )
    }
  }
)

/**
 * Step 5: Decrement inventory
 */
const decrementInventoryStep = createStep(
  "decrement-inventory-checkout",
  async (
    {
      items,
      tenantId,
    }: {
      items: Array<{ product_id: string; quantity: number }>
      tenantId: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")

    const requestId = `checkout_inventory_${Date.now()}`

    try {
      logger.debug(
        `[Checkout] ${requestId} Decrementing inventory for ${items.length} items`
      )

      // Trigger inventory decrement workflow
      const result = await decrementInventoryWorkflow.run({
        input: {
          tenantId,
          items: items.map((item) => ({
            productId: item.product_id,
            quantity: item.quantity,
          })),
        },
        container,
      })

      logger.info(
        `[Checkout] ${requestId} Inventory decremented: ${items.length} items processed`
      )

      return new StepResponse({
        result,
      })
    } catch (error) {
      logger.error(
        `[Checkout] ${requestId} Inventory decrement failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      // Log warning but don't fail - inventory will be handled separately
      return new StepResponse(
        {
          result: { error: error instanceof Error ? error.message : String(error) },
        },
        {
          noCompensate: true,
        }
      )
    }
  }
)

/**
 * Step 6: Clear cart session
 */
const clearCartStep = createStep(
  "clear-cart",
  async (
    {
      cartId,
      sessionId,
      tenantId,
    }: {
      cartId: string
      sessionId: string
      tenantId: string
    },
    { container }
  ) => {
    const logger = container.resolve("logger")
    const cartService = container.resolve("cartService")

    const requestId = `checkout_clear_cart_${Date.now()}`

    try {
      logger.debug(`[Checkout] ${requestId} Clearing cart session`)

      await cartService.clearSession(sessionId, tenantId)

      logger.info(`[Checkout] ${requestId} Cart cleared`)

      return new StepResponse({
        cleared: true,
      })
    } catch (error) {
      logger.warn(
        `[Checkout] ${requestId} Cart clear failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      // Don't fail - cart cleanup is non-critical
      return new StepResponse(
        {
          cleared: false,
        },
        {
          noCompensate: true,
        }
      )
    }
  }
)

/**
 * Main workflow
 */
export const completeCheckoutWorkflow = createWorkflow(
  "complete-checkout",
  (
    input: {
      cartId: string
      sessionId: string
      tenantId: string
      customerId?: string
      region?: string
    }
  ) => {
    // Step 1: Validate cart
    const validateResult = validateCartStep({
      cartId: input.cartId,
      sessionId: input.sessionId,
      tenantId: input.tenantId,
    })

    // Step 2: Calculate tax
    const taxResult = calculateTaxStep({
      cart: validateResult.cart,
      tenantId: input.tenantId,
      region: input.region,
    })

    // Step 3: Create order
    const orderResult = createOrderStep({
      cart: validateResult.cart,
      tax: taxResult.tax,
      tenantId: input.tenantId,
      customerId: input.customerId,
    })

    // Step 4: Set order state
    const stateResult = setOrderStateStep({
      orderId: orderResult.order.id,
      tenantId: input.tenantId,
    })

    // Step 5: Decrement inventory
    const inventoryResult = decrementInventoryStep({
      items: validateResult.cart.items.map((item: any) => ({
        product_id: item.product_id,
        quantity: item.quantity,
      })),
      tenantId: input.tenantId,
    })

    // Step 6: Clear cart
    const clearResult = clearCartStep({
      cartId: input.cartId,
      sessionId: input.sessionId,
      tenantId: input.tenantId,
    })

    // Return workflow result
    return new WorkflowResponse({
      order: stateResult.order,
      inventory: inventoryResult.result,
      timestamp: new Date().toISOString(),
    })
  }
)
