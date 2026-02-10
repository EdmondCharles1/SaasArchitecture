import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * GET /admin/auth/me
 *
 * Get Current Admin/Merchant Profile
 *
 * Returns the authenticated admin or merchant user's profile information.
 * Requires valid JWT token in Authorization header with admin/merchant role.
 *
 * Request:
 * GET /admin/auth/me
 * Authorization: Bearer <jwt_token>
 *
 * Response (200):
 * {
 *   success: true,
 *   user: {
 *     id: "uuid",
 *     email: "admin@example.com",
 *     role: "admin",
 *     metadata: {
 *       first_name: "Jane",
 *       last_name: "Doe"
 *     },
 *     created_at: "2026-02-01T10:00:00Z",
 *     updated_at: "2026-02-01T10:00:00Z"
 *   }
 * }
 *
 * Errors:
 * - 401 Unauthorized: Missing or invalid JWT token
 * - 403 Forbidden: User does not have admin/merchant role
 * - 404 Not Found: User not found (shouldn't happen if token is valid)
 * - 500 Internal Server Error: Database error
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `admin_get_me_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Admin Get Me] ${requestId} Fetching current admin profile`)

    // Step 1: Get authenticated user from request
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Admin Get Me] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Verify user has admin/merchant role
    if (!["admin", "merchant"].includes(tenantAuth.role)) {
      logger.warn(
        `[Admin Get Me] ${requestId} User ${tenantAuth.actorId} does not have admin role`
      )
      return res.status(403).json({
        error: "forbidden",
        message: "You do not have permission to access admin panel",
      })
    }

    logger.info(
      `[Admin Get Me] ${requestId} Retrieving admin user ${tenantAuth.actorId} on tenant ${tenantAuth.tenantId}`
    )

    // Step 3: Fetch user record from database
    const userResult = await database.query(
      `SELECT id, email, role, metadata, created_at, updated_at FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role IN ($3, $4)
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "admin", "merchant"]
    )

    if (!userResult?.length) {
      logger.warn(
        `[Admin Get Me] ${requestId} Admin user not found: ${tenantAuth.actorId}`
      )
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const user = userResult[0]

    // Parse metadata if it's a string
    const metadata =
      typeof user.metadata === "string" ? JSON.parse(user.metadata) : user.metadata

    logger.info(
      `[Admin Get Me] ${requestId} Successfully retrieved admin user ${user.id}`
    )

    // Step 4: Return user profile
    return res.status(200).json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        metadata,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
    })
  } catch (error: any) {
    logger.error(`[Admin Get Me] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve user profile",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
