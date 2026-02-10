import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantContext } from "../../tenant-context"

/**
 * Public Store Product Endpoints
 *
 * Routes:
 * - GET /store/products - List published products (public, paginated)
 *
 * Authentication: Not required
 * Tenant Context: Required (x-tenant-id header or subdomain)
 *
 * Note: Only returns products with status="published" and inventory_quantity > 0
 */

/**
 * GET /store/products
 *
 * List all published products available for customers
 * Filtered by current tenant, only published status, searchable
 *
 * Query Parameters:
 * - search: Search in title/description (optional)
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 20, max: 100)
 * - in_stock: Only show products with inventory > 0 (default: false)
 *
 * Response: {
 *   "success": true,
 *   "products": [...],
 *   "pagination": { "page": 1, "limit": 20, "total": 100 },
 *   "requestId": "list_..."
 * }
 *
 * Notes:
 * - Images are included for product display
 * - Inventory quantity is shown (customers can see stock status)
 * - Product metadata is not included (admin only)
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const requestId = `store_products_list_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    // Get tenant context
    const tenantContext = getTenantContext()
    if (!tenantContext) {
      return res.status(403).json({
        error: "missing_tenant_context",
        message: "Tenant context is required. Please provide x-tenant-id header or use subdomain.",
        requestId,
      })
    }

    const tenantId = tenantContext.tenantId

    // Parse query parameters
    const search = (req.query.search as string) || undefined
    const page = Math.max(1, parseInt((req.query.page as string) || "1"))
    const limit = Math.min(100, parseInt((req.query.limit as string) || "20"))
    const inStock = req.query.in_stock === "true"

    logger.info(`[Store Products] ${requestId} Listing published products, tenant: ${tenantId}`)

    // Get product service
    const productService = req.scope.resolve("productService")

    // List only published products
    const filters: any = {
      status: "published",
      search,
    }

    // If in_stock filter enabled, only show products with inventory > 0
    if (inStock) {
      filters.minInventory = 1
    }

    const { products, count } = await productService.listProducts(tenantId, filters, {
      page,
      limit,
    })

    logger.info(`[Store Products] ${requestId} Listed ${products.length} published products`)

    return res.json({
      success: true,
      products: products.map((p) => ({
        id: p.id,
        title: p.title,
        description: p.description,
        status: p.status,
        inventory_quantity: p.inventory_quantity,
        image_url: p.image_url,
        created_at: p.created_at,
        updated_at: p.updated_at,
      })),
      pagination: {
        page,
        limit,
        total: count,
        pages: Math.ceil(count / limit),
      },
      requestId,
    })
  } catch (error: any) {
    logger.error(`[Store Products] ${requestId} List failed: ${error.message}`)

    return res.status(500).json({
      error: "product_list_failed",
      message: error.message || "Failed to list products",
      requestId,
    })
  }
}
