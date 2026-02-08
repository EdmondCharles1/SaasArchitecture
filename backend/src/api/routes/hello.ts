import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { getTenantContext } from "../tenant-context"

/**
 * Example route showing tenant context usage
 * GET /hello
 *
 * Example request:
 * curl -H "x-tenant-id: 550e8400-e29b-41d4-a716-446655440000" http://localhost:9000/hello
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const tenantContext = getTenantContext()

  if (!tenantContext) {
    return res.status(403).json({
      error: "Tenant context not found",
      message: "Please provide x-tenant-id header or use tenant subdomain",
    })
  }

  return res.json({
    message: "Hello from multi-tenant API",
    tenant: {
      id: tenantContext.tenantId,
      slug: tenantContext.tenantSlug,
      name: tenantContext.tenantName,
    },
    note: "All database queries for this request are automatically filtered by RLS policy",
  })
}
