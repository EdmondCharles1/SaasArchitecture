import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { assertTenantContext } from "../../../api/tenant-context"

/**
 * POST /store/auth/reset-password
 *
 * Reset Password with Token
 *
 * Completes the password reset flow by validating the reset token
 * and updating the user's password.
 *
 * Request Body:
 * {
 *   token: "ABC123",
 *   email: "customer@example.com",
 *   password: "newSecurePassword"
 * }
 *
 * Response (200):
 * {
 *   success: true,
 *   message: "Password has been reset successfully. You can now login with your new password."
 * }
 *
 * Errors:
 * - 400 Bad Request: Missing fields, weak password, invalid token
 * - 403 Forbidden: No tenant context
 * - 404 Not Found: Token not found or expired
 * - 500 Internal Server Error: Database error
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const authService = req.scope.resolve("authService") // MedusaJS auth module

  const requestId = `reset_pwd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Reset Password] ${requestId} Starting password reset`)

    // Step 1: Validate tenant context
    let tenantContext
    try {
      tenantContext = assertTenantContext()
    } catch (error) {
      logger.warn(`[Reset Password] ${requestId} Missing tenant context`)
      return res.status(403).json({
        error: "missing_tenant_context",
        message: "Tenant context required. Please provide x-tenant-id header.",
      })
    }

    // Step 2: Validate input
    const { token, email, password } = req.body

    if (!token || !email || !password) {
      logger.warn(`[Reset Password] ${requestId} Missing required fields`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Token, email, and password are required",
      })
    }

    // Validate email format
    if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      logger.warn(`[Reset Password] ${requestId} Invalid email format: ${email}`)
      return res.status(400).json({
        error: "invalid_email",
        message: "Please provide a valid email address",
      })
    }

    // Validate password strength (minimum 8 characters)
    if (password.length < 8) {
      return res.status(400).json({
        error: "weak_password",
        message: "Password must be at least 8 characters long",
      })
    }

    logger.info(
      `[Reset Password] ${requestId} Attempting password reset for ${email} with token ${token.substring(0, 3)}...`
    )

    // Step 3: Validate reset token
    const tokenResult = await database.query(
      `SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at, u.email
       FROM password_reset_tokens prt
       JOIN "user" u ON prt.user_id = u.id
       WHERE prt.token = $1
       AND prt.tenant_id = $2
       AND u.email = $3
       LIMIT 1`,
      [token, tenantContext.tenantId, email]
    )

    if (!tokenResult?.length) {
      logger.warn(
        `[Reset Password] ${requestId} Invalid or missing reset token for ${email}`
      )
      return res.status(400).json({
        error: "invalid_token",
        message: "Invalid or expired reset token",
      })
    }

    const tokenData = tokenResult[0]
    const userId = tokenData.user_id

    logger.info(`[Reset Password] ${requestId} Token found for user ${userId}`)

    // Step 4: Check if token has expired
    if (new Date(tokenData.expires_at) < new Date()) {
      logger.warn(`[Reset Password] ${requestId} Reset token has expired`)
      return res.status(400).json({
        error: "token_expired",
        message: "Reset token has expired. Please request a new password reset.",
      })
    }

    // Step 5: Check if token has already been used
    if (tokenData.used_at) {
      logger.warn(
        `[Reset Password] ${requestId} Reset token has already been used`
      )
      return res.status(400).json({
        error: "token_already_used",
        message: "This reset token has already been used. Please request a new password reset.",
      })
    }

    logger.info(`[Reset Password] ${requestId} Token is valid and unused`)

    // Step 6: Update user password via MedusaJS AuthService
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
        [email, "emailpass", tenantContext.tenantId]
      )

      if (!authIdentities?.length) {
        logger.error(`[Reset Password] ${requestId} Auth identity not found for ${email}`)
        return res.status(400).json({
          error: "invalid_token",
          message: "Invalid or expired reset token",
        })
      }

      const authIdentity = authIdentities[0]

      // Update password via MedusaJS
      await authService.updateAuthIdentities({
        id: authIdentity.id,
        provider: {
          strategy: "emailpass",
          password: password,
        },
      })

      logger.info(`[Reset Password] ${requestId} Password updated successfully for user ${userId}`)
    } catch (error: any) {
      logger.error(
        `[Reset Password] ${requestId} Failed to update password: ${error.message}`
      )
      return res.status(500).json({
        error: "password_update_failed",
        message: "Failed to update password. Please try again.",
      })
    }

    // Step 7: Mark reset token as used
    try {
      await database.query(
        `UPDATE password_reset_tokens
         SET used_at = NOW(), updated_at = NOW()
         WHERE id = $1`,
        [tokenData.id]
      )

      logger.info(`[Reset Password] ${requestId} Reset token marked as used`)
    } catch (error: any) {
      logger.error(
        `[Reset Password] ${requestId} Failed to mark token as used: ${error.message}`
      )
      // Don't fail the response - password was already updated
    }

    // Step 8: Clean up other reset tokens for this user
    try {
      await database.query(
        `DELETE FROM password_reset_tokens
         WHERE user_id = $1
         AND tenant_id = $2
         AND id != $3`,
        [userId, tenantContext.tenantId, tokenData.id]
      )

      logger.debug(`[Reset Password] ${requestId} Cleaned up other reset tokens`)
    } catch (error: any) {
      logger.debug(`[Reset Password] ${requestId} Could not cleanup tokens: ${error.message}`)
    }

    logger.info(`[Reset Password] ${requestId} Password reset completed successfully for ${email}`)

    // Step 9: Return success response
    return res.status(200).json({
      success: true,
      message: "Password has been reset successfully. You can now login with your new password.",
    })
  } catch (error: any) {
    logger.error(`[Reset Password] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "reset_failed",
      message: error.message || "Password reset failed. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Allow public access (no authentication required for password reset)
 */
export const AUTHENTICATE = false
