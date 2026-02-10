import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * POST /admin/auth/logout
 *
 * Admin/Merchant Logout Endpoint
 *
 * Logs out the authenticated admin or merchant user. Since JWT tokens are stateless,
 * the actual logout happens client-side by deleting the token.
 *
 * This endpoint serves to:
 * 1. Acknowledge the logout request
 * 2. Optionally invalidate the token on the server (future: token blacklist)
 * 3. Clear any server-side session data
 * 4. Log the logout event for security auditing
 *
 * Request:
 * POST /admin/auth/logout
 * Authorization: Bearer <jwt_token>
 *
 * Response (200):
 * {
 *   success: true,
 *   message: "Logged out successfully"
 * }
 *
 * Errors:
 * - 401 Unauthorized: Missing or invalid JWT token (optional - logout can be done client-side)
 * - 500 Internal Server Error: Server error
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  const requestId = `admin_logout_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Admin Logout] ${requestId} Processing admin logout request`)

    // Step 1: Get authenticated user from request (for audit logging)
    const tenantAuth = getTenantAuthFromRequest(req)

    if (tenantAuth && tenantAuth.verified) {
      logger.warn(
        `[Admin Logout] ${requestId} Admin user ${tenantAuth.actorId} (role: ${tenantAuth.role}) logging out from tenant ${tenantAuth.tenantId}`
      )
    } else {
      logger.debug(`[Admin Logout] ${requestId} Logout request without authentication (client-side logout)`)
    }

    // Step 2: Future enhancement - Token blacklist for immediate session termination
    // In a future phase, we can add token blacklist support in Redis:
    // - Extract token from Authorization header
    // - Add token to Redis blacklist with expiration = token exp time
    // - Check blacklist in tenant-auth-middleware before processing admin requests
    // This enables server-side invalidation for security-sensitive operations
    // (e.g., admin can logout and token becomes immediately invalid)

    logger.info(`[Admin Logout] ${requestId} Admin logout completed successfully`)

    // Step 3: Return success response
    return res.status(200).json({
      success: true,
      message: "Logged out successfully",
      requestId,
    })
  } catch (error: any) {
    logger.error(`[Admin Logout] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "logout_failed",
      message: error.message || "Logout failed. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Authentication is optional for logout (client-side logout is valid)
 */
export const AUTHENTICATE = false
