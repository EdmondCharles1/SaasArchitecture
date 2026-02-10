import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { uploadMiddleware, getFileFromRequest, generateSafeFilename } from "../../upload-middleware"
import { getTenantContext } from "../../tenant-context"
import { createTenantAuthMiddleware, requireRole } from "../../tenant-auth-middleware"

/**
 * Admin Product Management Endpoints
 *
 * Routes:
 * - POST /admin/products - Create product (with optional image)
 * - GET /admin/products - List products (paginated, filtered, searchable)
 *
 * Authentication: Required (JWT token with admin/merchant role)
 * Tenant Context: Required (x-tenant-id header or subdomain)
 */

/**
 * GET /admin/products
 *
 * List all products for current tenant
 * Supports filtering, searching, and pagination
 *
 * Query Parameters:
 * - status: "draft" | "published" | "archived" (optional)
 * - search: Search in title/description (optional)
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 20, max: 100)
 *
 * Response: {
 *   "success": true,
 *   "products": [...],
 *   "pagination": { "page": 1, "limit": 20, "total": 100 },
 *   "requestId": "list_..."
 * }
 */
export const GET = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_products_list_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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

      // Parse query parameters
      const status = (req.query.status as string) || undefined
      const search = (req.query.search as string) || undefined
      const page = parseInt((req.query.page as string) || "1")
      const limit = Math.min(100, parseInt((req.query.limit as string) || "20"))

      logger.info(`[Admin Products] ${requestId} Listing for tenant: ${tenantId}`)

      // Get product service
      const productService = req.scope.resolve("productService")

      // List products
      const { products, count } = await productService.listProducts(
        tenantId,
        { status: status as any, search, minInventory: undefined },
        { page, limit }
      )

      return res.json({
        success: true,
        products,
        pagination: {
          page,
          limit,
          total: count,
          pages: Math.ceil(count / limit),
        },
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Products] ${requestId} List failed: ${error.message}`)

      return res.status(500).json({
        error: "product_list_failed",
        message: error.message || "Failed to list products",
        requestId,
      })
    }
  },
]

/**
 * POST /admin/products
 *
 * Create a new product with optional image
 *
 * Request Body (multipart/form-data):
 * - title: string (required)
 * - description: string (optional)
 * - status: "draft" | "published" | "archived" (default: "draft")
 * - inventory_quantity: number (default: 0)
 * - image: File (optional, max 5MB, image types only)
 *
 * Response: {
 *   "success": true,
 *   "product": {...},
 *   "message": "Product created successfully",
 *   "requestId": "create_..."
 * }
 */
export const POST = [
  createTenantAuthMiddleware(),
  requireRole("admin", "merchant"),
  uploadMiddleware.single("image"),
  async (req: MedusaRequest, res: MedusaResponse) => {
    const requestId = `admin_products_create_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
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

      // Parse request body
      const { title, description, status, inventory_quantity } = req.body

      // Validate required fields
      if (!title || title.trim().length === 0) {
        return res.status(400).json({
          error: "invalid_request",
          message: "Product title is required",
          requestId,
        })
      }

      logger.info(`[Admin Products] ${requestId} Creating product: "${title}", tenant: ${tenantId}`)

      // Get services
      const productService = req.scope.resolve("productService")
      const spacesClient = req.scope.resolve("spacesClient")

      // Handle image upload if provided
      let imageUrl: string | null = null

      const file = getFileFromRequest(req)
      if (file) {
        try {
          logger.debug(
            `[Admin Products] ${requestId} Uploading image: ${file.originalname} (${file.size} bytes)`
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

          imageUrl = upload.url

          logger.info(`[Admin Products] ${requestId} Image uploaded: ${imageUrl}`)
        } catch (uploadError: any) {
          logger.warn(
            `[Admin Products] ${requestId} Image upload failed: ${uploadError.message}. Continuing without image.`
          )
          // Continue without image - don't fail the entire request
        }
      }

      // Create product
      const product = await productService.createProduct(
        {
          title,
          description: description || undefined,
          status: (status as any) || "draft",
          inventory_quantity: inventory_quantity ? parseInt(inventory_quantity) : 0,
          image_url: imageUrl,
        },
        tenantId
      )

      logger.info(
        `[Admin Products] ${requestId} Product created: ${product.id}, image: ${imageUrl ? "yes" : "no"}`
      )

      return res.status(201).json({
        success: true,
        product,
        message: "Product created successfully",
        requestId,
      })
    } catch (error: any) {
      logger.error(`[Admin Products] ${requestId} Create failed: ${error.message}`)

      return res.status(500).json({
        error: "product_create_failed",
        message: error.message || "Failed to create product",
        requestId,
      })
    }
  },
]
