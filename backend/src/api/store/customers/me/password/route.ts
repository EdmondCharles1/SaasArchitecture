import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * PUT /store/customers/me/password
 *
 * Change Password (Authenticated)
 *
 * Allows authenticated customers to change their password.
 * Requires providing the current password for verification.
 *
 * Request:
 * PUT /store/customers/me/password
 * Authorization: Bearer <jwt_token>
 * {
 *   current_password: "oldPassword",
 *   new_password: "newSecurePassword"
 * }
 *
 * Response (200):
 * {
 *   success: true,
 *   message: "Password changed successfully"
 * }
 *
 * Errors:
 * - 400 Bad Request: Missing fields, weak password
 * - 401 Unauthorized: Invalid current password OR missing JWT token
 * - 403 Forbidden: Tenant mismatch
 * - 500 Internal Server Error: Database error
 */
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const authService = req.scope.resolve("authService") // MedusaJS auth module
  const tenantAuthService = req.scope.resolve("tenantAuthService")

  const requestId = `change_pwd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Change Password] ${requestId} Starting password change`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Change Password] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Verify user is a customer
    if (tenantAuth.role !== "customer") {
      logger.warn(
        `[Change Password] ${requestId} User ${tenantAuth.actorId} is not a customer`
      )
      return res.status(403).json({
        error: "forbidden",
        message: "Only customers can use this endpoint",
      })
    }

    logger.info(
      `[Change Password] ${requestId} Processing password change for user ${tenantAuth.actorId}`
    )

    // Step 2: Validate input
    const { current_password, new_password } = req.body

    if (!current_password || !new_password) {
      logger.warn(`[Change Password] ${requestId} Missing required fields`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Current password and new password are required",
      })
    }

    // Validate new password strength
    if (new_password.length < 8) {
      return res.status(400).json({
        error: "weak_password",
        message: "New password must be at least 8 characters long",
      })
    }

    // Prevent using same password
    if (current_password === new_password) {
      return res.status(400).json({
        error: "same_password",
        message: "New password must be different from current password",
      })
    }

    // Step 3: Get user email for authentication verification
    const userResult = await database.query(
      `SELECT email FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      logger.warn(`[Change Password] ${requestId} User not found: ${tenantAuth.actorId}`)
      return res.status(401).json({
        error: "unauthorized",
        message: "User not found",
      })
    }

    const user = userResult[0]
    const email = user.email

    logger.info(`[Change Password] ${requestId} Verifying current password for ${email}`)

    // Step 4: Verify current password by authenticating with it
    try {
      const { authIdentity } = await tenantAuthService.authenticateWithTenant({
        email,
        password: current_password,
        tenantId: tenantAuth.tenantId,
        provider: "emailpass",
      })

      logger.info(`[Change Password] ${requestId} Current password verified`)
    } catch (error: any) {
      logger.warn(
        `[Change Password] ${requestId} Current password verification failed for ${email}`
      )
      return res.status(401).json({
        error: "invalid_password",
        message: "Current password is incorrect",
      })
    }

    // Step 5: Update password via MedusaJS AuthService
    try {
      // Get the auth identity for this user
      const authIdentities = await database.query(
        `SELECT id FROM auth_identity
         WHERE id IN (
           SELECT auth_identity_id FROM provider_identity
           WHERE entity_id = $1
           AND provider = $2
           AND tenant_id = $3
         )
         LIMIT 1`,
        [email, "emailpass", tenantAuth.tenantId]
      )

      if (!authIdentities?.length) {
        logger.error(
          `[Change Password] ${requestId} Auth identity not found for ${email}`
        )
        return res.status(500).json({
          error: "password_update_failed",
          message: "Failed to update password. Please try again.",
        })
      }

      const authIdentity = authIdentities[0]

      // Update password via MedusaJS
      await authService.updateAuthIdentities({
        id: authIdentity.id,
        provider: {
          strategy: "emailpass",
          password: new_password,
        },
      })

      logger.info(
        `[Change Password] ${requestId} Password updated successfully for user ${tenantAuth.actorId}`
      )
    } catch (error: any) {
      logger.error(
        `[Change Password] ${requestId} Failed to update password: ${error.message}`
      )
      return res.status(500).json({
        error: "password_update_failed",
        message: "Failed to update password. Please try again.",
      })
    }

    logger.info(
      `[Change Password] ${requestId} Password change completed successfully for ${email}`
    )

    // Step 6: Return success response
    return res.status(200).json({
      success: true,
      message: "Password changed successfully",
    })
  } catch (error: any) {
    logger.error(`[Change Password] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "change_password_failed",
      message: error.message || "Failed to change password. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
