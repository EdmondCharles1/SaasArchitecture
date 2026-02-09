import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

/**
 * Admin Payment Credentials API
 * Manages payment provider credentials for tenants
 * All operations are tenant-scoped and respect multi-tenant isolation
 */

/**
 * GET /admin/payment-credentials/moncash
 * Check if MonCash is configured for the current tenant
 */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<MedusaResponse> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    logger.info("[Payment Credentials] GET /admin/payment-credentials/moncash")

    // Get tenant context from request
    const tenantId = req.headers["x-tenant-id"] as string

    if (!tenantId) {
      logger.warn("[Payment Credentials] Missing X-Tenant-Id header")
      return res.status(400).json({
        error: "missing_tenant_id",
        message: "X-Tenant-Id header is required",
      })
    }

    // Get tenant service
    const tenantService = req.scope.resolve("tenantService") as any

    // Check if MonCash is configured
    const isConfigured = await tenantService.isPaymentProviderEnabled(tenantId, "moncash")

    logger.info(`[Payment Credentials] MonCash configuration status for tenant ${tenantId}: ${isConfigured}`)

    return res.status(200).json({
      provider: "moncash",
      configured: isConfigured,
      tenant_id: tenantId,
      message: isConfigured
        ? "MonCash is configured for this tenant"
        : "MonCash is not configured for this tenant",
    })
  } catch (error) {
    logger.error(`[Payment Credentials] GET error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An error occurred checking payment credentials",
    })
  }
}

/**
 * POST /admin/payment-credentials/moncash
 * Save MonCash credentials for the current tenant
 * Credentials are encrypted before storage
 */
export async function POST(req: MedusaRequest, res: MedusaResponse): Promise<MedusaResponse> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    logger.info("[Payment Credentials] POST /admin/payment-credentials/moncash")

    // Get tenant context from request
    const tenantId = req.headers["x-tenant-id"] as string

    if (!tenantId) {
      logger.warn("[Payment Credentials] Missing X-Tenant-Id header")
      return res.status(400).json({
        error: "missing_tenant_id",
        message: "X-Tenant-Id header is required",
      })
    }

    // Parse request body
    const { client_id, client_secret, environment } = req.body as {
      client_id?: string
      client_secret?: string
      environment?: string
    }

    // Validate required fields
    if (!client_id || !client_secret) {
      logger.warn("[Payment Credentials] Missing required fields: client_id or client_secret")
      return res.status(400).json({
        error: "missing_fields",
        message: "client_id and client_secret are required",
      })
    }

    // Get credential service and tenant service
    const credentialService = req.scope.resolve("credentialService") as any
    const tenantService = req.scope.resolve("tenantService") as any

    try {
      // Validate credentials format
      credentialService.validateMonCashCredentials({
        client_id,
        client_secret,
        environment,
      })

      logger.info(`[Payment Credentials] Credentials validated for tenant ${tenantId}`)
    } catch (validationError) {
      logger.warn(`[Payment Credentials] Validation error: ${validationError}`)
      return res.status(400).json({
        error: "invalid_credentials",
        message: validationError instanceof Error ? validationError.message : String(validationError),
      })
    }

    try {
      // Encrypt credentials
      const encryptedCredentials = credentialService.encryptCredentials({
        client_id,
        client_secret,
        environment: environment || "sandbox",
      })

      // Enable MonCash provider for tenant
      await tenantService.enablePaymentProvider(tenantId, "moncash", encryptedCredentials)

      logger.info(
        `[Payment Credentials] MonCash credentials saved for tenant ${tenantId}: ${credentialService.sanitizeForLogging({
          client_id,
          client_secret,
          environment,
        })}`
      )

      return res.status(200).json({
        success: true,
        provider: "moncash",
        tenant_id: tenantId,
        environment: environment || "sandbox",
        configured_at: new Date().toISOString(),
        message: "MonCash credentials saved successfully",
      })
    } catch (storageError) {
      logger.error(`[Payment Credentials] Failed to save credentials: ${storageError}`)
      return res.status(500).json({
        error: "storage_error",
        message: "Failed to save payment credentials",
      })
    }
  } catch (error) {
    logger.error(`[Payment Credentials] POST error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An error occurred saving payment credentials",
    })
  }
}

/**
 * DELETE /admin/payment-credentials/moncash
 * Remove MonCash credentials for the current tenant
 */
export async function DELETE(req: MedusaRequest, res: MedusaResponse): Promise<MedusaResponse> {
  const logger = req.scope.resolve(ContainerRegistrationKeys.LOGGER)

  try {
    logger.info("[Payment Credentials] DELETE /admin/payment-credentials/moncash")

    // Get tenant context from request
    const tenantId = req.headers["x-tenant-id"] as string

    if (!tenantId) {
      logger.warn("[Payment Credentials] Missing X-Tenant-Id header")
      return res.status(400).json({
        error: "missing_tenant_id",
        message: "X-Tenant-Id header is required",
      })
    }

    // Get tenant service
    const tenantService = req.scope.resolve("tenantService") as any

    try {
      // Disable MonCash provider for tenant
      await tenantService.disablePaymentProvider(tenantId, "moncash")

      logger.info(`[Payment Credentials] MonCash credentials removed for tenant ${tenantId}`)

      return res.status(200).json({
        success: true,
        provider: "moncash",
        tenant_id: tenantId,
        message: "MonCash credentials removed successfully",
      })
    } catch (storageError) {
      logger.error(`[Payment Credentials] Failed to delete credentials: ${storageError}`)
      return res.status(500).json({
        error: "deletion_error",
        message: "Failed to remove payment credentials",
      })
    }
  } catch (error) {
    logger.error(`[Payment Credentials] DELETE error: ${error}`)
    return res.status(500).json({
      error: "internal_error",
      message: "An error occurred removing payment credentials",
    })
  }
}
