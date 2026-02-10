import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantAuthFromRequest } from "../../../../api/tenant-auth-middleware"

/**
 * GET /admin/customers/:id
 * PUT /admin/customers/:id
 * DELETE /admin/customers/:id
 *
 * Get, Update, Delete Customer (Admin Only)
 *
 * GET: Retrieves detailed customer information including order history
 * PUT: Updates customer profile information
 * DELETE: Deactivates/soft-deletes a customer account
 *
 * GET Response (200):
 * {
 *   success: true,
 *   customer: {
 *     id: "uuid",
 *     email: "customer@example.com",
 *     role: "customer",
 *     metadata: {
 *       first_name: "John",
 *       last_name: "Doe",
 *       phone: "+1234567890"
 *     },
 *     created_at: "2026-02-01T10:00:00Z",
 *     updated_at: "2026-02-01T10:00:00Z",
 *     addresses: [...],
 *     order_summary: {
 *       total_orders: 5,
 *       total_spent: 1500.00,
 *       last_order_date: "2026-02-09T15:30:00Z"
 *     }
 *   }
 * }
 *
 * PUT Request:
 * {
 *   first_name: "Jane",
 *   last_name: "Smith",
 *   phone: "+9876543210"
 * }
 *
 * DELETE Response (200):
 * {
 *   success: true,
 *   message: "Customer deactivated successfully"
 * }
 */

// GET handler - Get customer details
export async function GET(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const customerId = params.id

  const requestId = `get_customer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Get Customer] ${requestId} Fetching customer ${customerId}`)

    // Step 1: Get authenticated admin
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    if (!["admin", "merchant"].includes(tenantAuth.role)) {
      return res.status(403).json({
        error: "forbidden",
        message: "Admin access required",
      })
    }

    // Step 2: Fetch customer
    const customerResult = await database.query(
      `SELECT id, email, role, metadata, created_at, updated_at
       FROM "user"
       WHERE id = $1 AND tenant_id = $2 AND role = $3
       LIMIT 1`,
      [customerId, tenantAuth.tenantId, "customer"]
    )

    if (!customerResult?.length) {
      logger.warn(`[Get Customer] ${requestId} Customer not found: ${customerId}`)
      return res.status(404).json({
        error: "not_found",
        message: "Customer not found",
      })
    }

    const customer = customerResult[0]

    // Step 3: Fetch customer addresses
    const addresses = await database.query(
      `SELECT id, type, first_name, last_name, address_1, address_2, city, province,
              postal_code, country, is_default, created_at
       FROM address
       WHERE customer_id = $1 AND tenant_id = $2
       ORDER BY is_default DESC, created_at DESC`,
      [customerId, tenantAuth.tenantId]
    )

    // Step 4: Fetch customer order summary
    const orderSummary = await database.query(
      `SELECT COUNT(*) as total_orders,
              COALESCE(SUM(CAST(total AS DECIMAL)), 0) as total_spent,
              MAX(created_at) as last_order_date
       FROM "order"
       WHERE customer_id = $1 AND tenant_id = $2`,
      [customerId, tenantAuth.tenantId]
    )

    const summary = orderSummary?.[0] || {}

    logger.info(`[Get Customer] ${requestId} Successfully retrieved customer ${customerId}`)

    // Step 5: Return customer details
    const metadata =
      typeof customer.metadata === "string" ? JSON.parse(customer.metadata || "{}") : (customer.metadata || {})

    return res.status(200).json({
      success: true,
      customer: {
        id: customer.id,
        email: customer.email,
        role: customer.role,
        metadata,
        created_at: customer.created_at,
        updated_at: customer.updated_at,
        addresses: addresses || [],
        order_summary: {
          total_orders: parseInt(summary.total_orders) || 0,
          total_spent: parseFloat(summary.total_spent) || 0,
          last_order_date: summary.last_order_date,
        },
      },
    })
  } catch (error: any) {
    logger.error(`[Get Customer] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to retrieve customer",
      requestId,
    })
  }
}

// PUT handler - Update customer
export async function PUT(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const customerId = params.id

  const requestId = `update_customer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Update Customer] ${requestId} Updating customer ${customerId}`)

    // Step 1: Get authenticated admin
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    if (!["admin", "merchant"].includes(tenantAuth.role)) {
      return res.status(403).json({
        error: "forbidden",
        message: "Admin access required",
      })
    }

    // Step 2: Get current customer
    const customerResult = await database.query(
      `SELECT id, email, role, metadata FROM "user"
       WHERE id = $1 AND tenant_id = $2 AND role = $3
       LIMIT 1`,
      [customerId, tenantAuth.tenantId, "customer"]
    )

    if (!customerResult?.length) {
      logger.warn(`[Update Customer] ${requestId} Customer not found: ${customerId}`)
      return res.status(404).json({
        error: "not_found",
        message: "Customer not found",
      })
    }

    const customer = customerResult[0]

    // Step 3: Prepare metadata update
    const currentMetadata =
      typeof customer.metadata === "string" ? JSON.parse(customer.metadata || "{}") : (customer.metadata || {})

    const { first_name, last_name, phone } = req.body

    const updatedMetadata = {
      ...currentMetadata,
      ...(first_name !== undefined && { first_name }),
      ...(last_name !== undefined && { last_name }),
      ...(phone !== undefined && { phone }),
    }

    // Step 4: Update customer
    const updateResult = await database.query(
      `UPDATE "user"
       SET metadata = $1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3
       RETURNING id, email, role, metadata, created_at, updated_at`,
      [JSON.stringify(updatedMetadata), customerId, tenantAuth.tenantId]
    )

    if (!updateResult?.length) {
      return res.status(500).json({
        error: "update_failed",
        message: "Failed to update customer",
      })
    }

    const updatedCustomer = updateResult[0]
    const metadata =
      typeof updatedCustomer.metadata === "string"
        ? JSON.parse(updatedCustomer.metadata)
        : updatedCustomer.metadata

    logger.info(`[Update Customer] ${requestId} Customer updated successfully`)

    return res.status(200).json({
      success: true,
      customer: {
        id: updatedCustomer.id,
        email: updatedCustomer.email,
        role: updatedCustomer.role,
        metadata,
        created_at: updatedCustomer.created_at,
        updated_at: updatedCustomer.updated_at,
      },
      message: "Customer updated successfully",
    })
  } catch (error: any) {
    logger.error(`[Update Customer] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to update customer",
      requestId,
    })
  }
}

// DELETE handler - Deactivate customer
export async function DELETE(
  req: MedusaRequest,
  res: MedusaResponse,
  { params }: { params: { id: string } }
) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const customerId = params.id

  const requestId = `delete_customer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.warn(`[Delete Customer] ${requestId} Deactivating customer ${customerId}`)

    // Step 1: Get authenticated admin
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth || !tenantAuth.verified) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    if (!["admin", "merchant"].includes(tenantAuth.role)) {
      return res.status(403).json({
        error: "forbidden",
        message: "Admin access required",
      })
    }

    // Step 2: Check if customer exists
    const customerResult = await database.query(
      `SELECT id, email FROM "user"
       WHERE id = $1 AND tenant_id = $2 AND role = $3
       LIMIT 1`,
      [customerId, tenantAuth.tenantId, "customer"]
    )

    if (!customerResult?.length) {
      logger.warn(`[Delete Customer] ${requestId} Customer not found: ${customerId}`)
      return res.status(404).json({
        error: "not_found",
        message: "Customer not found",
      })
    }

    const customer = customerResult[0]

    // Step 3: Soft delete - mark as deleted by setting metadata flag
    // In production, you might want to:
    // 1. Preserve all order history (don't delete orders)
    // 2. Anonymize personal data (name, email)
    // 3. Archive user record instead of hard delete
    const deactivatedMetadata = {
      deleted: true,
      deleted_at: new Date().toISOString(),
      deleted_by: tenantAuth.actorId,
    }

    await database.query(
      `UPDATE "user"
       SET metadata = $1, updated_at = NOW()
       WHERE id = $2 AND tenant_id = $3`,
      [JSON.stringify(deactivatedMetadata), customerId, tenantAuth.tenantId]
    )

    logger.warn(
      `[Delete Customer] ${requestId} Customer ${customerId} (${customer.email}) deactivated by admin ${tenantAuth.actorId}`
    )

    return res.status(200).json({
      success: true,
      message: "Customer deactivated successfully",
    })
  } catch (error: any) {
    logger.error(`[Delete Customer] ${requestId} Error: ${error.message}`)
    return res.status(500).json({
      error: "internal_error",
      message: error.message || "Failed to delete customer",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Require authentication (JWT token in Authorization header)
 */
export const AUTHENTICATE = true
