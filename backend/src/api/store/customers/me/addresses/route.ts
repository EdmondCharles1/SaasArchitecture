import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../api/tenant-auth-middleware"

/**
 * GET /store/customers/me/addresses
 * POST /store/customers/me/addresses
 *
 * List and Create Customer Addresses
 *
 * GET: Retrieves all addresses for the authenticated customer
 * POST: Creates a new address for the authenticated customer
 *
 * GET Response (200):
 * {
 *   success: true,
 *   addresses: [
 *     {
 *       id: "uuid",
 *       customer_id: "uuid",
 *       type: "shipping",
 *       first_name: "John",
 *       last_name: "Doe",
 *       phone: "+1234567890",
 *       address_1: "123 Main St",
 *       address_2: "Apt 4B",
 *       city: "New York",
 *       province: "NY",
 *       postal_code: "10001",
 *       country: "US",
 *       is_default: true,
 *       created_at: "2026-02-01T10:00:00Z",
 *       updated_at: "2026-02-01T10:00:00Z"
 *     }
 *   ]
 * }
 *
 * POST Request:
 * {
 *   first_name: "John",
 *   last_name: "Doe",
 *   phone: "+1234567890",
 *   address_1: "123 Main St",
 *   address_2: "Apt 4B",
 *   city: "New York",
 *   province: "NY",
 *   postal_code: "10001",
 *   country: "US",
 *   type: "shipping",
 *   is_default: false
 * }
 *
 * POST Response (201):
 * {
 *   success: true,
 *   address: { ...address },
 *   message: "Address created successfully"
 * }
 */

// GET handler - List all addresses
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `list_addresses_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[List Addresses] ${requestId} Fetching customer addresses`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[List Addresses] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Get customer ID from user
    const userResult = await database.query(
      `SELECT id FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const userId = userResult[0].id

    logger.info(`[List Addresses] ${requestId} Retrieving addresses for user ${userId}`)

    // Step 3: Fetch all addresses for this customer
    const addresses = await database.query(
      `SELECT id, customer_id, type, first_name, last_name, phone, address_1, address_2,
              city, province, postal_code, country, is_default, metadata, created_at, updated_at
       FROM address
       WHERE customer_id = $1
       AND tenant_id = $2
       ORDER BY is_default DESC, created_at DESC`,
      [userId, tenantAuth.tenantId]
    )

    logger.info(
      `[List Addresses] ${requestId} Retrieved ${addresses?.length || 0} addresses`
    )

    // Step 4: Return addresses
    return res.status(200).json({
      success: true,
      addresses: addresses || [],
    })
  } catch (error: any) {
    logger.error(`[List Addresses] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve addresses",
      requestId,
    })
  }
}

// POST handler - Create new address
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)

  const requestId = `create_address_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Create Address] ${requestId} Starting address creation`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      logger.warn(`[Create Address] ${requestId} Request not authenticated`)
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Get customer ID from user
    const userResult = await database.query(
      `SELECT id FROM "user"
       WHERE id = $1
       AND tenant_id = $2
       AND role = $3
       LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const userId = userResult[0].id

    // Step 3: Validate input
    const {
      first_name,
      last_name,
      phone,
      address_1,
      address_2,
      city,
      province,
      postal_code,
      country,
      type = "shipping",
      is_default = false,
    } = req.body

    // Validate required fields
    if (!first_name || !last_name || !address_1 || !city || !postal_code || !country) {
      logger.warn(`[Create Address] ${requestId} Missing required fields`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Required fields: first_name, last_name, address_1, city, postal_code, country",
      })
    }

    // Validate type
    if (!["shipping", "billing"].includes(type)) {
      return res.status(400).json({
        error: "invalid_type",
        message: "Type must be 'shipping' or 'billing'",
      })
    }

    logger.info(`[Create Address] ${requestId} Creating address for user ${userId}`)

    // Step 4: If this is set as default, remove default from other addresses of same type
    if (is_default) {
      await database.query(
        `UPDATE address
         SET is_default = false
         WHERE customer_id = $1 AND type = $2 AND is_default = true`,
        [userId, type]
      )
      logger.debug(`[Create Address] ${requestId} Updated default address for type ${type}`)
    }

    // Step 5: Insert new address
    const createResult = await database.query(
      `INSERT INTO address (id, tenant_id, customer_id, type, first_name, last_name, phone,
                            address_1, address_2, city, province, postal_code, country,
                            is_default, created_at, updated_at)
       VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW(), NOW())
       RETURNING id, customer_id, type, first_name, last_name, phone, address_1, address_2,
                 city, province, postal_code, country, is_default, metadata, created_at, updated_at`,
      [
        tenantAuth.tenantId,
        userId,
        type,
        first_name,
        last_name,
        phone || null,
        address_1,
        address_2 || null,
        city,
        province || null,
        postal_code,
        country,
        is_default,
      ]
    )

    if (!createResult?.length) {
      logger.error(`[Create Address] ${requestId} Failed to create address`)
      return res.status(500).json({
        error: "creation_failed",
        message: "Failed to create address",
      })
    }

    const address = createResult[0]

    logger.info(`[Create Address] ${requestId} Address created successfully: ${address.id}`)

    // Step 6: Return created address
    return res.status(201).json({
      success: true,
      address,
      message: "Address created successfully",
    })
  } catch (error: any) {
    logger.error(`[Create Address] ${requestId} Error: ${error.message}`)

    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to create address",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
