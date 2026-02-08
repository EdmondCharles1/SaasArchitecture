import { createTenantCache, TenantCache } from "./tenant-cache"
import { Lifetime } from "awilix"
import { Redis } from "ioredis"

/**
 * API-level service providers
 * Registers TenantCache and other middleware dependencies
 */

/**
 * TenantCache Provider
 * Creates a singleton Redis-backed cache for tenant lookups
 */
export const tenantCacheProvider = {
  resolve: "tenantCache",
  lifetime: Lifetime.SINGLETON,
  useFactory: ({ redis }: { redis: Redis }) => {
    return createTenantCache(redis, 3600) // 1 hour TTL
  },
}

/**
 * Export all API providers for registration
 */
export const apiProviders = [tenantCacheProvider]
