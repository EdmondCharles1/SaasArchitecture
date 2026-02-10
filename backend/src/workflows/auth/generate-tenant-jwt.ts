import { createWorkflow, WorkflowResponse, createStep } from "@medusajs/framework/workflows-sdk"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import jwt from "jsonwebtoken"

/**
 * Workflow: Generate JWT Token with Tenant Metadata
 *
 * Generates JWT tokens that include tenant_id in app_metadata, enabling tenant-scoped
 * authentication where tokens are only valid within specific tenant context.
 *
 * Flow:
 * 1. Retrieve auth_identity with current app_metadata
 * 2. Enhance app_metadata with tenant_id and role
 * 3. Generate JWT token using enhanced metadata
 *
 * Returns: JWT token string with tenant_id in payload
 */

interface GenerateTenantJwtInput {
  authIdentityId: string
  tenantId: string
  actorType: "user" | "customer"
  actorId: string
  role?: string
}

interface GenerateTenantJwtOutput {
  token: string
}

/**
 * Step 1: Retrieve and Enhance Auth Identity with Tenant Metadata
 */
const enhanceAuthIdentityWithTenantStep = createStep(
  "enhance-auth-identity-with-tenant",
  async (input: { authIdentityId: string; tenantId: string; role?: string }, { container }: any) => {
    const database = container.resolve(ContainerRegistrationKeys.DB)
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

    try {
      // Retrieve auth_identity
      const result = await database.query(
        `SELECT id, app_metadata FROM auth_identity WHERE id = $1`,
        [input.authIdentityId]
      )

      if (!result?.length) {
        throw new Error(`Auth identity not found: ${input.authIdentityId}`)
      }

      const authIdentity = result[0]
      const appMetadata = authIdentity.app_metadata || {}

      // Enhance with tenant metadata
      const enhancedMetadata = {
        ...appMetadata,
        tenant_id: input.tenantId,
        role: input.role || appMetadata.role || "customer",
      }

      logger.debug(
        `Enhanced auth_identity ${input.authIdentityId} with tenant ${input.tenantId}`
      )

      return { authIdentity: { ...authIdentity, app_metadata: enhancedMetadata } }
    } catch (error: any) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
      logger.error(`Failed to enhance auth identity: ${error.message}`)
      throw error
    }
  }
)

/**
 * Step 2: Generate JWT Token with Tenant Metadata
 */
const generateJwtTokenStep = createStep(
  "generate-jwt-token-with-tenant",
  async (
    input: { authIdentity: any; actorType: string; actorId: string; tenantId: string },
    { container }: any
  ) => {
    const config = container.resolve("configModule")
    const logger = container.resolve(ContainerRegistrationKeys.LOGGER)

    try {
      const { authIdentity, actorType, actorId, tenantId } = input

      if (!config?.projectConfig?.http?.jwtSecret) {
        throw new Error("JWT_SECRET not configured")
      }

      const jwtSecret = config.projectConfig.http.jwtSecret
      const jwtExpiresIn = config.projectConfig.http.jwtExpiresIn || "24h"

      // Build JWT payload with tenant metadata
      const tokenPayload = {
        actor_id: actorId,
        actor_type: actorType,
        auth_identity_id: authIdentity.id,
        app_metadata: {
          ...authIdentity.app_metadata,
          tenant_id: tenantId, // CRITICAL: Include tenant_id for token scoping
        },
      }

      // Generate JWT token
      const token = jwt.sign(tokenPayload, jwtSecret, {
        expiresIn: jwtExpiresIn,
        algorithm: "HS256",
      })

      logger.info(
        `JWT token generated for actor ${actorType}:${actorId} on tenant ${tenantId}`
      )

      return { token }
    } catch (error: any) {
      const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
      logger.error(`Failed to generate JWT token: ${error.message}`)
      throw error
    }
  }
)

/**
 * Main Workflow: Generate Tenant JWT
 */
export const generateTenantJwtWorkflow = createWorkflow(
  "generate-tenant-jwt",
  (input: GenerateTenantJwtInput) => {
    const { authIdentityId, tenantId, actorType, actorId, role } = input

    // Step 1: Enhance auth identity with tenant metadata
    const { authIdentity } = enhanceAuthIdentityWithTenantStep({
      authIdentityId,
      tenantId,
      role,
    })

    // Step 2: Generate JWT token with tenant metadata
    const { token } = generateJwtTokenStep({
      authIdentity,
      actorType,
      actorId,
      tenantId,
    })

    return new WorkflowResponse({ token })
  }
)

/**
 * Helper: Verify JWT Token Contains Tenant ID
 * (Can be used in tests or for validation)
 */
export function decodeJwtToken(token: string): any {
  try {
    return jwt.decode(token)
  } catch (error) {
    throw new Error("Invalid JWT token")
  }
}

/**
 * Helper: Verify tenant_id in JWT token matches expected tenant
 */
export function verifyTokenTenant(token: string, expectedTenantId: string): boolean {
  try {
    const decoded = jwt.decode(token) as any
    return decoded?.app_metadata?.tenant_id === expectedTenantId
  } catch {
    return false
  }
}
