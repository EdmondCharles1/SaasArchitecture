import { Module } from "@medusajs/framework/utils"
import TenantAuthService from "./service"

/**
 * Tenant Auth Module
 *
 * Extends MedusaJS authentication with multi-tenant support.
 * Enables:
 * - Same email registration on different tenants
 * - JWT tokens scoped by tenant_id
 * - Tenant isolation at database level (RLS)
 * - Role-based access (customer, merchant, admin)
 */
export default Module("tenant-auth", {
  service: TenantAuthService,
})
