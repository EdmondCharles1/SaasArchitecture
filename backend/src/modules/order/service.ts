import { Logger } from "@medusajs/framework/types"
import { OrderStateMachine } from "./fsm/order-state-machine"
import { OrderState } from "./fsm/states"

/**
 * OrderService
 * Manages order operations including creation, state transitions, and queries
 *
 * Features:
 * - Create orders from carts
 * - Manage order state via FSM
 * - Track order status and history
 * - Multi-tenant isolation
 * - Support for order metadata and references
 */
export class OrderService {
  private readonly stateMachine: OrderStateMachine
  private readonly logger: Logger
  private readonly db: any

  constructor(stateMachine: OrderStateMachine, logger: Logger, db: any) {
    this.stateMachine = stateMachine
    this.logger = logger
    this.db = db
  }

  /**
   * Create order from cart
   */
  async createOrder(
    cartData: any,
    tenantId: string,
    context?: {
      customerId?: string
      reference?: string
      metadata?: any
    }
  ): Promise<{
    id: string
    tenant_id: string
    state: OrderState
    items: any[]
    subtotal: number
    tax_total: number
    total: number
    reference_id: string | null
    created_at: string
  }> {
    const requestId = `order_create_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`

    try {
      // Validate cart has items
      if (!cartData.items || cartData.items.length === 0) {
        throw new Error("Cannot create order from empty cart")
      }

      // Generate reference ID for payment integration
      const referenceId = context?.reference || `order_${Date.now()}`

      // Create order record
      const result = await this.db.query(
        `INSERT INTO "order" (
          tenant_id,
          state,
          reference_id,
          customer_id,
          email,
          items,
          subtotal,
          tax_total,
          total,
          metadata,
          created_at,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW())
         RETURNING id, tenant_id, state, created_at`,
        [
          tenantId,
          OrderState.DRAFT,
          referenceId,
          context?.customerId || null,
          null,
          JSON.stringify(cartData.items),
          cartData.subtotal,
          cartData.tax_total,
          cartData.total,
          JSON.stringify(context?.metadata || {}),
        ]
      )

      if (result.rows.length === 0) {
        throw new Error("Failed to create order")
      }

      const order = result.rows[0]

      this.logger.info(
        `[OrderService] ${requestId} Order created: ${order.id} (state: ${order.state})`
      )

      return {
        id: order.id,
        tenant_id: order.tenant_id,
        state: order.state,
        items: cartData.items,
        subtotal: cartData.subtotal,
        tax_total: cartData.tax_total,
        total: cartData.total,
        reference_id: referenceId,
        created_at: order.created_at,
      }
    } catch (error) {
      this.logger.error(
        `[OrderService] ${requestId} Error creating order: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Get order by ID
   */
  async getOrder(
    orderId: string,
    tenantId: string
  ): Promise<any> {
    try {
      const result = await this.db.query(
        `SELECT * FROM "order" WHERE id = $1 AND tenant_id = $2`,
        [orderId, tenantId]
      )

      if (result.rows.length === 0) {
        throw new Error(`Order not found: ${orderId}`)
      }

      return result.rows[0]
    } catch (error) {
      this.logger.error(
        `[OrderService] Error getting order: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Get order by reference ID
   * Used for webhook processing (e.g., MonCash payment callbacks)
   */
  async getOrderByReference(
    referenceId: string,
    tenantId: string
  ): Promise<any | null> {
    try {
      const result = await this.db.query(
        `SELECT * FROM "order" WHERE reference_id = $1 AND tenant_id = $2`,
        [referenceId, tenantId]
      )

      if (result.rows.length === 0) {
        return null
      }

      return result.rows[0]
    } catch (error) {
      this.logger.error(
        `[OrderService] Error getting order by reference: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Transition order to new state
   */
  async transitionState(
    orderId: string,
    toState: OrderState,
    tenantId: string,
    context?: {
      actor?: string
      actorType?: "system" | "user" | "webhook" | "admin"
      reason?: string
      metadata?: any
    }
  ): Promise<any> {
    try {
      // Get current state
      const currentState = await this.stateMachine.getOrderState(orderId, tenantId)

      // Perform transition
      const result = await this.stateMachine.transitionTo(
        orderId,
        currentState,
        toState,
        tenantId,
        context
      )

      if (!result.success) {
        throw new Error(result.message)
      }

      // Get updated order
      const order = await this.getOrder(orderId, tenantId)

      this.logger.info(
        `[OrderService] Order state transitioned: ${orderId} → ${toState}`
      )

      return order
    } catch (error) {
      this.logger.error(
        `[OrderService] Error transitioning order state: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * List orders for tenant with pagination
   */
  async listOrders(
    tenantId: string,
    filter?: {
      state?: OrderState
      customerId?: string
      search?: string
    },
    pagination?: {
      page?: number
      limit?: number
    }
  ): Promise<{
    orders: any[]
    total: number
    page: number
    limit: number
    pages: number
  }> {
    try {
      const page = pagination?.page || 1
      const limit = Math.min(pagination?.limit || 20, 100)
      const offset = (page - 1) * limit

      // Build query
      let whereClause = "WHERE tenant_id = $1 AND deleted_at IS NULL"
      const params: any[] = [tenantId]

      if (filter?.state) {
        whereClause += ` AND state = $${params.length + 1}`
        params.push(filter.state)
      }

      if (filter?.customerId) {
        whereClause += ` AND customer_id = $${params.length + 1}`
        params.push(filter.customerId)
      }

      if (filter?.search) {
        whereClause += ` AND (reference_id ILIKE $${params.length + 1} OR id::text ILIKE $${params.length + 1})`
        params.push(`%${filter.search}%`)
      }

      // Get total
      const countResult = await this.db.query(
        `SELECT COUNT(*) as total FROM "order" ${whereClause}`,
        params
      )
      const total = parseInt(countResult.rows[0].total)
      const pages = Math.ceil(total / limit)

      // Get orders
      const result = await this.db.query(
        `SELECT * FROM "order" ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      )

      return {
        orders: result.rows,
        total,
        page,
        limit,
        pages,
      }
    } catch (error) {
      this.logger.error(
        `[OrderService] Error listing orders: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Update order metadata
   */
  async updateMetadata(
    orderId: string,
    tenantId: string,
    metadata: any
  ): Promise<any> {
    try {
      const result = await this.db.query(
        `UPDATE "order"
         SET metadata = metadata || $1, updated_at = NOW()
         WHERE id = $2 AND tenant_id = $3
         RETURNING *`,
        [JSON.stringify(metadata), orderId, tenantId]
      )

      if (result.rows.length === 0) {
        throw new Error(`Order not found: ${orderId}`)
      }

      return result.rows[0]
    } catch (error) {
      this.logger.error(
        `[OrderService] Error updating metadata: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Cancel order
   */
  async cancelOrder(
    orderId: string,
    tenantId: string,
    reason?: string
  ): Promise<any> {
    try {
      const order = await this.getOrder(orderId, tenantId)

      // Transition to cancelled state
      return await this.transitionState(
        orderId,
        OrderState.CANCELLED,
        tenantId,
        {
          actorType: "system",
          reason: reason || "Manual cancellation",
        }
      )
    } catch (error) {
      this.logger.error(
        `[OrderService] Error cancelling order: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Get order state history
   */
  async getStateHistory(
    orderId: string,
    tenantId: string,
    limit?: number
  ): Promise<any[]> {
    return this.stateMachine.getStateHistory(orderId, tenantId, limit)
  }
}
