import { Logger } from "@medusajs/framework/types"
import {
  OrderState,
  VALID_TRANSITIONS,
  STATE_METADATA,
  isValidTransition,
  isTerminalState,
} from "./states"

/**
 * OrderStateMachine
 * Manages order state transitions with validation and audit trail
 *
 * Features:
 * - Validates transitions according to FSM rules
 * - Records state changes in audit trail
 * - Emits events for state transitions
 * - Prevents invalid state transitions
 * - Supports multiple actors (user, system, webhook)
 */
export class OrderStateMachine {
  private readonly logger: Logger
  private readonly db: any

  constructor(logger: Logger, db: any) {
    this.logger = logger
    this.db = db
  }

  /**
   * Transition order to a new state
   * Validates transition, records history, and emits event
   */
  async transitionTo(
    orderId: string,
    fromState: OrderState,
    toState: OrderState,
    tenantId: string,
    context?: {
      actor?: string
      actorType?: "system" | "user" | "webhook" | "admin"
      reason?: string
      metadata?: any
    }
  ): Promise<{
    success: boolean
    orderId: string
    fromState: OrderState
    toState: OrderState
    timestamp: string
    message: string
  }> {
    const requestId = `state_transition_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`

    try {
      // Validate transition is allowed
      if (!isValidTransition(fromState, toState)) {
        const validStates = VALID_TRANSITIONS[fromState]
        const error = `Invalid state transition from ${fromState} to ${toState}. Valid states: ${validStates.join(
          ", "
        )}`
        this.logger.warn(`[OrderStateMachine] ${requestId} ${error}`)
        throw new Error(error)
      }

      // Update order state in database
      const updateResult = await this.db.query(
        `UPDATE "order" SET state = $1, updated_at = NOW() WHERE id = $2 AND tenant_id = $3 RETURNING id, state`,
        [toState, orderId, tenantId]
      )

      if (updateResult.rows.length === 0) {
        throw new Error(`Order not found: ${orderId}`)
      }

      // Record state transition in history
      await this.recordStateChange(
        orderId,
        fromState,
        toState,
        tenantId,
        context
      )

      this.logger.info(
        `[OrderStateMachine] ${requestId} Order ${orderId} transitioned: ${fromState} → ${toState}`
      )

      return {
        success: true,
        orderId,
        fromState,
        toState,
        timestamp: new Date().toISOString(),
        message: `Order transitioned to ${STATE_METADATA[toState].label}`,
      }
    } catch (error) {
      this.logger.error(
        `[OrderStateMachine] ${requestId} Transition error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Record state change in audit trail
   */
  private async recordStateChange(
    orderId: string,
    fromState: OrderState,
    toState: OrderState,
    tenantId: string,
    context?: {
      actor?: string
      actorType?: "system" | "user" | "webhook" | "admin"
      reason?: string
      metadata?: any
    }
  ): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO order_state_history
         (tenant_id, order_id, from_state, to_state, transition_data, actor_id, actor_type, transition_reason, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [
          tenantId,
          orderId,
          fromState,
          toState,
          JSON.stringify(context?.metadata || {}),
          context?.actor || null,
          context?.actorType || "system",
          context?.reason || null,
        ]
      )

      this.logger.debug(
        `[OrderStateMachine] Recorded state change: ${orderId} ${fromState} → ${toState}`
      )
    } catch (error) {
      this.logger.warn(
        `[OrderStateMachine] Failed to record state change: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Don't throw - state change should succeed even if audit fails
    }
  }

  /**
   * Get current order state
   */
  async getOrderState(orderId: string, tenantId: string): Promise<OrderState> {
    try {
      const result = await this.db.query(
        `SELECT state FROM "order" WHERE id = $1 AND tenant_id = $2`,
        [orderId, tenantId]
      )

      if (result.rows.length === 0) {
        throw new Error(`Order not found: ${orderId}`)
      }

      return result.rows[0].state as OrderState
    } catch (error) {
      this.logger.error(
        `[OrderStateMachine] Failed to get order state: ${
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
    limit: number = 50
  ): Promise<
    Array<{
      id: string
      from_state: OrderState
      to_state: OrderState
      actor_type: string
      reason: string | null
      created_at: string
    }>
  > {
    try {
      const result = await this.db.query(
        `SELECT id, from_state, to_state, actor_type, transition_reason, created_at
         FROM order_state_history
         WHERE order_id = $1 AND tenant_id = $2
         ORDER BY created_at DESC
         LIMIT $3`,
        [orderId, tenantId, limit]
      )

      return result.rows
    } catch (error) {
      this.logger.error(
        `[OrderStateMachine] Failed to get state history: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Check if order can be refunded
   */
  async canRefund(orderId: string, tenantId: string): Promise<boolean> {
    try {
      const state = await this.getOrderState(orderId, tenantId)
      return STATE_METADATA[state].allowsRefund
    } catch (error) {
      return false
    }
  }

  /**
   * Check if order is in terminal state
   */
  async isTerminal(orderId: string, tenantId: string): Promise<boolean> {
    try {
      const state = await this.getOrderState(orderId, tenantId)
      return isTerminalState(state)
    } catch (error) {
      return true // Assume terminal on error to prevent further changes
    }
  }

  /**
   * Get state metadata
   */
  getStateInfo(state: OrderState) {
    return STATE_METADATA[state]
  }

  /**
   * Get all valid next states from current order
   */
  async getValidNextStates(orderId: string, tenantId: string): Promise<OrderState[]> {
    try {
      const state = await this.getOrderState(orderId, tenantId)
      return VALID_TRANSITIONS[state]
    } catch (error) {
      this.logger.debug(
        `[OrderStateMachine] Failed to get valid next states: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return []
    }
  }
}

/**
 * Create OrderStateMachine instance
 */
export function createOrderStateMachine(
  logger: Logger,
  db: any
): OrderStateMachine {
  return new OrderStateMachine(logger, db)
}
