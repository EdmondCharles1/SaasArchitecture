import { Module } from "@medusajs/framework/utils"
import { CartService } from "./service"
import { CartRedisAdapter, createCartRedisAdapter } from "./utils/cart-redis-adapter"

/**
 * Cart Module
 * Manages shopping cart functionality with Redis caching
 *
 * Services:
 * - cartService: CartService for cart operations
 * - cartRedisAdapter: CartRedisAdapter for Redis caching
 *
 * Features:
 * - Create/retrieve carts with automatic session management
 * - Add/remove/update items with real-time caching
 * - Multi-tenant isolation with RLS
 * - Graceful degradation if Redis unavailable
 * - Persist to PostgreSQL on every update
 */

export default Module(
  "cart",
  {
    service: CartService,
  },
  {
    loaders: [
      async (container) => {
        const logger = container.resolve("logger")
        const redis = container.resolve("redis")
        const db = container.resolve("database")

        // Create Redis adapter with default TTL of 7 days
        const cartRedisAdapter = createCartRedisAdapter(
          redis,
          logger,
          604800 // 7 days in seconds
        )

        // Register Redis adapter in container
        container.register("cartRedisAdapter", cartRedisAdapter)

        // Log initialization
        logger.info("[Cart Module] Cart service initialized successfully")

        // Return health check
        const isHealthy = await cartRedisAdapter.healthCheck()
        if (!isHealthy) {
          logger.warn("[Cart Module] Redis health check failed - will use PostgreSQL fallback")
        }
      },
    ],
  }
)

export { CartService } from "./service"
export { CartRedisAdapter } from "./utils/cart-redis-adapter"
