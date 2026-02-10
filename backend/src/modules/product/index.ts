import { Module } from "@medusajs/framework/utils"
import ProductService from "./service"

/**
 * Product Module - Multi-Tenant Product Management
 *
 * Registers the ProductService as a MedusaJS module for dependency injection.
 * Provides tenant-scoped product CRUD operations, inventory management, and image handling.
 *
 * Features:
 * - Create, read, update, delete products per tenant
 * - Inventory tracking with stock decrement on orders
 * - Product statuses: draft, published, archived
 * - Soft delete support (marked with deleted_at timestamp)
 * - Multi-tenant isolation enforced by RLS policies
 *
 * Usage in other modules:
 * const productService = container.resolve("productService")
 * const product = await productService.createProduct({title: "..."}, tenantId)
 */
export default Module("product", {
  service: ProductService,
})
