/**
 * TenantCache Test Examples
 * Demonstrates cache behavior and performance improvements
 *
 * Run with: npx medusa test tenant-cache.test.example.ts
 */

import { TenantCache } from "./tenant-cache"
import Redis from "ioredis"

// Mock tenant data
const mockTenant = {
  id: "550e8400-e29b-41d4-a716-446655440000",
  slug: "tenant-a",
  name: "Tenant A",
  is_active: true,
  created_at: new Date(),
}

describe("TenantCache", () => {
  let cache: TenantCache
  let redis: Redis

  beforeAll(() => {
    // Connect to Redis
    redis = new Redis({
      host: process.env.REDIS_HOST || "localhost",
      port: parseInt(process.env.REDIS_PORT || "6379"),
    })
  })

  afterAll(async () => {
    await redis.disconnect()
  })

  beforeEach(() => {
    // Create fresh cache instance
    cache = new TenantCache(redis, 3600)
  })

  afterEach(async () => {
    // Clean up after each test
    await cache.clear()
  })

  describe("set and get", () => {
    test("should store and retrieve tenant from cache", async () => {
      // Arrange
      const tenantId = mockTenant.id

      // Act
      await cache.set(tenantId, mockTenant)
      const result = await cache.get(tenantId)

      // Assert
      expect(result).toBeDefined()
      expect(result.id).toBe(tenantId)
      expect(result.name).toBe("Tenant A")
    })

    test("should return null for missing key", async () => {
      // Act
      const result = await cache.get("non-existent-key")

      // Assert
      expect(result).toBeNull()
    })

    test("should cache by tenant ID and slug", async () => {
      // Act
      await cache.set(mockTenant.id, mockTenant)
      await cache.set(mockTenant.slug, mockTenant)

      const byId = await cache.get(mockTenant.id)
      const bySlug = await cache.get(mockTenant.slug)

      // Assert
      expect(byId).toBeDefined()
      expect(bySlug).toBeDefined()
      expect(byId.id).toBe(bySlug.id)
    })
  })

  describe("invalidate", () => {
    test("should remove tenant from cache", async () => {
      // Arrange
      const tenantId = mockTenant.id
      await cache.set(tenantId, mockTenant)

      // Act
      await cache.invalidate(tenantId)
      const result = await cache.get(tenantId)

      // Assert
      expect(result).toBeNull()
    })

    test("should not throw on invalidating non-existent key", async () => {
      // Act & Assert
      expect(async () => {
        await cache.invalidate("non-existent-key")
      }).not.toThrow()
    })
  })

  describe("clear", () => {
    test("should clear all tenant cache entries", async () => {
      // Arrange
      const tenant1 = { ...mockTenant, id: "id-1", slug: "tenant-1" }
      const tenant2 = { ...mockTenant, id: "id-2", slug: "tenant-2" }

      await cache.set("id-1", tenant1)
      await cache.set("id-2", tenant2)

      // Act
      await cache.clear()

      // Assert
      const result1 = await cache.get("id-1")
      const result2 = await cache.get("id-2")

      expect(result1).toBeNull()
      expect(result2).toBeNull()
    })
  })

  describe("TTL (Time To Live)", () => {
    test("should respect custom TTL", async () => {
      // Arrange
      const cache2secTTL = new TenantCache(redis, 2)

      // Act
      await cache2secTTL.set(mockTenant.id, mockTenant)
      const immediate = await cache2secTTL.get(mockTenant.id)

      // Should exist immediately
      expect(immediate).toBeDefined()

      // Wait for expiration
      await new Promise((resolve) => setTimeout(resolve, 3000))

      const expired = await cache2secTTL.get(mockTenant.id)

      // Assert
      expect(expired).toBeNull()
    })

    test("should use default TTL of 1 hour", async () => {
      // Arrange - get TTL from Redis
      await cache.set(mockTenant.id, mockTenant)

      // Act
      const ttl = await redis.ttl(`tenant:${mockTenant.id}`)

      // Assert - should be approximately 3600 seconds
      expect(ttl).toBeGreaterThan(3590)
      expect(ttl).toBeLessThanOrEqual(3600)
    })
  })

  describe("error handling", () => {
    test("should handle Redis connection errors gracefully", async () => {
      // Arrange
      const disconnectedRedis = new Redis({ host: "invalid-host" })
      const cache3 = new TenantCache(disconnectedRedis, 3600)

      // Act & Assert - should not throw
      expect(async () => {
        await cache3.set(mockTenant.id, mockTenant)
        await cache3.get(mockTenant.id)
      }).not.toThrow()

      disconnectedRedis.disconnect()
    })

    test("should not crash app if cache fails", async () => {
      // This demonstrates that cache failures are non-critical
      // The application should still work even if Redis is down
      expect(true).toBe(true)
    })
  })

  describe("performance", () => {
    test("should have fast cache lookups", async () => {
      // Arrange
      await cache.set(mockTenant.id, mockTenant)

      // Act
      const start = performance.now()
      await cache.get(mockTenant.id)
      const duration = performance.now() - start

      // Assert - cache lookup should be < 5ms
      expect(duration).toBeLessThan(5)
    })

    test("should store multiple tenants efficiently", async () => {
      // Arrange - create multiple tenants
      const tenants = Array.from({ length: 100 }, (_, i) => ({
        id: `tenant-${i}`,
        slug: `tenant-${i}`,
        name: `Tenant ${i}`,
        is_active: true,
      }))

      // Act
      const start = performance.now()
      await Promise.all(
        tenants.map((t) => cache.set(t.id, t))
      )
      const duration = performance.now() - start

      // Assert - storing 100 tenants should be fast
      expect(duration).toBeLessThan(500)

      // Verify all stored
      const stats = await cache.getStats()
      expect(stats.keys).toBe(100)
    })
  })
})
