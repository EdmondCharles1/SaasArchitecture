import { AsyncLocalStorage } from "async_hooks"

export interface TenantContext {
  tenantId: string
  tenantSlug: string
  tenantName: string
}

/**
 * AsyncLocalStorage for per-request tenant isolation
 * Ensures each request has its own isolated tenant context
 */
export const tenantAsyncLocalStorage = new AsyncLocalStorage<TenantContext>()

/**
 * Retrieve the current tenant context
 * Returns undefined if no context is set
 */
export function getTenantContext(): TenantContext | undefined {
  return tenantAsyncLocalStorage.getStore()
}

/**
 * Assert that tenant context exists
 * Throws error if context not found
 */
export function assertTenantContext(): TenantContext {
  const context = getTenantContext()
  if (!context) {
    throw new Error(
      "Tenant context not found. TenantContextMiddleware not applied."
    )
  }
  return context
}
