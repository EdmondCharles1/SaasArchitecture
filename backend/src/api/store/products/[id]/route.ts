import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantContext } from "../../../tenant-context"

/**
 * Public Store Product Detail Endpoint
 *
 * Route:
 * - GET /store/products/:id - Get product details (public)
 *
 * Authentication: Not required
 * Tenant Context: Required (x-tenant-id header or subdomain)
 *
 * Note: Only returns product if status="published"
 */

/**
 * GET /store/products/:id
 *
 * Retrieve a specific published product for display in storefront
 *
 * Response (if published): {
 *   "success": true,
 *   "product": {...},
 *   "requestId": "get_..."
 * }
 *
 * Response (if not published): {
 *   "error": "product_not_found",
 *   "message": "Product not found",
 *   "requestId": "get_..."
 * }
 *
 * Notes:
 * - Only published products are shown
 * - Draft and archived products return 404
 * - Inventory quantity is shown (customers can see stock)
 * - No metadata or admin fields are returned
 */
export const GET = async (req: MedusaRequest, res: MedusaResponse) => {
  const requestId = `store_product_get_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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
    const productId = req.params.id

    logger.debug(`[Store Product] ${requestId} Getting published product: ${productId}, tenant: ${tenantId}`)

    // Get product service
    const productService = req.scope.resolve("productService")

    // Get product
    const product = await productService.getProduct(productId, tenantId)

    // Only return if published
    if (!product || product.status !== "published") {
      logger.warn(
        `[Store Product] ${requestId} Product not found or not published: ${productId}`
      )

      return res.status(404).json({
        error: "product_not_found",
        message: "Product not found",
        requestId,
      })
    }

    logger.info(`[Store Product] ${requestId} Product found: ${product.id}`)

    // Return public product fields only
    return res.json({
      success: true,
      product: {
        id: product.id,
        title: product.title,
        description: product.description,
        status: product.status,
        inventory_quantity: product.inventory_quantity,
        image_url: product.image_url,
        created_at: product.created_at,
        updated_at: product.updated_at,
      },
      requestId,
    })
  } catch (error: any) {
    logger.error(`[Store Product] ${requestId} Get failed: ${error.message}`)

    return res.status(500).json({
      error: "product_get_failed",
      message: error.message || "Failed to get product",
      requestId,
    })
  }
}
