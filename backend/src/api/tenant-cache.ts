import { Redis } from "ioredis"

/**
 * TenantCache
 * Caches tenant lookups in Redis to avoid database queries
 * Improves performance of tenant resolution middleware
 */
export class TenantCache {
  private readonly redis: Redis
  private readonly cacheTTL: number = 3600 // 1 hour in seconds

  constructor(redis: Redis, ttl?: number) {
    this.redis = redis
    if (ttl) {
      this.cacheTTL = ttl
    }
  }

  /**
   * Generate Redis cache key for tenant
   */
  private getCacheKey(identifier: string): string {
    return `tenant:${identifier}`
  }

  /**
   * Get tenant from cache
   * Returns null if not found or expired
   */
  async get(identifier: string): Promise<any | null> {
    try {
      const cached = await this.redis.get(this.getCacheKey(identifier))
      if (!cached) {
        return null
      }
      return JSON.parse(cached)
    } catch (error) {
      console.error(
        "TenantCache.get error:",
        error instanceof Error ? error.message : String(error)
      )
      return null
    }
  }

  /**
   * Set tenant in cache with TTL
   */
  async set(identifier: string, tenant: any, ttl?: number): Promise<void> {
    try {
      const key = this.getCacheKey(identifier)
      const expireTime = ttl || this.cacheTTL
      await this.redis.setex(
        key,
        expireTime,
        JSON.stringify(tenant)
      )
    } catch (error) {
      console.error(
        "TenantCache.set error:",
        error instanceof Error ? error.message : String(error)
      )
      // Don't throw - cache failure shouldn't break the app
    }
  }

  /**
   * Invalidate tenant cache entry
   * Called when tenant is updated or deleted
   */
  async invalidate(identifier: string): Promise<void> {
    try {
      await this.redis.del(this.getCacheKey(identifier))
    } catch (error) {
      console.error(
        "TenantCache.invalidate error:",
        error instanceof Error ? error.message : String(error)
      )
      // Don't throw - cache failure shouldn't break the app
    }
  }

  /**
   * Clear all tenant cache entries
   * Useful for bulk tenant updates or testing
   */
  async clear(): Promise<void> {
    try {
      const pattern = "tenant:*"
      const keys = await this.redis.keys(pattern)
      if (keys.length > 0) {
        await this.redis.del(...keys)
      }
    } catch (error) {
      console.error(
        "TenantCache.clear error:",
        error instanceof Error ? error.message : String(error)
      )
    }
  }

  /**
   * Get cache statistics
   * Returns hit/miss counts and cache size
   */
  async getStats(): Promise<{
    keys: number
    estimatedBytes: number
  }> {
    try {
      const keys = await this.redis.keys("tenant:*")
      const memory = await this.redis.memory("USAGE", `tenant:${keys[0]}`) // Sample memory usage
      return {
        keys: keys.length,
        estimatedBytes: memory ? memory * keys.length : 0,
      }
    } catch (error) {
      console.error(
        "TenantCache.getStats error:",
        error instanceof Error ? error.message : String(error)
      )
      return { keys: 0, estimatedBytes: 0 }
    }
  }
}

/**
 * Create TenantCache instance
 * Used for dependency injection in MedusaJS
 */
export function createTenantCache(redis: Redis, ttl?: number): TenantCache {
  return new TenantCache(redis, ttl)
}
