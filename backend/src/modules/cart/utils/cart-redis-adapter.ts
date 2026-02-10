import { Redis } from "ioredis"
import { Logger } from "@medusajs/framework/types"

/**
 * CartRedisAdapter
 * Caches cart session data in Redis for fast retrieval
 * Follows cache-aside pattern: Check Redis → DB → Create
 * Gracefully degrades if Redis is unavailable
 *
 * Cache Key Format: cart:session:{tenant_id}:{session_id}
 * TTL: 604800 seconds (7 days) for abandoned cart recovery
 */
export class CartRedisAdapter {
  private readonly redis: Redis
  private readonly logger: Logger
  private readonly cacheTTL: number = 604800 // 7 days in seconds

  constructor(redis: Redis, logger: Logger, ttl?: number) {
    this.redis = redis
    this.logger = logger
    if (ttl) {
      this.cacheTTL = ttl
    }
  }

  /**
   * Generate Redis cache key for cart session
   * Ensures tenant isolation in key namespace
   */
  private getCacheKey(tenantId: string, sessionId: string): string {
    return `cart:session:${tenantId}:${sessionId}`
  }

  /**
   * Get cart from Redis cache
   * Returns null if not found or expired (graceful degradation)
   */
  async get(tenantId: string, sessionId: string): Promise<any | null> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      const cached = await this.redis.get(cacheKey)

      if (!cached) {
        return null
      }

      const cart = JSON.parse(cached)
      this.logger.debug(
        `[CartRedisAdapter] Cache HIT: ${sessionId} (tenant: ${tenantId})`
      )
      return cart
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Get error for ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Return null on error - caller will fetch from DB
      return null
    }
  }

  /**
   * Set cart in Redis cache with TTL
   * Called after every cart update to keep cache fresh
   */
  async set(
    tenantId: string,
    sessionId: string,
    cart: any,
    ttl?: number
  ): Promise<void> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      const expireTime = ttl || this.cacheTTL

      await this.redis.setex(cacheKey, expireTime, JSON.stringify(cart))

      this.logger.debug(
        `[CartRedisAdapter] Cache SET: ${sessionId} (TTL: ${expireTime}s)`
      )
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Set error for ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Don't throw - cache failure shouldn't break cart operations
    }
  }

  /**
   * Invalidate cart cache entry
   * Called after checkout completion or cart deletion
   */
  async invalidate(tenantId: string, sessionId: string): Promise<void> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      await this.redis.del(cacheKey)

      this.logger.debug(`[CartRedisAdapter] Cache INVALIDATED: ${sessionId}`)
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Invalidate error for ${sessionId}: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      // Don't throw - cache failure shouldn't break operations
    }
  }

  /**
   * Clear all cart cache entries for a tenant
   * Useful for bulk operations or testing
   */
  async clearTenant(tenantId: string): Promise<void> {
    try {
      const pattern = `cart:session:${tenantId}:*`
      const keys = await this.redis.keys(pattern)

      if (keys.length > 0) {
        await this.redis.del(...keys)
        this.logger.info(
          `[CartRedisAdapter] Cleared ${keys.length} cart entries for tenant: ${tenantId}`
        )
      }
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Clear tenant error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  /**
   * Clear all cart cache entries globally
   * Use with caution - affects all tenants
   */
  async clearAll(): Promise<void> {
    try {
      const pattern = "cart:session:*"
      const keys = await this.redis.keys(pattern)

      if (keys.length > 0) {
        await this.redis.del(...keys)
        this.logger.info(`[CartRedisAdapter] Cleared ${keys.length} cart entries globally`)
      }
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Clear all error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  /**
   * Check if cart exists in cache
   * Used to determine if need to fetch from DB
   */
  async exists(tenantId: string, sessionId: string): Promise<boolean> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      const exists = await this.redis.exists(cacheKey)
      return exists === 1
    } catch (error) {
      this.logger.debug(
        `[CartRedisAdapter] Exists check failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return false
    }
  }

  /**
   * Get cache expiration time remaining in seconds
   * Returns -1 if key doesn't exist, -2 if no expiry
   */
  async getTTL(tenantId: string, sessionId: string): Promise<number> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      return await this.redis.ttl(cacheKey)
    } catch (error) {
      this.logger.debug(
        `[CartRedisAdapter] TTL check failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return -1
    }
  }

  /**
   * Extend cache TTL without updating the value
   * Called when cart is accessed but not modified
   */
  async extendTTL(tenantId: string, sessionId: string, ttl?: number): Promise<void> {
    try {
      const cacheKey = this.getCacheKey(tenantId, sessionId)
      const expireTime = ttl || this.cacheTTL

      // Get current value
      const currentValue = await this.redis.get(cacheKey)
      if (currentValue) {
        // Re-set with new TTL
        await this.redis.setex(cacheKey, expireTime, currentValue)
        this.logger.debug(
          `[CartRedisAdapter] Extended TTL: ${sessionId} (new TTL: ${expireTime}s)`
        )
      }
    } catch (error) {
      this.logger.debug(
        `[CartRedisAdapter] Extend TTL failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  /**
   * Get cache statistics
   * Returns number of cached carts and estimated memory usage
   */
  async getStats(): Promise<{
    cartCount: number
    estimatedBytes: number
    sampleTTL: number
  }> {
    try {
      const pattern = "cart:session:*"
      const keys = await this.redis.keys(pattern)

      let estimatedBytes = 0
      let sampleTTL = -1

      if (keys.length > 0) {
        // Sample first key for memory estimate
        try {
          const sampleValue = await this.redis.get(keys[0])
          if (sampleValue) {
            const itemSize = Buffer.byteLength(sampleValue, "utf8")
            estimatedBytes = itemSize * keys.length
          }
          sampleTTL = await this.redis.ttl(keys[0])
        } catch (e) {
          // Ignore errors on stats calculation
        }
      }

      return {
        cartCount: keys.length,
        estimatedBytes,
        sampleTTL,
      }
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Stats error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return { cartCount: 0, estimatedBytes: 0, sampleTTL: -1 }
    }
  }

  /**
   * Health check - verify Redis connection
   * Returns true if Redis is accessible
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.redis.ping()
      return true
    } catch (error) {
      this.logger.warn(
        `[CartRedisAdapter] Health check failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return false
    }
  }
}

/**
 * Create CartRedisAdapter instance
 * Used for dependency injection in MedusaJS
 */
export function createCartRedisAdapter(
  redis: Redis,
  logger: Logger,
  ttl?: number
): CartRedisAdapter {
  return new CartRedisAdapter(redis, logger, ttl)
}
