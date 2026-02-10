import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * GET /store/customers/me
 * PUT /store/customers/me
 *
 * Get/Update Current Customer Profile
 *
 * GET: Retrieves the authenticated customer's profile information
 * PUT: Updates the authenticated customer's profile (name, phone, etc.)
 *
 * GET Request:
 * GET /store/customers/me
 * Authorization: Bearer <jwt_token>
 *
 * GET Response (200):
 * {
 *   success: true,
 *   user: {
 *     id: "uuid",
 *     email: "customer@example.com",
 *     role: "customer",
 *     metadata: {
 *       first_name: "John",
 *       last_name: "Doe",
 *       phone: "+1234567890"
 *     },
 *     created_at: "2026-02-01T10:00:00Z",
 *     updated_at: "2026-02-01T10:00:00Z"
 *   }
 * }
 *
 * PUT Request:
 * PUT /store/customers/me
 * Authorization: Bearer <jwt_token>
 * {
 *   first_name: "Jane",
 *   last_name: "Smith",
 *   phone: "+9876543210"
 * }
 *
 * PUT Response (200):
 * {
 *   success: true,
 *   user: {
 *     id: "uuid",
 *     email: "customer@example.com",
 *     role: "customer",
 *     metadata: {
 *       first_name: "Jane",
 *       last_name: "Smith",
 *       phone: "+9876543210"
 *     },
 *     created_at: "2026-02-01T10:00:00Z",
 *     updated_at: "2026-02-10T15:30:00Z"
 *   },
 *   message: "Profile updated successfully"
 * }
 *
 * Errors:
 * - 400 Bad Request: Invalid input
 * - 401 Unauthorized: Missing or invalid JWT token
 * - 404 Not Found: User not found
 * - 500 Internal Server Error: Database error
 */

// GET handler
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `get_profile_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Get Customer Profile] ${requestId} Fetching customer profile`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Get Customer Profile] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Verify user is a customer
    if (tenantAuth.role !== "customer") {
      logger.warn(
        `[Get Customer Profile] ${requestId} User ${tenantAuth.actorId} is not a customer`
      )
      return res.status(403).json({
        error: "forbidden",
        message: "Only customers can use this endpoint",
      })
    }

    logger.info(
      `[Get Customer Profile] ${requestId} Retrieving profile for user ${tenantAuth.actorId}`
    )

    // Step 2: Fetch user record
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
        `[Get Customer Profile] ${requestId} User not found: ${tenantAuth.actorId}`
      )
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const user = userResult[0]

    // Parse metadata if it's a string
    const metadata =
      typeof user.metadata === "string" ? JSON.parse(user.metadata || "{}") : (user.metadata || {})

    logger.info(
      `[Get Customer Profile] ${requestId} Successfully retrieved customer profile`
    )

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
    logger.error(`[Get Customer Profile] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve profile",
      requestId,
    })
  }
}

// PUT handler
export async function PUT(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `update_profile_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Update Customer Profile] ${requestId} Starting profile update`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Update Customer Profile] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Verify user is a customer
    if (tenantAuth.role !== "customer") {
      logger.warn(
        `[Update Customer Profile] ${requestId} User ${tenantAuth.actorId} is not a customer`
      )
      return res.status(403).json({
        error: "forbidden",
        message: "Only customers can use this endpoint",
      })
    }

    logger.info(
      `[Update Customer Profile] ${requestId} Updating profile for user ${tenantAuth.actorId}`
    )

    // Step 2: Get current user data
    const userResult = await database.query(
      `SELECT id, email, role, metadata FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      logger.warn(
        `[Update Customer Profile] ${requestId} User not found: ${tenantAuth.actorId}`
      )
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const user = userResult[0]

    // Parse existing metadata
    const currentMetadata =
      typeof user.metadata === "string" ? JSON.parse(user.metadata || "{}") : (user.metadata || {})

    // Step 3: Validate and prepare update data
    const { first_name, last_name, phone } = req.body

    // Only update provided fields
    const updatedMetadata = {
      ...currentMetadata,
      ...(first_name !== undefined && { first_name }),
      ...(last_name !== undefined && { last_name }),
      ...(phone !== undefined && { phone }),
    }

    logger.info(
      `[Update Customer Profile] ${requestId} Updating metadata: ${JSON.stringify(updatedMetadata)}`
    )

    // Step 4: Update user record
    const updateResult = await database.query(
      `UPDATE "user"
       SET metadata = $1, updated_at = NOW()
       WHERE id = $2
       AND tenant_id = $3
       RETURNING id, email, role, metadata, created_at, updated_at`,
      [JSON.stringify(updatedMetadata), tenantAuth.actorId, tenantAuth.tenantId]
    )

    if (!updateResult?.length) {
      logger.error(`[Update Customer Profile] ${requestId} Update failed`)
      return res.status(500).json({
        error: "update_failed",
        message: "Failed to update profile",
      })
    }

    const updatedUser = updateResult[0]
    const metadata =
      typeof updatedUser.metadata === "string"
        ? JSON.parse(updatedUser.metadata)
        : updatedUser.metadata

    logger.info(
      `[Update Customer Profile] ${requestId} Profile updated successfully`
    )

    // Step 5: Return updated profile
    return res.status(200).json({
      success: true,
      user: {
        id: updatedUser.id,
        email: updatedUser.email,
        role: updatedUser.role,
        metadata,
        created_at: updatedUser.created_at,
        updated_at: updatedUser.updated_at,
      },
      message: "Profile updated successfully",
    })
  } catch (error: any) {
    logger.error(`[Update Customer Profile] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to update profile",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
