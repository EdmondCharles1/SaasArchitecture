import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { assertTenantContext } from "../../../api/tenant-context"

/**
 * POST /store/auth/forgot-password
 *
 * Request Password Reset
 *
 * Initiates a password reset flow by generating a reset token.
 * The token is valid for 1 hour and can be used once.
 *
 * For security:
 * - Does NOT reveal if email exists or not (no email enumeration)
 * - Always returns 200 success for both existing and non-existing emails
 * - In production, email should be sent with reset link
 *
 * Request Body:
 * {
 *   email: "customer@example.com"
 * }
 *
 * Response (200):
 * {
 *   success: true,
 *   message: "If an account exists with this email, a password reset link has been sent."
 * }
 *
 * Errors:
 * - 400 Bad Request: Missing email
 * - 403 Forbidden: No tenant context
 * - 500 Internal Server Error: Database error
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `forgot_pwd_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Forgot Password] ${requestId} Starting password reset request`)

    // Step 1: Validate tenant context
    let tenantContext
    try {
      tenantContext = assertTenantContext()
    } catch (error) {
      logger.warn(`[Forgot Password] ${requestId} Missing tenant context`)
      return res.status(403).json({
        error: "missing_tenant_context",
        message: "Tenant context required. Please provide x-tenant-id header.",
      })
    }

    // Step 2: Validate input
    const { email } = req.body

    if (!email) {
      logger.warn(`[Forgot Password] ${requestId} Missing email in request`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Email is required",
      })
    }

    // Validate email format
    if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      logger.warn(`[Forgot Password] ${requestId} Invalid email format: ${email}`)
      // Still return 200 for security (no email enumeration)
      return res.status(200).json({
        success: true,
        message: "If an account exists with this email, a password reset link has been sent.",
      })
    }

    logger.info(
      `[Forgot Password] ${requestId} Processing password reset for ${email} on tenant ${tenantContext.tenantId}`
    )

    // Step 3: Check if user exists (without revealing existence)
    const userResult = await database.query(
      `SELECT id FROM "user"
       WHERE email = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [email, tenantContext.tenantId, "customer"]
    )

    // Always return success message, regardless of whether user exists
    if (!userResult?.length) {
      logger.info(
        `[Forgot Password] ${requestId} User not found for ${email} (no error revealed for security)`
      )
      // Still return success to prevent email enumeration
      return res.status(200).json({
        success: true,
        message: "If an account exists with this email, a password reset link has been sent.",
      })
    }

    const user = userResult[0]

    logger.info(`[Forgot Password] ${requestId} User found: ${user.id}`)

    // Step 4: Generate reset token (6-character alphanumeric)
    const resetToken = Math.random()
      .toString(36)
      .substring(2, 8)
      .toUpperCase()
      .padEnd(6, "0")

    const expiresAt = new Date(Date.now() + 60 * 60 * 1000) // 1 hour from now

    logger.info(
      `[Forgot Password] ${requestId} Generated reset token for user ${user.id}`
    )

    // Step 5: Delete old unused reset tokens for this user
    await database.query(
      `DELETE FROM password_reset_tokens
       WHERE user_id = $1
       AND tenant_id = $2
       AND used_at IS NULL`,
      [user.id, tenantContext.tenantId]
    )

    logger.debug(`[Forgot Password] ${requestId} Cleaned up old reset tokens`)

    // Step 6: Store reset token in database
    const tokenResult = await database.query(
      `INSERT INTO password_reset_tokens (id, tenant_id, user_id, token, expires_at, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, NOW(), NOW())
       RETURNING id, token, expires_at`,
      [tenantContext.tenantId, user.id, resetToken, expiresAt]
    )

    if (!tokenResult?.length) {
      logger.error(`[Forgot Password] ${requestId} Failed to create reset token`)
      // Still return success to prevent information leakage
      return res.status(200).json({
        success: true,
        message: "If an account exists with this email, a password reset link has been sent.",
      })
    }

    logger.info(
      `[Forgot Password] ${requestId} Reset token created: ${tokenResult[0].id}`
    )

    // Step 7: In production, send email with reset link
    // TODO: Integrate email service (Nodemailer, SendGrid, etc.)
    // Email should contain:
    // - Reset link: https://app.com/reset-password?token=ABC123&email=user@example.com
    // - Expiration time: 1 hour
    // - Support link to contact customer service
    logger.info(
      `[Forgot Password] ${requestId} In production, reset email would be sent to ${email}`
    )

    // Step 8: Return success response (generic message for all cases)
    return res.status(200).json({
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
      // Development only: return token for testing (remove in production)
      ...(process.env.NODE_ENV !== "production" && {
        _debug_token: resetToken,
        _debug_expires_at: expiresAt,
      }),
    })
  } catch (error: any) {
    logger.error(`[Forgot Password] ${requestId} Error: ${error.message}`)

    // Return success even on error to prevent information leakage
    return res.status(200).json({
      success: true,
      message: "If an account exists with this email, a password reset link has been sent.",
    })
  }
}

/**
 * Route Configuration
 * Allow public access (no authentication required)
 */
export const AUTHENTICATE = false
