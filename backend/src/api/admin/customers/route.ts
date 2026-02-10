import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest, requireRole } from "../../../api/tenant-auth-middleware"

/**
 * GET /admin/customers
 *
 * List Customers (Admin Only)
 *
 * Retrieves a paginated list of customers for the current tenant.
 * Supports search by email or name.
 *
 * Query Parameters:
 * - skip: Number of records to skip (default: 0)
 * - take: Number of records to return (default: 50, max: 100)
 * - search: Search by email or name (case-insensitive)
 * - sort: Sort field (email, created_at) (default: created_at)
 * - order: Sort order (asc, desc) (default: desc)
 *
 * Request:
 * GET /admin/customers?skip=0&take=50&search=john&sort=created_at&order=desc
 * Authorization: Bearer <admin_jwt_token>
 *
 * Response (200):
 * {
 *   success: true,
 *   customers: [
 *     {
 *       id: "uuid",
 *       email: "customer@example.com",
 *       role: "customer",
 *       metadata: {
 *         first_name: "John",
 *         last_name: "Doe"
 *       },
 *       total_orders: 5,
 *       total_spent: 1500.00,
 *       created_at: "2026-02-01T10:00:00Z"
 *     }
 *   ],
 *   pagination: {
 *     total: 100,
 *     skip: 0,
 *     take: 50,
 *     page: 1,
 *     pages: 2
 *   }
 * }
 *
 * Errors:
 * - 401 Unauthorized: Missing or invalid JWT token
 * - 403 Forbidden: User does not have admin role
 * - 400 Bad Request: Invalid pagination parameters
 * - 500 Internal Server Error: Database error
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `list_customers_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[List Customers] ${requestId} Processing customer list request`)

    // Step 1: Get authenticated admin user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[List Customers] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Verify user has admin role
    if (!["admin", "merchant"].includes(tenantAuth.role)) {
      logger.warn(
        `[List Customers] ${requestId} User ${tenantAuth.actorId} does not have admin role`
      )
      return res.status(403).json({
        error: "forbidden",
        message: "Admin access required",
      })
    }

    // Step 2: Parse pagination parameters
    const skip = Math.max(0, parseInt(req.query.skip as string) || 0)
    const take = Math.min(100, Math.max(1, parseInt(req.query.take as string) || 50))
    const search = (req.query.search as string)?.trim().toLowerCase() || ""
    const sort = (req.query.sort as string) || "created_at"
    const order = ((req.query.order as string) || "desc").toLowerCase()

    // Validate sort field
    const allowedSorts = ["email", "created_at", "first_name"]
    const sortField = allowedSorts.includes(sort) ? sort : "created_at"
    const orderBy = order === "asc" ? "ASC" : "DESC"

    logger.info(
      `[List Customers] ${requestId} Listing customers: skip=${skip}, take=${take}, search="${search}", sort=${sortField} ${orderBy}`
    )

    // Step 3: Build search query
    let whereClause = "u.tenant_id = $1 AND u.role = $2"
    const params: any[] = [tenantAuth.tenantId, "customer"]

    if (search) {
      whereClause += ` AND (LOWER(u.email) LIKE $${params.length + 1} OR LOWER(u.metadata->>'first_name') LIKE $${params.length + 1} OR LOWER(u.metadata->>'last_name') LIKE $${params.length + 1})`
      params.push(`%${search}%`)
    }

    // Step 4: Get total count
    const countResult = await database.query(
      `SELECT COUNT(*) as count FROM "user" u WHERE ${whereClause}`,
      params
    )

    const total = parseInt(countResult?.[0]?.count || "0")

    logger.debug(`[List Customers] ${requestId} Total customers matching search: ${total}`)

    // Step 5: Fetch paginated customers
    const sortMap: any = {
      email: "u.email",
      created_at: "u.created_at",
      first_name: "u.metadata->>'first_name'",
    }

    const customers = await database.query(
      `SELECT u.id, u.email, u.role, u.metadata, u.created_at,
              COUNT(o.id) as total_orders,
              COALESCE(SUM(CAST(o.total AS DECIMAL)), 0) as total_spent
       FROM "user" u
       LEFT JOIN "order" o ON o.customer_id = u.id AND o.tenant_id = u.tenant_id
       WHERE ${whereClause}
       GROUP BY u.id
       ORDER BY ${sortMap[sortField] || "u.created_at"} ${orderBy}
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, take, skip]
    )

    // Step 6: Format response
    const formattedCustomers = customers.map((customer: any) => ({
      id: customer.id,
      email: customer.email,
      role: customer.role,
      metadata: typeof customer.metadata === "string" ? JSON.parse(customer.metadata || "{}") : (customer.metadata || {}),
      total_orders: parseInt(customer.total_orders) || 0,
      total_spent: parseFloat(customer.total_spent) || 0,
      created_at: customer.created_at,
    }))

    const page = Math.floor(skip / take) + 1
    const pages = Math.ceil(total / take)

    logger.info(
      `[List Customers] ${requestId} Successfully retrieved ${formattedCustomers.length} customers`
    )

    // Step 7: Return paginated list
    return res.status(200).json({
      success: true,
      customers: formattedCustomers,
      pagination: {
        total,
        skip,
        take,
        page,
        pages,
      },
    })
  } catch (error: any) {
    logger.error(`[List Customers] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve customers",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
