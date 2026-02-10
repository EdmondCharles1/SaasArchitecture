import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { assertTenantContext } from "../../../api/tenant-context"
import { generateTenantJwtWorkflow } from "../../../../workflows/auth/generate-tenant-jwt"

/**
 * POST /admin/auth/login
 *
 * Admin/Merchant Login Endpoint
 *
 * Authenticates an admin or merchant user and returns a JWT token.
 * Requires tenant context (x-tenant-id header or subdomain-based tenant).
 * Admin users are typically the tenant owner/admin.
 *
 * Request Body:
 * {
 *   email: "admin@example.com",
 *   password: "secure_password"
 * }
 *
 * Response (200):
 * {
 *   success: true,
 *   token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
 *   user: {
 *     id: "uuid",
 *     email: "admin@example.com",
 *     role: "admin"
 *   }
 * }
 *
 * Errors:
 * - 403 Forbidden: No tenant context provided
 * - 401 Unauthorized: Invalid email or password OR user is not an admin (generic message)
 * - 400 Bad Request: Missing required fields
 * - 500 Internal Server Error: Database error
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const tenantAuthService = req.scope.resolve("tenantAuthService")

  const requestId = `admin_login_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Admin Login] ${requestId} Starting admin login`)

    // Step 1: Validate tenant context exists
    let tenantContext
    try {
      tenantContext = assertTenantContext()
    } catch (error) {
      logger.warn(`[Admin Login] ${requestId} Missing tenant context`)
      return res.status(403).json({
        error: "missing_tenant_context",
        message:
          "Tenant context required. Please provide x-tenant-id header or use subdomain-based access.",
      })
    }

    // Step 2: Validate input
    const { email, password } = req.body

    if (!email || !password) {
      logger.warn(`[Admin Login] ${requestId} Missing required fields`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Email and password are required",
      })
    }

    logger.info(
      `[Admin Login] ${requestId} Attempting admin login for ${email} on tenant ${tenantContext.tenantId}`
    )

    // Step 3: Authenticate user with tenant
    const { authIdentity } = await tenantAuthService.authenticateWithTenant({
      email,
      password,
      tenantId: tenantContext.tenantId,
      provider: "emailpass",
    })

    logger.info(
      `[Admin Login] ${requestId} User authenticated: ${authIdentity.id}`
    )

    // Step 4: Get user record and verify admin role
    const userResult = await database.query(
      `SELECT id, email, role, metadata FROM "user"
       WHERE email = $1
       AND tenant_id = $2
       AND role IN ($3, $4)
       LIMIT 1`,
      [email, tenantContext.tenantId, "admin", "merchant"]
    )

    if (!userResult?.length) {
      logger.warn(
        `[Admin Login] ${requestId} Admin user record not found for ${email} or insufficient permissions`
      )
      // Generic error message for security - don't reveal if email exists or if it's not an admin
      return res.status(401).json({
        error: "authentication_failed",
        message: "Invalid email or password",
      })
    }

    const user = userResult[0]

    logger.info(
      `[Admin Login] ${requestId} Generating JWT token for admin user ${user.id} with role ${user.role}`
    )

    // Step 5: Generate JWT token with tenant metadata
    const tokenWorkflow = generateTenantJwtWorkflow(req.scope)
    const { result: tokenResult } = await tokenWorkflow.run({
      input: {
        authIdentityId: authIdentity.id,
        tenantId: tenantContext.tenantId,
        actorType: "admin",
        actorId: user.id,
        role: user.role,
      },
    })

    logger.info(
      `[Admin Login] ${requestId} Admin login completed successfully for ${email}`
    )

    // Step 6: Return success response
    return res.status(200).json({
      success: true,
      requestId,
      token: tokenResult.token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
      },
      message: "Login successful",
    })
  } catch (error: any) {
    logger.error(`[Admin Login] ${requestId} Error: ${error.message}`)

    // Map known errors
    if (
      error.message?.includes("Authentication failed") ||
      error.message?.includes("Tenant mismatch")
    ) {
      return res.status(401).json({
        error: "authentication_failed",
        message: "Invalid email or password",
      })
    }

    if (error.message?.includes("Tenant not found")) {
      return res.status(404).json({
        error: "tenant_not_found",
        message: "Store not found. Please check your store URL.",
      })
    }

    // Generic error response
    return res.status(500).json({
      error: "login_failed",
      message: error.message || "Login failed. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Allow public access (no authentication required for login)
 */
export const AUTHENTICATE = false
