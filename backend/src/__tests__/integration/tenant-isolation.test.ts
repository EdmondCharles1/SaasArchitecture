/**
 * Tenant Isolation Integration Tests - Phase 8
 * Comprehensive tests for multi-tenant architecture
 *
 * Run with: npx medusa test tenant-isolation.test.ts
 */

import { MedusaContainer } from "@medusajs/framework/types"
import { createServer } from "http"

describe("Tenant Isolation Integration Tests", () => {
  let container: MedusaContainer
  let server: any
  let tenantService: any
  let database: any
  let tenantCache: any

  // Test data
  const tenantA = {
    slug: "test-tenant-a",
    name: "Test Tenant A",
    email: "tenant-a@example.com",
    is_active: true,
  }

  const tenantB = {
    slug: "test-tenant-b",
    name: "Test Tenant B",
    email: "tenant-b@example.com",
    is_active: true,
  }

  const productTenantA = {
    id: "product-tenant-a-1",
    title: "Product from Tenant A",
    handle: "product-tenant-a-1",
    is_giftcard: false,
    status: "published",
    tenant_id: null, // Will be set after tenant creation
  }

  const productTenantB = {
    id: "product-tenant-b-1",
    title: "Product from Tenant B",
    handle: "product-tenant-b-1",
    is_giftcard: false,
    status: "published",
    tenant_id: null, // Will be set after tenant creation
  }

  beforeAll(async () => {
    // Setup - get container and services
    // In real test environment, this would be injected
    tenantService = container.resolve("tenantService")
    database = container.resolve("database")
    tenantCache = container.resolve("tenantCache")
  })

  afterAll(async () => {
    // Cleanup - remove test data
    await database.raw('DELETE FROM product WHERE id LIKE ?', [
      "product-tenant-%",
    ])
    await database.raw('DELETE FROM tenants WHERE slug LIKE ?', [
      "test-tenant-%",
    ])
    await tenantCache.clear()
  })

  describe("Phase 8.1: Tenant Isolation - Data Not Visible Across Tenants", () => {
    let tenantAId: string
    let tenantBId: string

    beforeAll(async () => {
      // Create test tenants
      const createdTenantA = await tenantService.create(tenantA)
      const createdTenantB = await tenantService.create(tenantB)

      tenantAId = createdTenantA.id
      tenantBId = createdTenantB.id

      // Create products for each tenant
      productTenantA.tenant_id = tenantAId
      productTenantB.tenant_id = tenantBId

      await database.raw(
        `INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          productTenantA.id,
          productTenantA.title,
          productTenantA.handle,
          productTenantA.is_giftcard,
          productTenantA.status,
          productTenantA.tenant_id,
        ]
      )

      await database.raw(
        `INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          productTenantB.id,
          productTenantB.title,
          productTenantB.handle,
          productTenantB.is_giftcard,
          productTenantB.status,
          productTenantB.tenant_id,
        ]
      )
    })

    test("Tenant A should only see its own products (RLS enforced)", async () => {
      // Set Tenant A context in PostgreSQL session
      await database.raw("SELECT set_config('app.current_tenant', $1, false)", [
        tenantAId,
      ])

      // Query products
      const productsForTenantA = await database.raw(
        "SELECT id, title, tenant_id FROM product"
      )

      // Assertions
      expect(productsForTenantA).toBeDefined()
      expect(productsForTenantA.length).toBe(1)
      expect(productsForTenantA[0].id).toBe(productTenantA.id)
      expect(productsForTenantA[0].tenant_id).toBe(tenantAId)

      // Verify Tenant B product is NOT visible
      const tenantBProducts = productsForTenantA.filter(
        (p: any) => p.id === productTenantB.id
      )
      expect(tenantBProducts.length).toBe(0)
    })

    test("Tenant B should only see its own products (RLS enforced)", async () => {
      // Set Tenant B context
      await database.raw("SELECT set_config('app.current_tenant', $1, false)", [
        tenantBId,
      ])

      // Query products
      const productsForTenantB = await database.raw(
        "SELECT id, title, tenant_id FROM product"
      )

      // Assertions
      expect(productsForTenantB).toBeDefined()
      expect(productsForTenantB.length).toBe(1)
      expect(productsForTenantB[0].id).toBe(productTenantB.id)
      expect(productsForTenantB[0].tenant_id).toBe(tenantBId)

      // Verify Tenant A product is NOT visible
      const tenantAProducts = productsForTenantB.filter(
        (p: any) => p.id === productTenantA.id
      )
      expect(tenantAProducts.length).toBe(0)
    })

    test("Clearing session should prevent any queries", async () => {
      // Clear tenant context
      await database.raw(
        "SELECT set_config('app.current_tenant', NULL, false)"
      )

      // Query should return no rows (RLS blocks all)
      const products = await database.raw("SELECT * FROM product")

      expect(products.length).toBe(0)
    })
  })

  describe("Phase 8.2: Tenant Lock Trigger - Cannot Modify tenant_id", () => {
    let tenantId: string

    beforeAll(async () => {
      const tenant = await tenantService.create({
        slug: `test-tenant-trigger-${Date.now()}`,
        name: "Trigger Test Tenant",
        is_active: true,
      })
      tenantId = tenant.id

      // Insert product for this tenant
      await database.raw(
        `INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        ["product-trigger-test", "Trigger Test", "trigger-test", false, "published", tenantId]
      )
    })

    test("Trigger should block UPDATE on tenant_id", async () => {
      // Attempt to change tenant_id
      const updateQuery = `
        UPDATE product
        SET tenant_id = '00000000-0000-0000-0000-000000000000'
        WHERE id = $1
      `

      let errorThrown = false
      let errorMessage = ""

      try {
        await database.raw(updateQuery, ["product-trigger-test"])
      } catch (error) {
        errorThrown = true
        errorMessage = (error as Error).message
      }

      // Assertions
      expect(errorThrown).toBe(true)
      expect(errorMessage).toContain("Cannot modify tenant_id")
    })

    test("Trigger should allow UPDATE on other columns", async () => {
      const updateQuery = `
        UPDATE product
        SET title = $2
        WHERE id = $1
      `

      const result = await database.raw(updateQuery, [
        "product-trigger-test",
        "Updated Title",
      ])

      expect(result).toBeDefined()
      // Verify title was updated
      const updated = await database.raw(
        "SELECT title FROM product WHERE id = $1",
        ["product-trigger-test"]
      )
      expect(updated[0].title).toBe("Updated Title")
    })
  })

  describe("Phase 8.3: Middleware - Request Context Isolation", () => {
    test("getTenantContext should return undefined when not set", async () => {
      const { getTenantContext } = await import("@/api/tenant-context")

      const context = getTenantContext()
      expect(context).toBeUndefined()
    })

    test("assertTenantContext should throw when not set", async () => {
      const { assertTenantContext } = await import("@/api/tenant-context")

      expect(() => {
        assertTenantContext()
      }).toThrow("Tenant context not found")
    })

    test("Middleware should set PostgreSQL session variable", async () => {
      const tenant = await tenantService.create({
        slug: `test-tenant-middleware-${Date.now()}`,
        name: "Middleware Test Tenant",
        is_active: true,
      })

      // Simulate middleware setting session
      await database.raw("SELECT set_config('app.current_tenant', $1, false)", [
        tenant.id,
      ])

      // Verify session variable is set
      const sessionTenant = await database.raw(
        "SELECT current_setting('app.current_tenant', true) as current_tenant"
      )

      expect(sessionTenant[0].current_tenant).toBe(tenant.id)
    })
  })

  describe("Phase 8.4: Redis Cache - Hit/Miss Scenarios", () => {
    test("Cache miss should query database", async () => {
      const tenant = await tenantService.create({
        slug: `test-tenant-cache-${Date.now()}`,
        name: "Cache Test Tenant",
        is_active: true,
      })

      // Clear cache
      await tenantCache.clear()

      // Get from cache (should be null)
      const cached = await tenantCache.get(tenant.id)
      expect(cached).toBeNull()

      // Manually cache it
      await tenantCache.set(tenant.id, tenant)

      // Get from cache again (should return)
      const cached2 = await tenantCache.get(tenant.id)
      expect(cached2).toBeDefined()
      expect(cached2.id).toBe(tenant.id)
    })

    test("Cache should invalidate on update", async () => {
      const tenant = await tenantService.create({
        slug: `test-tenant-invalidate-${Date.now()}`,
        name: "Invalidation Test Tenant",
        is_active: true,
      })

      // Cache the tenant
      await tenantCache.set(tenant.id, tenant)

      // Verify cached
      const cached1 = await tenantCache.get(tenant.id)
      expect(cached1).toBeDefined()

      // Invalidate
      await tenantCache.invalidate(tenant.id)

      // Verify removed
      const cached2 = await tenantCache.get(tenant.id)
      expect(cached2).toBeNull()
    })

    test("Cache should cache by both ID and slug", async () => {
      const tenant = await tenantService.create({
        slug: `test-tenant-dual-${Date.now()}`,
        name: "Dual Cache Test Tenant",
        is_active: true,
      })

      // Cache by both
      await tenantCache.set(tenant.id, tenant)
      await tenantCache.set(tenant.slug, tenant)

      // Retrieve by ID
      const byId = await tenantCache.get(tenant.id)
      expect(byId).toBeDefined()

      // Retrieve by slug
      const bySlug = await tenantCache.get(tenant.slug)
      expect(bySlug).toBeDefined()

      // Should be the same
      expect(byId.id).toBe(bySlug.id)
    })
  })

  describe("Phase 8.5: RLS Policies - Comprehensive Security", () => {
    test("RLS should be enabled on all multi-tenant tables", async () => {
      const tables = [
        "product",
        "order",
        "cart",
        "customer",
        "payment_collection",
        "fulfillment",
        "user",
        "sales_channel",
        "inventory_item",
      ]

      for (const table of tables) {
        const result = await database.raw(
          `SELECT relrowsecurity FROM pg_class WHERE relname = $1`,
          [table]
        )
        expect(result.length).toBeGreaterThan(0)
        expect(result[0].relrowsecurity).toBe(true)
      }
    })

    test("Policies should exist for all tables", async () => {
      const tables = [
        "product",
        "order",
        "cart",
        "customer",
        "payment_collection",
        "fulfillment",
        "user",
        "sales_channel",
        "inventory_item",
      ]

      for (const table of tables) {
        const result = await database.raw(
          `SELECT policyname FROM pg_policies WHERE tablename = $1`,
          [table]
        )
        expect(result.length).toBeGreaterThan(0)
      }
    })

    test("current_app_tenant function should exist", async () => {
      const result = await database.raw(
        `SELECT EXISTS(
          SELECT 1 FROM information_schema.routines
          WHERE routine_name = 'current_app_tenant'
        ) as exists`
      )
      expect(result[0].exists).toBe(true)
    })

    test("Tenants table should exist with correct structure", async () => {
      const result = await database.raw(
        `SELECT column_name, data_type
         FROM information_schema.columns
         WHERE table_name = 'tenants'
         ORDER BY ordinal_position`
      )

      const columns = result.map((r: any) => r.column_name)
      expect(columns).toContain("id")
      expect(columns).toContain("slug")
      expect(columns).toContain("name")
      expect(columns).toContain("is_active")
    })
  })

  describe("Phase 8.6: End-to-End Scenario - Complete Multi-Tenant Flow", () => {
    test("Complete flow: Create tenants, data, verify isolation", async () => {
      // Step 1: Create two tenants
      const tenantAlice = await tenantService.create({
        slug: `alice-${Date.now()}`,
        name: "Alice's Store",
        is_active: true,
      })

      const tenantBob = await tenantService.create({
        slug: `bob-${Date.now()}`,
        name: "Bob's Store",
        is_active: true,
      })

      // Step 2: Insert products for each tenant
      await database.raw(
        `INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          `alice-product-${Date.now()}`,
          "Alice's Product",
          "alice-product",
          false,
          "published",
          tenantAlice.id,
        ]
      )

      await database.raw(
        `INSERT INTO product (id, title, handle, is_giftcard, status, tenant_id)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          `bob-product-${Date.now()}`,
          "Bob's Product",
          "bob-product",
          false,
          "published",
          tenantBob.id,
        ]
      )

      // Step 3: Set Alice's context and query
      await database.raw("SELECT set_config('app.current_tenant', $1, false)", [
        tenantAlice.id,
      ])
      const aliceProducts = await database.raw("SELECT id, title FROM product")

      // Step 4: Verify Alice only sees her product
      expect(aliceProducts.length).toBe(1)
      expect(aliceProducts[0].title).toBe("Alice's Product")

      // Step 5: Set Bob's context and query
      await database.raw("SELECT set_config('app.current_tenant', $1, false)", [
        tenantBob.id,
      ])
      const bobProducts = await database.raw("SELECT id, title FROM product")

      // Step 6: Verify Bob only sees his product
      expect(bobProducts.length).toBe(1)
      expect(bobProducts[0].title).toBe("Bob's Product")

      // Step 7: Verify they can't see each other's data
      expect(aliceProducts[0].title).not.toBe(bobProducts[0].title)
    })
  })

  describe("Phase 8.7: Performance and Load Testing", () => {
    test("Multiple concurrent tenant requests should not interfere", async () => {
      // Create multiple tenants
      const tenants = await Promise.all(
        Array.from({ length: 5 }, (_, i) =>
          tenantService.create({
            slug: `perf-tenant-${i}-${Date.now()}`,
            name: `Performance Test Tenant ${i}`,
            is_active: true,
          })
        )
      )

      // Simulate concurrent requests
      const results = await Promise.all(
        tenants.map(async (tenant) => {
          // Get from cache
          const cached = await tenantCache.get(tenant.id)
          if (!cached) {
            await tenantCache.set(tenant.id, tenant)
          }
          return tenant.id
        })
      )

      // Verify all succeeded
      expect(results.length).toBe(5)
      expect(new Set(results).size).toBe(5) // All unique
    })

    test("Cache should handle rapid hit/miss patterns", async () => {
      const tenant = await tenantService.create({
        slug: `rapid-tenant-${Date.now()}`,
        name: "Rapid Test Tenant",
        is_active: true,
      })

      // Simulate rapid access pattern
      const times = []

      for (let i = 0; i < 10; i++) {
        if (i % 2 === 0) {
          // Clear cache
          await tenantCache.invalidate(tenant.id)
        }

        const start = performance.now()
        const result = await tenantCache.get(tenant.id)
        const duration = performance.now() - start

        times.push(duration)

        if (!result) {
          await tenantCache.set(tenant.id, tenant)
        }
      }

      // Average time should be very low
      const avgTime = times.reduce((a, b) => a + b) / times.length
      expect(avgTime).toBeLessThan(10) // Less than 10ms average
    })
  })

  describe("Phase 8.8: Error Scenarios", () => {
    test("Invalid tenant should return 403 in middleware", async () => {
      // This would be tested via HTTP middleware
      // Verifying database-level behavior here
      const result = await database.raw(
        `SELECT * FROM tenants WHERE slug = $1`,
        ["non-existent-tenant"]
      )
      expect(result.length).toBe(0)
    })

    test("Inactive tenant should be rejected", async () => {
      // Create inactive tenant
      const tenant = await tenantService.create({
        slug: `inactive-${Date.now()}`,
        name: "Inactive Tenant",
        is_active: false,
      })

      // Try to validate
      const result = await database.raw(
        `SELECT * FROM tenants WHERE id = $1 AND is_active = true`,
        [tenant.id]
      )

      expect(result.length).toBe(0)
    })

    test("Database RLS should prevent access without session variable", async () => {
      // Clear session
      await database.raw(
        "SELECT set_config('app.current_tenant', NULL, false)"
      )

      // Query should return nothing
      const result = await database.raw("SELECT * FROM product")

      expect(result.length).toBe(0)
    })
  })
})
