import { MedusaRequest, MedusaResponse, MiddlewareHandler } from "@medusajs/framework/http"
import { tenantAsyncLocalStorage, TenantContext } from "./tenant-context"
import { TenantCache } from "./tenant-cache"
import { Lifetime } from "awilix"

/**
 * Resolve tenant from request
 * Priority:
 * 1. x-tenant-id header
 * 2. Subdomain (e.g., tenant-a.example.com)
 */
export async function resolveTenant(req: MedusaRequest): Promise<TenantContext> {
  // 1. Extract tenant_id from x-tenant-id header
  let tenantIdentifier = req.headers["x-tenant-id"] as string | undefined

  // 2. OR extract from subdomain (e.g., tenant-a.example.com)
  if (!tenantIdentifier && req.hostname) {
    const subdomain = req.hostname.split(".")[0]
    if (subdomain && subdomain !== "www" && subdomain !== "localhost") {
      tenantIdentifier = subdomain
    }
  }

  if (!tenantIdentifier) {
    throw new Error(
      "Tenant ID not provided (x-tenant-id header or subdomain required)"
    )
  }

  // 3. Validate that the tenant exists
  const tenant = await validateTenant(req, tenantIdentifier)

  // 4. Return the context
  return {
    tenantId: tenant.id,
    tenantSlug: tenant.slug,
    tenantName: tenant.name,
  }
}

/**
 * Validate tenant exists and is active
 * Search by ID or slug, with Redis cache
 *
 * Cache Flow:
 * 1. Check Redis cache first (fast)
 * 2. If miss, query database
 * 3. Store in cache with 1-hour TTL
 */
async function validateTenant(req: MedusaRequest, identifier: string) {
  try {
    const tenantService = req.scope.resolve("tenantService")
    const tenantCache = req.scope.resolve("tenantCache")

    // 1. Check cache first
    const cachedTenant = await tenantCache.get(identifier)
    if (cachedTenant && cachedTenant.is_active) {
      // Cache hit
      return cachedTenant
    }

    // 2. Cache miss - query database
    let tenant = await tenantService
      .retrieve(identifier, {
        select: ["id", "slug", "name", "is_active"],
      })
      .catch(() => null)

    if (!tenant) {
      tenant = await tenantService
        .list(
          { slug: identifier, is_active: true },
          { select: ["id", "slug", "name", "is_active"], limit: 1 }
        )
        .then((result) => result[0] || null)
    }

    if (!tenant || !tenant.is_active) {
      throw new Error(`Tenant not found or inactive: ${identifier}`)
    }

    // 3. Store in cache for future requests
    await tenantCache.set(identifier, tenant)
    // Also cache by slug if different from identifier
    if (tenant.slug !== identifier) {
      await tenantCache.set(tenant.slug, tenant)
    }

    return tenant
  } catch (error) {
    throw new Error(
      `Failed to validate tenant: ${error instanceof Error ? error.message : String(error)}`
    )
  }
}

/**
 * TenantContextMiddleware
 * Resolves tenant from request and sets up:
 * 1. AsyncLocalStorage context for request isolation
 * 2. PostgreSQL session variable 'app.current_tenant'
 */
export function createTenantContextMiddleware(): MiddlewareHandler {
  return async (req: MedusaRequest, res: MedusaResponse, next: Function) => {
    try {
      // Resolve tenant from request (header/subdomain)
      const tenantContext = await resolveTenant(req)

      // Run the rest of the request within the tenant context
      await tenantAsyncLocalStorage.run(tenantContext, async () => {
        // Set the PostgreSQL session variable for RLS
        try {
          const database = req.scope.resolve("database")
          await database.raw(
            "SELECT set_config('app.current_tenant', $1, false)",
            [tenantContext.tenantId]
          )
        } catch (error) {
          console.error(
            "Failed to set PostgreSQL session variable:",
            error instanceof Error ? error.message : String(error)
          )
          throw new Error("Failed to initialize database session")
        }

        // Continue to next middleware
        next()
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error("TenantContextMiddleware error:", message)
      return res.status(403).json({
        error: "Tenant resolution failed",
        message,
      })
    }
  }
}

/**
 * Export tenant service provider for dependency injection
 * This allows the middleware to resolve the tenantService
 */
export const tenantServiceProvider = {
  resolve: "tenantService",
  lifetime: Lifetime.SINGLETON,
  useClass: require("../modules/tenant/service").default,
}
