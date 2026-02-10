import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { generateTenantJwtWorkflow } from "../../../../workflows/auth/generate-tenant-jwt"

/**
 * POST /admin/tenants/register
 *
 * Merchant Registration Endpoint
 *
 * Creates a new tenant (store) with an admin user account in a single transaction.
 * This is the primary way merchants onboard to the platform.
 *
 * Request Body:
 * {
 *   tenant: {
 *     slug: "store-unique-identifier",
 *     name: "Store Display Name",
 *     email: "admin@example.com" (optional)
 *   },
 *   user: {
 *     email: "admin@example.com",
 *     password: "secure_password",
 *     first_name: "John",
 *     last_name: "Doe"
 *   }
 * }
 *
 * Response:
 * {
 *   token: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
 *   tenant: { id, slug, name },
 *   user: { id, email, role }
 * }
 */
export async function POST(req: MedusaRequest, res: MedusaResponse) {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
  const database = req.scope.resolve(ContainerRegistrationKeys.DB)
  const tenantService = req.scope.resolve("tenantService")
  const tenantAuthService = req.scope.resolve("tenantAuthService")

  const requestId = `register_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

  try {
    logger.info(`[Merchant Register] ${requestId} Starting registration flow`)

    // Validate input
    const { tenant: tenantData, user: userData } = req.body

    if (!tenantData?.slug || !tenantData?.name) {
      logger.warn(`[Merchant Register] ${requestId} Missing required tenant data`)
      return res.status(400).json({
        error: "invalid_request",
        message: "Tenant slug and name are required",
      })
    }

    if (!userData?.email || !userData?.password) {
      logger.warn(`[Merchant Register] ${requestId} Missing required user data`)
      return res.status(400).json({
        error: "invalid_request",
        message: "User email and password are required",
      })
    }

    // Validate tenant slug is unique
    const existingTenant = await database.query(
      "SELECT 1 FROM tenants WHERE slug = $1 LIMIT 1",
      [tenantData.slug]
    )
    if (existingTenant?.length) {
      logger.warn(`[Merchant Register] ${requestId} Duplicate tenant slug: ${tenantData.slug}`)
      return res.status(409).json({
        error: "duplicate_slug",
        message: "This store identifier is already taken. Please choose a different one.",
      })
    }

    logger.info(
      `[Merchant Register] ${requestId} Creating tenant: ${tenantData.slug} with admin: ${userData.email}`
    )

    // Start transaction
    const result = await database.transaction(async (trx: any) => {
      // Step 1: Create tenant record
      const tenantResult = await database.query(
        `INSERT INTO tenants (id, slug, name, email, is_active, status, created_at, updated_at)
         VALUES (gen_random_uuid(), $1, $2, $3, true, 'active', NOW(), NOW())
         RETURNING id, slug, name`,
        [tenantData.slug, tenantData.name, tenantData.email || userData.email]
      )

      const tenant = tenantResult?.[0]
      if (!tenant) {
        throw new Error("Failed to create tenant")
      }

      logger.info(`[Merchant Register] ${requestId} Tenant created: ${tenant.id}`)

      // Step 2: Set tenant context for RLS
      await database.raw(
        "SELECT set_config('app.current_tenant', $1, false)",
        [tenant.id]
      )

      // Step 3: Register admin user with tenant
      const { authIdentity, user } = await tenantAuthService.registerWithTenant({
        email: userData.email,
        password: userData.password,
        tenantId: tenant.id,
        role: "admin", // Merchant admin role
        metadata: {
          first_name: userData.first_name,
          last_name: userData.last_name,
        },
      })

      logger.info(
        `[Merchant Register] ${requestId} Admin user created: ${user.id} on tenant: ${tenant.id}`
      )

      return { tenant, authIdentity, user }
    })

    // Step 4: Generate JWT token with tenant metadata
    logger.info(`[Merchant Register] ${requestId} Generating JWT token`)

    const tokenWorkflow = generateTenantJwtWorkflow(req.scope)
    const { result: tokenResult } = await tokenWorkflow.run({
      input: {
        authIdentityId: result.authIdentity.id,
        tenantId: result.tenant.id,
        actorType: "user",
        actorId: result.user.id,
        role: "admin",
      },
    })

    logger.info(`[Merchant Register] ${requestId} Registration completed successfully`)

    // Step 5: Return success response
    return res.status(201).json({
      success: true,
      requestId,
      token: tokenResult.token,
      tenant: {
        id: result.tenant.id,
        slug: result.tenant.slug,
        name: result.tenant.name,
      },
      user: {
        id: result.user.id,
        email: result.user.email,
        role: result.user.role,
      },
      message: "Merchant registration successful. Welcome to the platform!",
    })
  } catch (error: any) {
    logger.error(`[Merchant Register] ${requestId} Error: ${error.message}`)

    // Map common errors to appropriate status codes
    if (error.message?.includes("duplicate email")) {
      return res.status(409).json({
        error: "duplicate_email",
        message: "Email already registered. Please use a different email.",
      })
    }

    if (error.message?.includes("Tenant not found")) {
      return res.status(404).json({
        error: "tenant_not_found",
        message: "Invalid tenant. Please contact support.",
      })
    }

    // Generic error response
    return res.status(500).json({
      error: "registration_failed",
      message: error.message || "Merchant registration failed. Please try again.",
      requestId,
    })
  }
}

/**
 * Route Configuration
 * Allow public access (no authentication required for registration)
 */
export const AUTHENTICATE = false
