import { MedusaService } from "@medusajs/framework/utils"
import { Tenant } from "./models/tenant"

/**
 * TenantService
 * Handles all tenant-related operations
 * Interacts with the tenants table for multi-tenant isolation
 */
class TenantService extends MedusaService<typeof Tenant> {
  protected readonly models_ = [Tenant]

  /**
   * Retrieve a single tenant by ID or slug
   */
  async retrieve(
    tenantId: string,
    config?: Record<string, any>
  ): Promise<Tenant> {
    return await this.retrieve_(tenantId, config)
  }

  /**
   * List tenants with optional filtering
   */
  async list(
    filters?: Record<string, any>,
    config?: Record<string, any>
  ): Promise<Tenant[]> {
    return await this.list_(filters || {}, config)
  }

  /**
   * Create a new tenant
   */
  async create(data: Partial<Tenant>): Promise<Tenant> {
    return await this.create_(data)
  }

  /**
   * Update an existing tenant
   */
  async update(tenantId: string, data: Partial<Tenant>): Promise<Tenant> {
    return await this.update_(tenantId, data)
  }

  /**
   * Delete a tenant
   */
  async delete(tenantId: string): Promise<void> {
    await this.delete_(tenantId)
  }

  /**
   * Get tenant payment configuration
   * Retrieves payment_config JSONB from tenant
   */
  async getPaymentConfig(tenantId: string): Promise<Record<string, any> | null> {
    try {
      const tenant = await this.retrieve(tenantId)
      return tenant?.payment_config || null
    } catch (error) {
      return null
    }
  }

  /**
   * Update tenant payment configuration
   * Merges new payment config with existing config
   */
  async updatePaymentConfig(
    tenantId: string,
    config: Record<string, any>
  ): Promise<Tenant> {
    try {
      const tenant = await this.retrieve(tenantId)
      const currentConfig = tenant?.payment_config || {}

      // Merge new config with existing config
      const updatedConfig = {
        ...currentConfig,
        ...config,
      }

      return await this.update(tenantId, {
        payment_config: updatedConfig,
      })
    } catch (error) {
      throw new Error(`Failed to update payment config for tenant ${tenantId}: ${error}`)
    }
  }

  /**
   * Check if a payment provider is enabled for tenant
   */
  async isPaymentProviderEnabled(tenantId: string, provider: string): Promise<boolean> {
    try {
      const config = await this.getPaymentConfig(tenantId)

      if (!config) {
        return false
      }

      // Check if provider config exists
      const providerKey = `${provider}_encrypted`
      return !!(config[providerKey] && config[providerKey].client_id)
    } catch (error) {
      return false
    }
  }

  /**
   * Enable a payment provider for tenant
   */
  async enablePaymentProvider(
    tenantId: string,
    provider: string,
    credentials: Record<string, any>
  ): Promise<Tenant> {
    try {
      const config = {
        [`${provider}_encrypted`]: credentials,
      }

      return await this.updatePaymentConfig(tenantId, config)
    } catch (error) {
      throw new Error(`Failed to enable ${provider} for tenant ${tenantId}: ${error}`)
    }
  }

  /**
   * Disable a payment provider for tenant
   */
  async disablePaymentProvider(tenantId: string, provider: string): Promise<Tenant> {
    try {
      const tenant = await this.retrieve(tenantId)
      const currentConfig = tenant?.payment_config || {}

      // Remove provider config
      const { [`${provider}_encrypted`]: _, ...updatedConfig } = currentConfig

      return await this.update(tenantId, {
        payment_config: updatedConfig,
      })
    } catch (error) {
      throw new Error(`Failed to disable ${provider} for tenant ${tenantId}: ${error}`)
    }
  }
}

export default TenantService
