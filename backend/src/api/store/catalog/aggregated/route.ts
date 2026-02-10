import {
  MedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { getTenantIdFromRequest } from "../../../../utils/tenant-context"
import { TenantCache } from "../../../../api/tenant-cache"
import crypto from "crypto"

/**
 * GET /store/catalog/aggregated
 *
 * Optimized storefront catalog endpoint with Redis caching
 *
 * Features:
 * - Single optimized SQL query with joins
 * - Redis cache for fast retrieval (5-minute TTL)
 * - Full-text search support
 * - Inventory filtering
 * - Pagination with configurable limits
 * - Cache invalidation on product updates
 *
 * Query Parameters:
 * - search: Search in title/description (optional)
 * - in_stock: Only show products with inventory > 0 (optional, default: false)
 * - page: Page number (optional, default: 1)
 * - limit: Items per page (optional, default: 20, max: 100)
 *
 * Response:
 * - success: Boolean indicating success
 * - products: Array of published products
 * - pagination: Page info (page, limit, total, pages)
 * - cached: Boolean indicating if result was from cache
 * - requestId: Unique request identifier
 */
export const GET = async (
  req: MedusaRequest,
  res: MedusaResponse
) => {
  const tenantId = getTenantIdFromRequest(req)
  const logger = req.scope.resolve("logger")
  const db = req.scope.resolve("database")
  const redis = req.scope.resolve("redis")

  const requestId = `catalog_${Date.now()}_${Math.random()
    .toString(36)
    .substr(2, 9)}`

  try {
    // Extract query parameters
    const search = (req.query.search as string) || ""
    const inStock = (req.query.in_stock as string) === "true"
    const page = Math.max(1, parseInt(req.query.page as string) || 1)
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20))

    // Generate cache key based on filters
    const filterHash = crypto
      .createHash("md5")
      .update(
        JSON.stringify({
          search,
          inStock,
          page,
          limit,
        })
      )
      .digest("hex")

    const cacheKey = `catalog:${tenantId}:${filterHash}:${page}`

    logger.debug(
      `[Catalog] ${requestId} Request: search="${search}", in_stock=${inStock}, page=${page}, limit=${limit}`
    )

    // Try to get from cache
    let cachedResult = null
    try {
      const cached = await redis.get(cacheKey)
      if (cached) {
        cachedResult = JSON.parse(cached)
        logger.debug(`[Catalog] ${requestId} Cache HIT`)
      }
    } catch (cacheError) {
      logger.warn(
        `[Catalog] ${requestId} Cache read error: ${
          cacheError instanceof Error ? cacheError.message : String(cacheError)
        }`
      )
      // Continue without cache
    }

    if (cachedResult) {
      return res.json({
        success: true,
        products: cachedResult.products,
        pagination: cachedResult.pagination,
        cached: true,
        requestId,
      })
    }

    logger.debug(`[Catalog] ${requestId} Cache MISS, querying database`)

    // Build optimized query
    let whereClause = `
      WHERE p.tenant_id = $1
      AND p.status = 'published'
      AND p.deleted_at IS NULL
    `

    const params: any[] = [tenantId]

    if (inStock) {
      whereClause += ` AND p.inventory_quantity > 0`
    }

    if (search) {
      whereClause += ` AND (p.title ILIKE $${params.length + 1} OR p.description ILIKE $${params.length + 1})`
      params.push(`%${search}%`, `%${search}%`)
    }

    // Get total count
    const countQuery = `
      SELECT COUNT(*) as total
      FROM product p
      ${whereClause}
    `

    const countResult = await db.query(countQuery, params)
    const total = parseInt(countResult.rows[0].total)
    const pages = Math.ceil(total / limit)

    // Get paginated products
    const offset = (page - 1) * limit

    const productsQuery = `
      SELECT
        p.id,
        p.title,
        p.description,
        p.status,
        p.inventory_quantity,
        p.image_url,
        p.created_at,
        p.updated_at,
        COALESCE(
          jsonb_agg(DISTINCT jsonb_build_object(
            'id', pi.id,
            'url', pi.url,
            'alt_text', pi.alt_text
          )) FILTER (WHERE pi.id IS NOT NULL),
          '[]'::jsonb
        ) as images
      FROM product p
      LEFT JOIN product_image pi ON p.id = pi.product_id
      ${whereClause}
      GROUP BY p.id
      ORDER BY p.created_at DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `

    const productsResult = await db.query(productsQuery, [
      ...params,
      limit,
      offset,
    ])

    const products = productsResult.rows.map((product: any) => ({
      id: product.id,
      title: product.title,
      description: product.description,
      status: product.status,
      inventory_quantity: product.inventory_quantity,
      image_url: product.image_url,
      images: product.images || [],
      created_at: product.created_at,
      updated_at: product.updated_at,
    }))

    const pagination = {
      page,
      limit,
      total,
      pages,
    }

    // Cache result for 5 minutes
    const result = {
      products,
      pagination,
    }

    try {
      await redis.setex(cacheKey, 300, JSON.stringify(result))
      logger.debug(`[Catalog] ${requestId} Result cached for 300s`)
    } catch (cacheError) {
      logger.warn(
        `[Catalog] ${requestId} Cache write error: ${
          cacheError instanceof Error ? cacheError.message : String(cacheError)
        }`
      )
      // Continue - cache failure shouldn't fail the request
    }

    logger.info(
      `[Catalog] ${requestId} Success: returned ${products.length}/${total} products`
    )

    return res.json({
      success: true,
      products,
      pagination,
      cached: false,
      requestId,
    })
  } catch (error) {
    logger.error(
      `[Catalog] ${requestId} Error: ${
        error instanceof Error ? error.message : String(error)
      }`
    )

    return res.status(500).json({
      success: false,
      error: "catalog_fetch_failed",
      message: "Failed to fetch catalog",
      requestId,
    })
  }
}
