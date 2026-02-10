import { MedusaService } from "@medusajs/framework/utils"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * TenantAuthService
 *
 * Wraps MedusaJS AuthModuleService with tenant-aware registration and authentication.
 *
 * Key responsibilities:
 * - Register users with tenant_id and role
 * - Authenticate users within specific tenant context
 * - Manage auth_identity and provider_identity with tenant isolation
 * - Support multi-tenant scenarios where same email exists on different tenants
 */
export default class TenantAuthService extends MedusaService {
  protected logger_: any
  protected container_: any
  protected manager_: any

  /**
   * Register a new user with tenant isolation
   *
   * @param input - Registration input with email, password, tenantId, role
   * @returns {authIdentity, user} - Created auth identity and user records
   * @throws {Error} - If tenant not found, duplicate email on same tenant, or invalid input
   */
  async registerWithTenant(input: {
    email: string
    password: string
    tenantId: string
    role?: "customer" | "merchant" | "admin"
    provider?: string
    metadata?: Record<string, any>
  }) {
    const {
      email,
      password,
      tenantId,
      role = "customer",
      provider = "emailpass",
      metadata = {},
    } = input

    this.logger_ = this.container_.resolve(ContainerRegistrationKeys.LOGGER)
    const database = this.container_.resolve(ContainerRegistrationKeys.DB)
    const authService = this.container_.resolve("authService") // MedusaJS auth module

    // Validate tenant exists
    const tenantExists = await database.query(
      "SELECT 1 FROM tenants WHERE id = $1 LIMIT 1",
      [tenantId]
    )
    if (!tenantExists?.length) {
      this.logger_.error(`Tenant not found: ${tenantId}`)
      throw new Error(`Tenant not found: ${tenantId}`)
    }

    // Check for duplicate email within same tenant
    const existingIdentity = await database.query(
      `SELECT pi.id FROM provider_identity pi
       WHERE pi.entity_id = $1
       AND pi.provider = $2
       AND pi.tenant_id = $3
       AND pi.deleted_at IS NULL`,
      [email, provider, tenantId]
    )
    if (existingIdentity?.length) {
      this.logger_.warn(
        `Duplicate email on tenant ${tenantId}: ${email} (${provider})`
      )
      throw new Error(
        `Email already registered on this store. Please use a different email or login.`
      )
    }

    return await this.manager_.transaction(async (trx: any) => {
      // Set PostgreSQL session variable for RLS during transaction
      await database.raw(
        "SELECT set_config('app.current_tenant', $1, false)",
        [tenantId]
      )

      // Step 1: Register via MedusaJS AuthModuleService
      let authIdentity: any
      try {
        // Call MedusaJS auth.register()
        const result = await authService.register(provider, {
          body: { email, password },
        })

        if (!result.success || !result.authIdentity) {
          throw new Error("Auth registration failed")
        }

        authIdentity = result.authIdentity
        this.logger_.info(
          `Auth identity created: ${authIdentity.id} for email: ${email}`
        )
      } catch (error: any) {
        this.logger_.error(`Failed to register auth identity: ${error.message}`)
        throw new Error(`Registration failed: ${error.message}`)
      }

      // Step 2: Update auth_identity with tenant_id
      await database.raw(
        "UPDATE auth_identity SET tenant_id = $1 WHERE id = $2",
        [tenantId, authIdentity.id]
      )

      // Step 3: Update provider_identity with tenant_id
      await database.raw(
        "UPDATE provider_identity SET tenant_id = $1 WHERE auth_identity_id = $2 AND provider = $3",
        [tenantId, authIdentity.id, provider]
      )

      // Step 4: Create user record with tenant_id and role
      const userId = `user_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      const userResult = await database.query(
        `INSERT INTO "user" (id, email, tenant_id, role, metadata, created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
         RETURNING *`,
        [userId, email, tenantId, role, JSON.stringify(metadata)]
      )

      const user = userResult?.[0]
      if (!user) {
        throw new Error("Failed to create user record")
      }

      this.logger_.info(`User created: ${user.id} with role: ${role} on tenant: ${tenantId}`)

      // Step 5: Update auth_identity app_metadata with user and tenant info
      try {
        await authService.updateAuthIdentities({
          id: authIdentity.id,
          app_metadata: {
            user_id: user.id,
            tenant_id: tenantId,
            role: role,
          },
        })
      } catch (error: any) {
        this.logger_.warn(
          `Could not update auth_identity app_metadata: ${error.message}`
        )
        // Continue - metadata can be set later if needed
      }

      return { authIdentity, user }
    })
  }

  /**
   * Authenticate user within specific tenant context
   *
   * @param input - Authentication input with email, password, tenantId
   * @returns {authIdentity} - Authenticated auth identity
   * @throws {Error} - If tenant not found, authentication fails, or tenant mismatch
   */
  async authenticateWithTenant(input: {
    email: string
    password: string
    tenantId: string
    provider?: string
  }) {
    const { email, password, tenantId, provider = "emailpass" } = input

    const database = this.container_.resolve(ContainerRegistrationKeys.DB)
    const authService = this.container_.resolve("authService")

    // Validate tenant exists
    const tenantExists = await database.query(
      "SELECT 1 FROM tenants WHERE id = $1 LIMIT 1",
      [tenantId]
    )
    if (!tenantExists?.length) {
      this.logger_.error(`Tenant not found: ${tenantId}`)
      throw new Error(`Tenant not found: ${tenantId}`)
    }

    // Set tenant context
    await database.raw(
      "SELECT set_config('app.current_tenant', $1, false)",
      [tenantId]
    )

    // Attempt authentication via MedusaJS
    let authIdentity: any
    try {
      const result = await authService.authenticate(provider, {
        body: { email, password },
      })

      if (!result.success || !result.authIdentity) {
        this.logger_.warn(
          `Authentication failed for ${email} on tenant ${tenantId}`
        )
        throw new Error("Authentication failed: Invalid email or password")
      }

      authIdentity = result.authIdentity
    } catch (error: any) {
      this.logger_.error(
        `Auth error for ${email} on tenant ${tenantId}: ${error.message}`
      )
      throw error
    }

    // Verify tenant_id matches on auth_identity
    if (authIdentity.tenant_id && authIdentity.tenant_id !== tenantId) {
      this.logger_.error(
        `Tenant mismatch: token tenant ${authIdentity.tenant_id} !== request tenant ${tenantId}`
      )
      throw new Error("Authentication failed: Tenant mismatch")
    }

    this.logger_.info(
      `User authenticated: ${authIdentity.id} on tenant: ${tenantId}`
    )

    return { authIdentity }
  }

  /**
   * Verify user can access specific resource in given tenant
   *
   * @param userId - User ID to verify
   * @param tenantId - Tenant to check access for
   * @returns boolean - True if user belongs to tenant
   */
  async verifyUserTenantAccess(userId: string, tenantId: string): Promise<boolean> {
    const database = this.container_.resolve(ContainerRegistrationKeys.DB)

    const result = await database.query(
      `SELECT 1 FROM "user"
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [userId, tenantId]
    )

    return !!result?.length
  }

  /**
   * Get user with tenant context validation
   *
   * @param userId - User ID
   * @param tenantId - Tenant ID for validation
   * @returns User record with tenant validation
   */
  async getUserWithTenant(userId: string, tenantId: string) {
    const database = this.container_.resolve(ContainerRegistrationKeys.DB)

    const result = await database.query(
      `SELECT * FROM "user"
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [userId, tenantId]
    )

    if (!result?.length) {
      throw new Error("User not found or tenant mismatch")
    }

    return result[0]
  }
}
