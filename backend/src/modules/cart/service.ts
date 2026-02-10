import { Logger } from "@medusajs/framework/types"
import { CartRedisAdapter } from "./utils/cart-redis-adapter"

/**
 * CartService
 * Manages shopping carts with Redis caching + PostgreSQL persistence
 * Follows cache-aside pattern with graceful degradation
 *
 * Features:
 * - Create/retrieve carts with automatic session management
 * - Add/remove/update items with real-time Redis caching
 * - Calculate cart totals (subtotal, tax, total)
 * - Persist to PostgreSQL on every update
 * - Support abandoned cart recovery
 * - Multi-tenant isolation
 */
export class CartService {
  private readonly redis: CartRedisAdapter
  private readonly logger: Logger
  private readonly db: any

  constructor(redis: CartRedisAdapter, logger: Logger, db: any) {
    this.redis = redis
    this.logger = logger
    this.db = db
  }

  /**
   * Generate unique cart ID
   */
  private generateCartId(): string {
    return `cart_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  }

  /**
   * Get or create cart for session
   * Returns existing cart from cache/DB or creates new one
   */
  async getOrCreateCart(
    sessionId: string,
    tenantId: string
  ): Promise<{
    id: string
    tenant_id: string
    session_id: string
    items: any[]
    subtotal: number
    tax_total: number
    total: number
    metadata: any
    created_at: string
    updated_at: string
  }> {
    const requestId = `cart_get_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      // Step 1: Try Redis cache
      const cachedCart = await this.redis.get(tenantId, sessionId)
      if (cachedCart) {
        this.logger.debug(
          `[CartService] ${requestId} Retrieved cart from Redis: ${sessionId}`
        )
        return cachedCart
      }

      // Step 2: Try database
      const dbCart = await this.getCartFromDatabase(sessionId, tenantId)
      if (dbCart) {
        // Restore to Redis
        await this.redis.set(tenantId, sessionId, dbCart)
        this.logger.debug(
          `[CartService] ${requestId} Retrieved cart from DB and restored to Redis: ${sessionId}`
        )
        return dbCart
      }

      // Step 3: Create new cart
      const newCart = {
        id: this.generateCartId(),
        tenant_id: tenantId,
        session_id: sessionId,
        items: [],
        subtotal: 0,
        tax_total: 0,
        total: 0,
        metadata: {
          abandoned_at: null,
          recovered_at: null,
        },
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }

      // Cache and persist
      await this.redis.set(tenantId, sessionId, newCart)
      await this.persistCartToDatabase(newCart)

      this.logger.info(
        `[CartService] ${requestId} Created new cart: ${newCart.id} for session: ${sessionId}`
      )
      return newCart
    } catch (error) {
      this.logger.error(
        `[CartService] ${requestId} Error getting cart: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Add item to cart
   */
  async addToCart(
    cartId: string,
    productId: string,
    quantity: number,
    tenantId: string,
    sessionId: string
  ): Promise<any> {
    const requestId = `cart_add_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      // Get current cart
      const cart = await this.getOrCreateCart(sessionId, tenantId)

      // Validate quantity
      if (quantity <= 0) {
        throw new Error("Quantity must be greater than 0")
      }

      // Check if product already in cart
      const existingItem = cart.items.find((item: any) => item.product_id === productId)

      if (existingItem) {
        // Update quantity
        existingItem.quantity += quantity
        this.logger.debug(
          `[CartService] ${requestId} Updated quantity for product ${productId} to ${existingItem.quantity}`
        )
      } else {
        // Get product details
        const product = await this.getProduct(productId, tenantId)

        // Add new item
        const lineItem = {
          id: `line_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          product_id: productId,
          product_title: product.title,
          unit_price: product.price || 0,
          quantity,
          subtotal: (product.price || 0) * quantity,
          metadata: {
            image_url: product.image_url,
            description: product.description,
          },
        }

        cart.items.push(lineItem)
        this.logger.debug(
          `[CartService] ${requestId} Added product ${productId} to cart (qty: ${quantity})`
        )
      }

      // Recalculate totals
      this.recalculateCartTotals(cart)

      // Update timestamp
      cart.updated_at = new Date().toISOString()

      // Persist to cache and database
      await this.redis.set(tenantId, sessionId, cart)
      await this.persistCartToDatabase(cart)

      this.logger.info(`[CartService] ${requestId} Item added to cart: ${cartId}`)
      return cart
    } catch (error) {
      this.logger.error(
        `[CartService] ${requestId} Error adding to cart: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Update cart item quantity
   */
  async updateCartItem(
    cartId: string,
    lineItemId: string,
    quantity: number,
    tenantId: string,
    sessionId: string
  ): Promise<any> {
    const requestId = `cart_update_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      const cart = await this.getOrCreateCart(sessionId, tenantId)

      // Validate quantity
      if (quantity < 0) {
        throw new Error("Quantity cannot be negative")
      }

      // Find item
      const item = cart.items.find((i: any) => i.id === lineItemId)
      if (!item) {
        throw new Error(`Line item not found: ${lineItemId}`)
      }

      if (quantity === 0) {
        // Remove item
        cart.items = cart.items.filter((i: any) => i.id !== lineItemId)
        this.logger.debug(
          `[CartService] ${requestId} Removed item ${lineItemId} (quantity set to 0)`
        )
      } else {
        // Update quantity
        item.quantity = quantity
        item.subtotal = item.unit_price * quantity
        this.logger.debug(
          `[CartService] ${requestId} Updated item ${lineItemId} quantity to ${quantity}`
        )
      }

      // Recalculate totals
      this.recalculateCartTotals(cart)

      // Update timestamp
      cart.updated_at = new Date().toISOString()

      // Persist
      await this.redis.set(tenantId, sessionId, cart)
      await this.persistCartToDatabase(cart)

      this.logger.info(`[CartService] ${requestId} Item updated in cart: ${cartId}`)
      return cart
    } catch (error) {
      this.logger.error(
        `[CartService] ${requestId} Error updating item: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Remove item from cart
   */
  async removeFromCart(
    cartId: string,
    lineItemId: string,
    tenantId: string,
    sessionId: string
  ): Promise<any> {
    return this.updateCartItem(cartId, lineItemId, 0, tenantId, sessionId)
  }

  /**
   * Clear entire cart
   */
  async clearCart(
    cartId: string,
    tenantId: string,
    sessionId: string
  ): Promise<any> {
    const requestId = `cart_clear_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      const cart = await this.getOrCreateCart(sessionId, tenantId)

      // Clear items but keep cart metadata
      cart.items = []
      cart.subtotal = 0
      cart.tax_total = 0
      cart.total = 0
      cart.updated_at = new Date().toISOString()

      // Persist
      await this.redis.set(tenantId, sessionId, cart)
      await this.persistCartToDatabase(cart)

      this.logger.info(`[CartService] ${requestId} Cart cleared: ${cartId}`)
      return cart
    } catch (error) {
      this.logger.error(
        `[CartService] ${requestId} Error clearing cart: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Persist cart to database
   * Called after every update to ensure data durability
   */
  private async persistCartToDatabase(cart: any): Promise<void> {
    try {
      const expiresAt = new Date(Date.now() + 604800 * 1000) // 7 days

      // Upsert cart_session in database
      await this.db.query(
        `INSERT INTO cart_session (id, tenant_id, session_id, cart_data, expires_at, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (tenant_id, session_id) DO UPDATE SET
           cart_data = EXCLUDED.cart_data,
           expires_at = EXCLUDED.expires_at,
           updated_at = EXCLUDED.updated_at`,
        [
          cart.id,
          cart.tenant_id,
          cart.session_id,
          JSON.stringify(cart),
          expiresAt,
          cart.created_at,
          new Date().toISOString(),
        ]
      )
    } catch (error) {
      this.logger.warn(
        `[CartService] Failed to persist cart: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Don't throw - cache is still valid
    }
  }

  /**
   * Get cart from database
   */
  private async getCartFromDatabase(
    sessionId: string,
    tenantId: string
  ): Promise<any | null> {
    try {
      const result = await this.db.query(
        `SELECT cart_data FROM cart_session
         WHERE session_id = $1 AND tenant_id = $2
         AND expires_at > NOW()`,
        [sessionId, tenantId]
      )

      if (result.rows.length > 0) {
        return result.rows[0].cart_data
      }

      return null
    } catch (error) {
      this.logger.debug(
        `[CartService] Error fetching from database: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return null
    }
  }

  /**
   * Delete session from cache and database
   * Called after successful checkout
   */
  async clearSession(sessionId: string, tenantId: string): Promise<void> {
    const requestId = `cart_clear_session_${Date.now()}`

    try {
      // Clear from Redis
      await this.redis.invalidate(tenantId, sessionId)

      // Clear from database
      await this.db.query(
        `DELETE FROM cart_session WHERE session_id = $1 AND tenant_id = $2`,
        [sessionId, tenantId]
      )

      this.logger.info(`[CartService] ${requestId} Session cleared: ${sessionId}`)
    } catch (error) {
      this.logger.warn(
        `[CartService] ${requestId} Error clearing session: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Don't throw - session cleanup failure shouldn't fail checkout
    }
  }

  /**
   * Recalculate cart totals
   */
  private recalculateCartTotals(cart: any): void {
    // Calculate subtotal
    cart.subtotal = cart.items.reduce(
      (sum: number, item: any) => sum + (item.subtotal || 0),
      0
    )

    // Calculate tax (10% TCA)
    cart.tax_total = cart.subtotal * 0.1

    // Calculate total
    cart.total = cart.subtotal + cart.tax_total
  }

  /**
   * Get product details for cart item validation
   * Stub - will be replaced with actual product service call
   */
  private async getProduct(productId: string, tenantId: string): Promise<any> {
    try {
      const result = await this.db.query(
        `SELECT id, title, description, image_url, 0 as price FROM product
         WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
        [productId, tenantId]
      )

      if (result.rows.length === 0) {
        throw new Error(`Product not found: ${productId}`)
      }

      return result.rows[0]
    } catch (error) {
      throw new Error(
        `Failed to get product: ${error instanceof Error ? error.message : String(error)}`
      )
    }
  }
}
