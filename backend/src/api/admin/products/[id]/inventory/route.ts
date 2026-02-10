import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantContext } from "../../../../tenant-context"
import { createTenantAuthMiddleware, requireRole } from "../../../../tenant-auth-middleware"

/**
 * Admin Product Inventory Endpoint
 *
 * Route:
 * - PATCH /admin/products/:id/inventory - Update inventory quantity
 *
 * Authentication: Required (JWT token with admin/merchant role)
 * Tenant Context: Required (x-tenant-id header or subdomain)
 */

/**
 * PATCH /admin/products/:id/inventory
 *
 * Update product inventory to an absolute quantity
 *
 * Request Body (JSON):
 * {
 *   "quantity": number (>= 0, required)
 * }
 *
 * Response: {
 *   "success": true,
 *   "product": {...},
 *   "message": "Inventory updated successfully",
 *   "requestId": "inventory_..."
 * }
 *
 * Errors:
 * - 400: Invalid quantity (negative or invalid type)
 * - 404: Product not found
 * - 500: Server error
 */
export const PATCH = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_inventory_patch_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

    try {
      // Get tenant context
      const tenantContext = getTenantContext()
      if (!tenantContext) {
        return res.status(403).json({
          error: "missing_tenant_context",
          message: "Tenant context is required",
          requestId,
        })
      }

      const tenantId = tenantContext.tenantId
      const productId = req.params.id

      // Parse and validate request body
      const { quantity } = req.body

      if (quantity === undefined || quantity === null) {
        return res.status(400).json({
          error: "invalid_request",
          message: "Quantity is required",
          requestId,
        })
      }

      // Validate quantity is a number
      const qty = typeof quantity === "string" ? parseInt(quantity) : quantity

      if (!Number.isInteger(qty)) {
        return res.status(400).json({
          error: "invalid_request",
          message: "Quantity must be an integer",
          requestId,
        })
      }

      if (qty < 0) {
        return res.status(400).json({
          error: "invalid_request",
          message: "Quantity cannot be negative",
          requestId,
        })
      }

      logger.info(
        `[Admin Inventory] ${requestId} Updating inventory: product=${productId}, qty=${qty}, tenant=${tenantId}`
      )

      // Get services
      const productService = req.scope.resolve("productService")

      // Validate product exists
      const product = await productService.getProduct(productId, tenantId)
      if (!product) {
        return res.status(404).json({
          error: "product_not_found",
          message: "Product not found or access denied",
          requestId,
        })
      }

      // Update inventory
      const updated = await productService.updateInventory(productId, qty, tenantId)

      logger.info(
        `[Admin Inventory] ${requestId} Inventory updated: product=${productId}, qty=${updated.inventory_quantity}`
      )

      return res.json({
        success: true,
        product: updated,
        message: "Inventory updated successfully",
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Inventory] ${requestId} Update failed: ${error.message}`)

      return res.status(500).json({
        error: "inventory_update_failed",
        message: error.message || "Failed to update inventory",
        requestId,
      })
    }
  },
]
