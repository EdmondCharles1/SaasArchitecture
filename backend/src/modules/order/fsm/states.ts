/**
 * Order State Machine - State Definitions
 *
 * Defines all possible states and valid transitions in the order lifecycle
 */

/**
 * OrderState enum
 * Represents all possible states an order can be in
 */
export enum OrderState {
  /**
   * Draft: Order created from cart, awaiting payment
   * No inventory decremented yet
   */
  DRAFT = "draft",

  /**
   * PendingPayment: Order submitted for payment, awaiting payment provider response
   * Inventory reserved but not decremented
   */
  PENDING_PAYMENT = "pending_payment",

  /**
   * Authorized: Payment authorized but not yet captured
   * Inventory should be decremented at this point
   */
  AUTHORIZED = "authorized",

  /**
   * Captured: Payment fully captured and settled
   * Money received, can proceed to fulfillment
   */
  CAPTURED = "captured",

  /**
   * Fulfilled: Order shipped and delivered to customer
   * Terminal state (can only be refunded from here)
   */
  FULFILLED = "fulfilled",

  /**
   * Cancelled: Order cancelled before payment completion
   * Inventory restored, no payment collected
   */
  CANCELLED = "cancelled",

  /**
   * Refunded: Order refunded after payment capture
   * Inventory restored, payment reversed
   */
  REFUNDED = "refunded",
}

/**
 * Valid state transitions
 * Maps each state to the states it can transition to
 */
export const VALID_TRANSITIONS: Record<OrderState, OrderState[]> = {
  [OrderState.DRAFT]: [OrderState.PENDING_PAYMENT, OrderState.CANCELLED],

  [OrderState.PENDING_PAYMENT]: [OrderState.AUTHORIZED, OrderState.CANCELLED],

  [OrderState.AUTHORIZED]: [OrderState.CAPTURED, OrderState.CANCELLED],

  [OrderState.CAPTURED]: [OrderState.FULFILLED, OrderState.REFUNDED],

  [OrderState.FULFILLED]: [OrderState.REFUNDED],

  [OrderState.CANCELLED]: [], // Terminal state

  [OrderState.REFUNDED]: [], // Terminal state
}

/**
 * State metadata
 * Additional information about each state
 */
export const STATE_METADATA: Record<
  OrderState,
  {
    label: string
    description: string
    isTerminal: boolean
    allowsRefund: boolean
    requiresPayment: boolean
    allowsInventoryDecrement: boolean
  }
> = {
  [OrderState.DRAFT]: {
    label: "Draft",
    description: "Order created, awaiting payment submission",
    isTerminal: false,
    allowsRefund: false,
    requiresPayment: false,
    allowsInventoryDecrement: false,
  },

  [OrderState.PENDING_PAYMENT]: {
    label: "Pending Payment",
    description: "Awaiting payment provider response",
    isTerminal: false,
    allowsRefund: false,
    requiresPayment: true,
    allowsInventoryDecrement: false,
  },

  [OrderState.AUTHORIZED]: {
    label: "Authorized",
    description: "Payment authorized, ready for fulfillment",
    isTerminal: false,
    allowsRefund: true,
    requiresPayment: true,
    allowsInventoryDecrement: true,
  },

  [OrderState.CAPTURED]: {
    label: "Captured",
    description: "Payment captured and settled",
    isTerminal: false,
    allowsRefund: true,
    requiresPayment: true,
    allowsInventoryDecrement: true,
  },

  [OrderState.FULFILLED]: {
    label: "Fulfilled",
    description: "Order shipped and delivered",
    isTerminal: true,
    allowsRefund: true,
    requiresPayment: true,
    allowsInventoryDecrement: true,
  },

  [OrderState.CANCELLED]: {
    label: "Cancelled",
    description: "Order cancelled by customer or system",
    isTerminal: true,
    allowsRefund: false,
    requiresPayment: false,
    allowsInventoryDecrement: false,
  },

  [OrderState.REFUNDED]: {
    label: "Refunded",
    description: "Order refunded to customer",
    isTerminal: true,
    allowsRefund: false,
    requiresPayment: false,
    allowsInventoryDecrement: false,
  },
}

/**
 * Check if a state is terminal (no transitions allowed)
 */
export function isTerminalState(state: OrderState): boolean {
  return VALID_TRANSITIONS[state].length === 0
}

/**
 * Check if transition is valid
 */
export function isValidTransition(
  fromState: OrderState,
  toState: OrderState
): boolean {
  return VALID_TRANSITIONS[fromState].includes(toState)
}

/**
 * Get all possible next states from current state
 */
export function getValidNextStates(state: OrderState): OrderState[] {
  return VALID_TRANSITIONS[state]
}
