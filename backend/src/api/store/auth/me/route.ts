import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * GET /store/auth/me
 *
 * Get Current Customer Profile
 *
 * Returns the authenticated customer's profile information.
 * Requires valid JWT token in Authorization header.
 *
 * Request:
 * GET /store/auth/me
 * Authorization: Bearer <jwt_token>
 *
 * Response (200):
 * {
 *   success: true,
 *   user: {
 *     id: "uuid",
 *     email: "customer@example.com",
 *     role: "customer",
 *     metadata: {
 *       first_name: "John",
 *       last_name: "Doe"
 *     },
 *     created_at: "2026-02-01T10:00:00Z",
 *     updated_at: "2026-02-01T10:00:00Z"
 *   }
 * }
 *
 * Errors:
 * - 401 Unauthorized: Missing or invalid JWT token
 * - 404 Not Found: User not found (shouldn't happen if token is valid)
 * - 500 Internal Server Error: Database error
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `get_me_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Get Me] ${requestId} Fetching current user profile`)

    // Step 1: Get authenticated user from request
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Get Me] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    logger.info(
      `[Get Me] ${requestId} Retrieving user ${tenantAuth.actorId} on tenant ${tenantAuth.tenantId}`
    )

    // Step 2: Fetch user record from database
    const userResult = await database.query(
      `SELECT id, email, role, metadata, created_at, updated_at FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      logger.warn(
        `[Get Me] ${requestId} User not found: ${tenantAuth.actorId}`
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

    logger.info(`[Get Me] ${requestId} Successfully retrieved user ${user.id}`)

    // Step 3: Return user profile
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
    logger.error(`[Get Me] ${requestId} Error: ${error.message}`)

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
