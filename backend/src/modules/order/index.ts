import { Module } from "@medusajs/framework/utils"
import { OrderService } from "./service"
import { createOrderStateMachine, OrderStateMachine } from "./fsm/order-state-machine"

/**
 * Order Module
 * Manages order operations with FSM-driven state machine
 *
 * Services:
 * - orderService: OrderService for order operations
 * - orderStateMachine: OrderStateMachine for state management
 *
 * Features:
 * - Create orders from carts
 * - FSM-based order state transitions
 * - Complete audit trail of state changes
 * - Multi-tenant isolation with RLS
 * - Support for order metadata and references
 */

export default Module(
  "order",
  {
    service: OrderService,
  },
  {
    loaders: [
      async (container) => {
        const logger = container.resolve("logger")
        const db = container.resolve("database")

        // Create order state machine
        const stateMachine = createOrderStateMachine(logger, db)

        // Register in container for dependency injection
        container.register("orderStateMachine", stateMachine)

        logger.info("[Order Module] Order service with FSM initialized successfully")
      },
    ],
  }
)

export { OrderService } from "./service"
export { OrderStateMachine } from "./fsm/order-state-machine"
export { OrderState } from "./fsm/states"
