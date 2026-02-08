import { Module } from "@medusajs/framework/utils"
import { Tenant } from "./models/tenant"
import TenantService from "./service"

/**
 * Tenant Module
 * Handles multi-tenant SaaS functionality
 */
export const tenantModule = new Module("tenant", {
  models: [Tenant],
  service: TenantService,
})

export { Tenant, TenantService }
export default tenantModule
