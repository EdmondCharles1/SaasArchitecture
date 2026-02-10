import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../../api/tenant-auth-middleware"

/**
 * GET /store/customers/me/addresses/:id
 * PUT /store/customers/me/addresses/:id
 * DELETE /store/customers/me/addresses/:id
 *
 * Get, Update, Delete Customer Address
 *
 * GET: Retrieves a specific address
 * PUT: Updates a specific address
 * DELETE: Deletes a specific address
 *
 * GET Response (200):
 * {
 *   success: true,
 *   address: { ...address }
 * }
 *
 * PUT Request:
 * {
 *   first_name: "Jane",
 *   last_name: "Smith",
 *   phone: "+9876543210",
 *   address_1: "456 Oak Ave",
 *   city: "Los Angeles",
 *   is_default: true
 * }
 *
 * PUT Response (200):
 * {
 *   success: true,
 *   address: { ...updated address },
 *   message: "Address updated successfully"
 * }
 *
 * DELETE Response (200):
 * {
 *   success: true,
 *   message: "Address deleted successfully"
 * }
 *
 * Errors:
 * - 400 Bad Request: Invalid input
 * - 401 Unauthorized: Not authenticated
 * - 404 Not Found: Address not found or doesn't belong to user
 * - 500 Internal Server Error: Database error
 */

// GET handler - Get specific address
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const addressId = params.id

  const requestId = `get_address_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Get Address] ${requestId} Fetching address ${addressId}`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Get customer ID
    const userResult = await database.query(
      `SELECT id FROM "user" WHERE id = $1 AND tenant_id = $2 AND role = $3 LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const userId = userResult[0].id

    // Step 3: Fetch address and verify ownership
    const addressResult = await database.query(
      `SELECT id, customer_id, type, first_name, last_name, phone, address_1, address_2,
              city, province, postal_code, country, is_default, metadata, created_at, updated_at
       FROM address
       WHERE id = $1 AND customer_id = $2 AND tenant_id = $3 LIMIT 1`,
      [addressId, userId, tenantAuth.tenantId]
    )

    if (!addressResult?.length) {
      logger.warn(`[Get Address] ${requestId} Address not found or access denied`)
      return res.status(404).json({
        error: "not_found",
        message: "Address not found",
      })
    }

    return res.status(200).json({
      success: true,
      address: addressResult[0],
    })
  } catch (error: any) {
    logger.error(`[Get Address] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve address",
      requestId,
    })
  }
}

// PUT handler - Update address
export async function PUT(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const addressId = params.id

  const requestId = `update_address_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Update Address] ${requestId} Starting address update for ${addressId}`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Get customer ID
    const userResult = await database.query(
      `SELECT id FROM "user" WHERE id = $1 AND tenant_id = $2 AND role = $3 LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const userId = userResult[0].id

    // Step 3: Get current address
    const addressResult = await database.query(
      `SELECT * FROM address
       WHERE id = $1 AND customer_id = $2 AND tenant_id = $3 LIMIT 1`,
      [addressId, userId, tenantAuth.tenantId]
    )

    if (!addressResult?.length) {
      logger.warn(`[Update Address] ${requestId} Address not found or access denied`)
      return res.status(404).json({
        error: "not_found",
        message: "Address not found",
      })
    }

    const currentAddress = addressResult[0]
    const { is_default } = req.body

    // Step 4: If setting as default, unset others of same type
    if (is_default === true && !currentAddress.is_default) {
      await database.query(
        `UPDATE address
         SET is_default = false
         WHERE customer_id = $1 AND type = $2 AND id != $3`,
        [userId, currentAddress.type, addressId]
      )
    }

    // Step 5: Update address
    const updateFields = []
    const updateValues = []
    let paramIndex = 1

    const updateableFields = [
      "first_name",
      "last_name",
      "phone",
      "address_1",
      "address_2",
      "city",
      "province",
      "postal_code",
      "country",
      "is_default",
    ]

    for (const field of updateableFields) {
      if (req.body[field] !== undefined) {
        updateFields.push(`${field} = $${paramIndex}`)
        updateValues.push(req.body[field])
        paramIndex++
      }
    }

    if (updateFields.length === 0) {
      return res.status(400).json({
        error: "invalid_request",
        message: "No fields to update",
      })
    }

    updateFields.push(`updated_at = NOW()`)
    updateValues.push(addressId)
    updateValues.push(userId);
    updateValues.push(tenantAuth.tenantId);

    const updateQuery = `UPDATE address
      SET ${updateFields.join(", ")}
      WHERE id = $${paramIndex + 1} AND customer_id = $${paramIndex + 2} AND tenant_id = $${paramIndex + 3}
      RETURNING id, customer_id, type, first_name, last_name, phone, address_1, address_2,
                city, province, postal_code, country, is_default, metadata, created_at, updated_at`

    const updatedResult = await database.query(updateQuery, updateValues)

    if (!updatedResult?.length) {
      return res.status(500).json({
        error: "update_failed",
        message: "Failed to update address",
      })
    }

    logger.info(`[Update Address] ${requestId} Address updated successfully`)

    return res.status(200).json({
      success: true,
      address: updatedResult[0],
      message: "Address updated successfully",
    })
  } catch (error: any) {
    logger.error(`[Update Address] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to update address",
      requestId,
    })
  }
}

// DELETE handler - Delete address
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const addressId = params.id

  const requestId = `delete_address_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Delete Address] ${requestId} Starting address deletion for ${addressId}`)

    // Step 1: Get authenticated user
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    // Step 2: Get customer ID
    const userResult = await database.query(
      `SELECT id FROM "user" WHERE id = $1 AND tenant_id = $2 AND role = $3 LIMIT 1`,
      [tenantAuth.actorId, tenantAuth.tenantId, "customer"]
    )

    if (!userResult?.length) {
      return res.status(404).json({
        error: "not_found",
        message: "User not found",
      })
    }

    const userId = userResult[0].id

    // Step 3: Check if address exists
    const addressResult = await database.query(
      `SELECT id, is_default, type FROM address
       WHERE id = $1 AND customer_id = $2 AND tenant_id = $3 LIMIT 1`,
      [addressId, userId, tenantAuth.tenantId]
    )

    if (!addressResult?.length) {
      logger.warn(`[Delete Address] ${requestId} Address not found or access denied`)
      return res.status(404).json({
        error: "not_found",
        message: "Address not found",
      })
    }

    const address = addressResult[0]

    // Step 4: Delete address
    await database.query(
      `DELETE FROM address WHERE id = $1 AND customer_id = $2 AND tenant_id = $3`,
      [addressId, userId, tenantAuth.tenantId]
    )

    logger.info(`[Delete Address] ${requestId} Address deleted successfully`)

    // Step 5: If deleted address was default, set next address as default for that type
    if (address.is_default) {
      const nextAddressResult = await database.query(
        `SELECT id FROM address
         WHERE customer_id = $1 AND type = $2 AND tenant_id = $3
         ORDER BY created_at ASC LIMIT 1`,
        [userId, address.type, tenantAuth.tenantId]
      )

      if (nextAddressResult?.length) {
        await database.query(
          `UPDATE address SET is_default = true WHERE id = $1`,
          [nextAddressResult[0].id]
        )
        logger.debug(`[Delete Address] ${requestId} Set new default address for type ${address.type}`)
      }
    }

    return res.status(200).json({
      success: true,
      message: "Address deleted successfully",
    })
  } catch (error: any) {
    logger.error(`[Delete Address] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to delete address",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
