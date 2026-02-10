import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import jwt from "jsonwebtoken"
import { getTenantContext } from "./tenant-context"

/**
 * Tenant-Aware Authentication Middleware
 *
 * Validates that JWT tokens are used within the correct tenant context.
 * Prevents cross-tenant token usage by:
 * 1. Extracting JWT from Authorization header
 * 2. Decoding token to get tenant_id from app_metadata
 * 3. Comparing with current tenant context (from AsyncLocalStorage)
 * 4. Rejecting if there's a mismatch
 *
 * Usage: Attach to authenticated routes that require tenant scoping
 */
export function createTenantAuthMiddleware() {
  return async (req: MedusaRequest, res: MedusaResponse, next: Function) => {
    const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
    const config = req.scope.resolve("configModule")

    const requestId = `auth_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      // Step 1: Get Authorization header
      const authHeader = req.headers.authorization

      // If no auth header, let next middleware handle it
      if (!authHeader) {
        logger.debug(`[Tenant Auth] ${requestId} No auth header provided`)
        return next()
      }

      // Step 2: Extract Bearer token
      if (!authHeader.startsWith("Bearer ")) {
        logger.debug(`[Tenant Auth] ${requestId} Invalid auth header format`)
        return next()
      }

      const token = authHeader.substring(7)

      // Step 3: Decode JWT (without verification - we trust MedusaJS already verified it)
      let decoded: any
      try {
        decoded = jwt.decode(token)
        if (!decoded) {
          logger.warn(`[Tenant Auth] ${requestId} Failed to decode token`)
          return res.status(401).json({
            error: "invalid_token",
            message: "Token is invalid",
          })
        }
      } catch (error) {
        logger.warn(`[Tenant Auth] ${requestId} Token decode error`)
        return res.status(401).json({
          error: "invalid_token",
          message: "Token is invalid",
        })
      }

      // Step 4: Get tenant_id from JWT
      const tokenTenantId = decoded.app_metadata?.tenant_id

      if (!tokenTenantId) {
        logger.warn(`[Tenant Auth] ${requestId} Token missing tenant_id in app_metadata`)
        return res.status(401).json({
          error: "invalid_token",
          message: "Token is missing tenant information",
        })
      }

      // Step 5: Get current tenant context
      const tenantContext = getTenantContext()

      if (!tenantContext) {
        logger.warn(`[Tenant Auth] ${requestId} No tenant context in request`)
        return res.status(403).json({
          error: "missing_tenant_context",
          message: "Tenant context is required for authenticated requests",
        })
      }

      // Step 6: Verify tenant_id matches
      if (tokenTenantId !== tenantContext.tenantId) {
        logger.warn(
          `[Tenant Auth] ${requestId} Tenant mismatch: token=${tokenTenantId}, context=${tenantContext.tenantId}`
        )

        return res.status(403).json({
          error: "tenant_mismatch",
          message: "You do not have permission to access this store",
          requestId,
        })
      }

      logger.debug(
        `[Tenant Auth] ${requestId} Token verified for tenant: ${tokenTenantId}`
      )

      // Step 7: Attach auth info to request for use in routes
      ;(req as any).tenantAuth = {
        tenantId: tokenTenantId,
        actorId: decoded.actor_id,
        actorType: decoded.actor_type,
        role: decoded.app_metadata?.role,
        verified: true,
      }

      // Continue to next middleware
      next()
    } catch (error: any) {
      const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
      logger.error(`[Tenant Auth] ${requestId} Unexpected error: ${error.message}`)

      return res.status(500).json({
        error: "auth_error",
        message: "Authentication error occurred",
      })
    }
  }
}

/**
 * Helper: Extract tenant auth info from request
 * Use in route handlers: const tenantAuth = getTenantAuthFromRequest(req)
 */
export function getTenantAuthFromRequest(req: MedusaRequest): any {
  return (req as any).tenantAuth || null
}

/**
 * Helper: Verify user has required role
 * Use in route handlers to enforce role-based access
 */
export function requireRole(...allowedRoles: string[]) {
  return (req: MedusaRequest, res: MedusaResponse, next: Function) => {
    const tenantAuth = getTenantAuthFromRequest(req)

    if (!tenantAuth) {
      return res.status(401).json({
        error: "unauthorized",
        message: "Authentication required",
      })
    }

    if (!allowedRoles.includes(tenantAuth.role)) {
      const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)
      logger.warn(
        `Access denied for user ${tenantAuth.actorId}: required role ${allowedRoles.join(
          " or "
        )}, has ${tenantAuth.role}`
      )

      return res.status(403).json({
        error: "forbidden",
        message: "You do not have permission to perform this action",
      })
    }

    next()
  }
}
