import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getTenantContext, assertTenantContext } from "../../../api/tenant-context"
import { generateTenantJwtWorkflow } from "../../../../workflows/auth/generate-tenant-jwt"

/**
 * POST /store/auth/register
 *
 * Customer Registration Endpoint
 *
 * Creates a new customer account within an existing tenant (store).
 * Requires tenant context (x-tenant-id header or subdomain-based tenant).
 *
 * Request Body:
 * {
 *   email: "customer@example.com",
 *   password: "secure_password",
 *   first_name: "Jane",
 *   last_name: "Smith"
 * }
 *
 * Response:
 * {
 *   token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
 *   customer: { id, email }
 * }
 *
 * Errors:
 * - 403 Forbidden: No tenant context provided
 * - 400 Bad Request: Invalid email, weak password, duplicate email on same tenant
 * - 500 Internal Server Error: Database error
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const tenantAuthService = req.scope.resolve("tenantAuthService")

  const requestId = `register_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Customer Register] ${requestId} Starting customer registration`)

    // Step 1: Validate tenant context exists
    let tenantContext
    try {
      tenantContext = assertTenantContext()
    } catch (error) {
      logger.warn(`[Customer Register] ${requestId} Missing tenant context`)
      return res.status(403).json({
        error: "missing_tenant_context",
        message:
          "Tenant context required. Please provide x-tenant-id header or use subdomain-based access.",
      })
    }

    // Step 2: Validate input
    const { email, password, first_name, last_name } = req.body

    if (!email || !password) {
      logger.warn(`[Customer Register] ${requestId} Missing required fields`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Email and password are required",
      })
    }

    // Validate email format
    if (!email.match(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) {
      logger.warn(`[Customer Register] ${requestId} Invalid email format: ${email}`)
      return res.status(400).json({
        error: "invalid_email",
        message: "Please provide a valid email address",
      })
    }

    // Validate password strength (minimum 8 chars)
    if (password.length < 8) {
      return res.status(400).json({
        error: "weak_password",
        message: "Password must be at least 8 characters long",
      })
    }

    logger.info(
      `[Customer Register] ${requestId} Registering customer ${email} on tenant ${tenantContext.tenantId}`
    )

    // Step 3: Register customer user with tenant
    const { authIdentity, user } = await tenantAuthService.registerWithTenant({
      email,
      password,
      tenantId: tenantContext.tenantId,
      role: "customer",
      metadata: {
        first_name: first_name || "",
        last_name: last_name || "",
      },
    })

    logger.info(`[Customer Register] ${requestId} User record created: ${user.id}`)

    // Step 4: Create customer record (linked to store)
    // Optional: Creates customer in MedusaJS customer table if needed
    let customer = null
    try {
      const customerResult = await database.query(
        `INSERT INTO customer (id, email, tenant_id, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, NOW(), NOW())
         RETURNING id, email`,
        [email, tenantContext.tenantId]
      )

      customer = customerResult?.[0]

      // Update auth_identity app_metadata with customer_id
      const authService = req.scope.resolve("authService")
      if (authService && customer) {
        await authService.updateAuthIdentities({
          id: authIdentity.id,
          app_metadata: {
            ...authIdentity.app_metadata,
            customer_id: customer.id,
          },
        })
      }

      logger.info(`[Customer Register] ${requestId} Customer record created: ${customer.id}`)
    } catch (error: any) {
      logger.warn(
        `[Customer Register] ${requestId} Could not create customer record: ${error.message}`
      )
      // Continue - customer record is optional, user record is primary
    }

    // Step 5: Generate JWT token with tenant metadata
    logger.info(`[Customer Register] ${requestId} Generating JWT token`)

    const tokenWorkflow = generateTenantJwtWorkflow(req.scope)
    const { result: tokenResult } = await tokenWorkflow.run({
      input: {
        authIdentityId: authIdentity.id,
        tenantId: tenantContext.tenantId,
        actorType: "customer",
        actorId: customer?.id || user.id,
        role: "customer",
      },
    })

    logger.info(`[Customer Register] ${requestId} Registration completed successfully`)

    // Step 6: Return success response
    return res.status(201).json({
      success: true,
      requestId,
      token: tokenResult.token,
      customer: {
        id: customer?.id || user.id,
        email: customer?.email || user.email,
      },
      message: "Welcome! Your account has been created successfully.",
    })
  } catch (error: any) {
    logger.error(`[Customer Register] ${requestId} Error: ${error.message}`)

    // Map known errors
    if (error.message?.includes("already registered")) {
      return res.status(409).json({
        error: "duplicate_email",
        message: "Email already registered on this store. Please login or use a different email.",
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
      error: "registration_failed",
      message: error.message || "Registration failed. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Allow public access (no authentication required for registration)
 */
export const AUTHENTICATE = false
