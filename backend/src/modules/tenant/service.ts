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
}

export default TenantService
