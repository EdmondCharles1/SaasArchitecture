import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { uploadMiddleware, getFileFromRequest, generateSafeFilename } from "../../../upload-middleware"
import { getTenantContext } from "../../../tenant-context"
import { createTenantAuthMiddleware, requireRole } from "../../../tenant-auth-middleware"

/**
 * Admin Individual Product Endpoints
 *
 * Routes:
 * - GET /admin/products/:id - Get product details
 * - PUT /admin/products/:id - Update product (with optional new image)
 * - DELETE /admin/products/:id - Soft delete product
 *
 * Authentication: Required (JWT token with admin/merchant role)
 * Tenant Context: Required (x-tenant-id header or subdomain)
 */

/**
 * GET /admin/products/:id
 *
 * Retrieve a specific product with full details
 *
 * Response: {
 *   "success": true,
 *   "product": {...},
 *   "requestId": "get_..."
 * }
 */
export const GET = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_product_get_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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

      logger.debug(`[Admin Product] ${requestId} Getting product: ${productId}, tenant: ${tenantId}`)

      // Get product service
      const productService = req.scope.resolve("productService")

      // Get product
      const product = await productService.getProduct(productId, tenantId)

      if (!product) {
        return res.status(404).json({
          error: "product_not_found",
          message: "Product not found or access denied",
          requestId,
        })
      }

      return res.json({
        success: true,
        product,
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Product] ${requestId} Get failed: ${error.message}`)

      return res.status(500).json({
        error: "product_get_failed",
        message: error.message || "Failed to get product",
        requestId,
      })
    }
  },
]

/**
 * PUT /admin/products/:id
 *
 * Update a product (with optional new image)
 *
 * Request Body (multipart/form-data or JSON):
 * - title: string (optional)
 * - description: string (optional)
 * - status: "draft" | "published" | "archived" (optional)
 * - image: File (optional, max 5MB, image types only)
 *
 * If new image provided:
 * - Old image is kept in Spaces (for audit trail)
 * - New image URL replaces old image_url in product
 *
 * Response: {
 *   "success": true,
 *   "product": {...},
 *   "message": "Product updated successfully",
 *   "requestId": "update_..."
 * }
 */
export const PUT = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  uploadMiddleware.single("image"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_product_update_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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

      // Parse request body
      const { title, description, status } = req.body

      logger.info(`[Admin Product] ${requestId} Updating product: ${productId}, tenant: ${tenantId}`)

      // Get services
      const productService = req.scope.resolve("productService")
      const spacesClient = req.scope.resolve("spacesClient")

      // Validate product exists and belongs to tenant
      const product = await productService.getProduct(productId, tenantId)
      if (!product) {
        return res.status(404).json({
          error: "product_not_found",
          message: "Product not found or access denied",
          requestId,
        })
      }

      // Build update object
      const updateData: any = {}

      if (title) updateData.title = title
      if (description !== undefined) updateData.description = description
      if (status) updateData.status = status

      // Handle image upload if provided
      const file = getFileFromRequest(req)
      if (file) {
        try {
          logger.debug(
            `[Admin Product] ${requestId} Uploading new image: ${file.originalname} (${file.size} bytes)`
          )

          // Generate safe filename
          const filename = generateSafeFilename(file.originalname, "product")

          // Upload to Spaces
          const upload = await spacesClient.uploadFile(
            file.buffer,
            `products/${filename}`,
            file.mimetype,
            tenantId
          )

          updateData.image_url = upload.url

          logger.info(`[Admin Product] ${requestId} New image uploaded: ${upload.url}`)
        } catch (uploadError: any) {
          logger.warn(
            `[Admin Product] ${requestId} Image upload failed: ${uploadError.message}. Continuing without image update.`
          )
          // Continue without image update - don't fail the entire request
        }
      }

      // If no updates, return existing product
      if (Object.keys(updateData).length === 0) {
        return res.json({
          success: true,
          product,
          message: "No changes provided",
          requestId,
        })
      }

      // Update product
      const updated = await productService.updateProduct(productId, updateData, tenantId)

      logger.info(`[Admin Product] ${requestId} Product updated: ${productId}`)

      return res.json({
        success: true,
        product: updated,
        message: "Product updated successfully",
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Product] ${requestId} Update failed: ${error.message}`)

      return res.status(500).json({
        error: "product_update_failed",
        message: error.message || "Failed to update product",
        requestId,
      })
    }
  },
]

/**
 * DELETE /admin/products/:id
 *
 * Soft delete a product (marks with deleted_at timestamp)
 *
 * Does NOT delete image from Spaces (kept for audit trail)
 *
 * Response: {
 *   "success": true,
 *   "message": "Product deleted successfully",
 *   "requestId": "delete_..."
 * }
 */
export const DELETE = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_product_delete_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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

      logger.info(`[Admin Product] ${requestId} Deleting product: ${productId}, tenant: ${tenantId}`)

      // Get product service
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

      // Soft delete
      await productService.deleteProduct(productId, tenantId)

      logger.info(`[Admin Product] ${requestId} Product deleted: ${productId}`)

      return res.json({
        success: true,
        message: "Product deleted successfully",
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Product] ${requestId} Delete failed: ${error.message}`)

      return res.status(500).json({
        error: "product_delete_failed",
        message: error.message || "Failed to delete product",
        requestId,
      })
    }
  },
]
