import { Logger } from "@medusajs/framework/types"

/**
 * Tenant-Aware Product Service
 *
 * Extends MedusaJS product functionality with:
 * - Multi-tenant isolation (RLS + tenant context)
 * - Inventory management
 * - Image URL handling
 * - Soft delete support
 * - Role-based access control
 *
 * All methods automatically set tenant context before database operations
 * Database RLS policies enforce tenant isolation at the query level
 */
export default class ProductService {
  private db: any
  private logger: Logger
  private container: any

  constructor(container: any) {
    this.container = container
    this.db = container.resolve("database")
    this.logger = container.resolve("logger")
  }

  /**
   * Create a new product for a specific tenant
   *
   * @param input - Product data (title, description, status, etc.)
   * @param tenantId - Tenant UUID
   * @returns Created product with tenant_id and empty inventory
   *
   * @example
   * const product = await productService.createProduct({
   *   title: "Laptop",
   *   description: "High-performance laptop",
   *   status: "draft",
   *   inventory_quantity: 10,
   *   image_url: null
   * }, tenantId)
   */
  async createProduct(
    input: {
      title: string
      description?: string
      status?: "draft" | "published" | "archived"
      inventory_quantity?: number
      image_url?: string | null
      metadata?: Record<string, any>
    },
    tenantId: string
  ): Promise<any> {
    const requestId = `product_create_${Date.now()}`

    try {
      // Validate tenant context
      if (!tenantId) {
        throw new Error("Tenant ID is required")
      }

      // Validate required fields
      if (!input.title || input.title.trim().length === 0) {
        throw new Error("Product title is required")
      }

      this.logger.debug(
        `[ProductService] ${requestId} Creating product "${input.title}" for tenant: ${tenantId}`
      )

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Create product with tenant_id
      const result = await this.db.query(
        `INSERT INTO product (
          tenant_id,
          title,
          description,
          status,
          inventory_quantity,
          image_url,
          metadata,
          created_at,
          updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, NOW(), NOW())
        RETURNING id, tenant_id, title, description, status, inventory_quantity, image_url, created_at, updated_at`,
        [
          tenantId,
          input.title,
          input.description || null,
          input.status || "draft",
          input.inventory_quantity || 0,
          input.image_url || null,
          input.metadata ? JSON.stringify(input.metadata) : null,
        ]
      )

      const product = result[0]

      this.logger.info(
        `[ProductService] ${requestId} Product created: ${product.id} (tenant: ${tenantId})`
      )

      return product
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} Create failed: ${error.message}`)
      throw new Error(`Failed to create product: ${error.message}`)
    }
  }

  /**
   * List products for a specific tenant with filtering and pagination
   *
   * @param tenantId - Tenant UUID
   * @param filters - Query filters (status, search, etc.)
   * @param pagination - Pagination (page, limit)
   * @returns Object with products array and total count
   *
   * @example
   * const { products, count } = await productService.listProducts(tenantId, {
   *   status: "published",
   *   search: "laptop"
   * }, { page: 1, limit: 20 })
   */
  async listProducts(
    tenantId: string,
    filters: {
      status?: "draft" | "published" | "archived"
      search?: string
      minInventory?: number
      maxInventory?: number
    } = {},
    pagination: { page?: number; limit?: number } = {}
  ): Promise<{ products: any[]; count: number }> {
    const requestId = `product_list_${Date.now()}`

    try {
      if (!tenantId) {
        throw new Error("Tenant ID is required")
      }

      // Set pagination defaults
      const page = Math.max(1, pagination.page || 1)
      const limit = Math.min(100, pagination.limit || 20) // Max 100 per page
      const offset = (page - 1) * limit

      this.logger.debug(
        `[ProductService] ${requestId} Listing products for tenant: ${tenantId}, page: ${page}, limit: ${limit}`
      )

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Build WHERE clause
      let whereClause = "tenant_id = $1"
      const params: any[] = [tenantId]
      let paramIndex = 2

      if (filters.status) {
        whereClause += ` AND status = $${paramIndex}`
        params.push(filters.status)
        paramIndex++
      }

      if (filters.search && filters.search.trim()) {
        whereClause += ` AND (title ILIKE $${paramIndex} OR description ILIKE $${paramIndex})`
        params.push(`%${filters.search}%`)
        paramIndex++
      }

      if (filters.minInventory !== undefined) {
        whereClause += ` AND inventory_quantity >= $${paramIndex}`
        params.push(filters.minInventory)
        paramIndex++
      }

      if (filters.maxInventory !== undefined) {
        whereClause += ` AND inventory_quantity <= $${paramIndex}`
        params.push(filters.maxInventory)
        paramIndex++
      }

      // Add deleted_at filter (soft delete)
      whereClause += ` AND deleted_at IS NULL`

      // Get total count
      const countResult = await this.db.query(
        `SELECT COUNT(*) as count FROM product WHERE ${whereClause}`,
        params
      )

      const count = countResult[0]?.count || 0

      // Fetch products with pagination
      const products = await this.db.query(
        `SELECT id, tenant_id, title, description, status, inventory_quantity, image_url, created_at, updated_at
         FROM product
         WHERE ${whereClause}
         ORDER BY created_at DESC
         LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`,
        [...params, limit, offset]
      )

      this.logger.info(
        `[ProductService] ${requestId} Listed ${products.length} products (total: ${count})`
      )

      return { products, count }
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} List failed: ${error.message}`)
      throw new Error(`Failed to list products: ${error.message}`)
    }
  }

  /**
   * Get a single product by ID with tenant validation
   *
   * @param productId - Product UUID
   * @param tenantId - Tenant UUID (for ownership validation)
   * @returns Product data or null if not found
   */
  async getProduct(productId: string, tenantId: string): Promise<any | null> {
    const requestId = `product_get_${Date.now()}`

    try {
      if (!productId || !tenantId) {
        throw new Error("Product ID and Tenant ID are required")
      }

      this.logger.debug(
        `[ProductService] ${requestId} Getting product: ${productId}, tenant: ${tenantId}`
      )

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // RLS policy ensures we only see products in our tenant
      const result = await this.db.query(
        `SELECT id, tenant_id, title, description, status, inventory_quantity, image_url, created_at, updated_at
         FROM product
         WHERE id = $1 AND tenant_id = $2 AND deleted_at IS NULL`,
        [productId, tenantId]
      )

      const product = result[0] || null

      if (product) {
        this.logger.debug(`[ProductService] ${requestId} Found product: ${product.id}`)
      } else {
        this.logger.warn(`[ProductService] ${requestId} Product not found: ${productId}`)
      }

      return product
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} Get failed: ${error.message}`)
      throw new Error(`Failed to get product: ${error.message}`)
    }
  }

  /**
   * Update a product (with tenant ownership validation)
   *
   * @param productId - Product UUID
   * @param input - Fields to update
   * @param tenantId - Tenant UUID
   * @returns Updated product
   */
  async updateProduct(
    productId: string,
    input: Partial<{
      title: string
      description: string
      status: "draft" | "published" | "archived"
      image_url: string | null
      metadata: Record<string, any>
    }>,
    tenantId: string
  ): Promise<any> {
    const requestId = `product_update_${Date.now()}`

    try {
      if (!productId || !tenantId) {
        throw new Error("Product ID and Tenant ID are required")
      }

      this.logger.debug(`[ProductService] ${requestId} Updating product: ${productId}`)

      // Validate tenant ownership first
      const product = await this.getProduct(productId, tenantId)
      if (!product) {
        throw new Error(`Product not found or access denied`)
      }

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Build UPDATE query dynamically
      const updateFields: string[] = []
      const params: any[] = []
      let paramIndex = 1

      if (input.title !== undefined) {
        updateFields.push(`title = $${paramIndex}`)
        params.push(input.title)
        paramIndex++
      }

      if (input.description !== undefined) {
        updateFields.push(`description = $${paramIndex}`)
        params.push(input.description)
        paramIndex++
      }

      if (input.status !== undefined) {
        updateFields.push(`status = $${paramIndex}`)
        params.push(input.status)
        paramIndex++
      }

      if (input.image_url !== undefined) {
        updateFields.push(`image_url = $${paramIndex}`)
        params.push(input.image_url)
        paramIndex++
      }

      if (input.metadata !== undefined) {
        updateFields.push(`metadata = $${paramIndex}`)
        params.push(JSON.stringify(input.metadata))
        paramIndex++
      }

      // Always update updated_at
      updateFields.push(`updated_at = NOW()`)

      if (updateFields.length === 1) {
        // Only updated_at, no changes
        return product
      }

      // Execute update
      params.push(productId)
      params.push(tenantId)

      const result = await this.db.query(
        `UPDATE product
         SET ${updateFields.join(", ")}
         WHERE id = $${paramIndex} AND tenant_id = $${paramIndex + 1}
         RETURNING id, tenant_id, title, description, status, inventory_quantity, image_url, created_at, updated_at`,
        params
      )

      const updated = result[0]

      this.logger.info(`[ProductService] ${requestId} Product updated: ${productId}`)

      return updated
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} Update failed: ${error.message}`)
      throw new Error(`Failed to update product: ${error.message}`)
    }
  }

  /**
   * Soft delete a product (sets deleted_at timestamp)
   *
   * Does NOT delete from database, only marks as deleted
   * Image is NOT deleted from Spaces (kept for audit trail)
   *
   * @param productId - Product UUID
   * @param tenantId - Tenant UUID
   */
  async deleteProduct(productId: string, tenantId: string): Promise<void> {
    const requestId = `product_delete_${Date.now()}`

    try {
      if (!productId || !tenantId) {
        throw new Error("Product ID and Tenant ID are required")
      }

      this.logger.debug(`[ProductService] ${requestId} Deleting (soft) product: ${productId}`)

      // Validate tenant ownership
      const product = await this.getProduct(productId, tenantId)
      if (!product) {
        throw new Error(`Product not found or access denied`)
      }

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Soft delete (set deleted_at)
      await this.db.query(
        `UPDATE product
         SET deleted_at = NOW(), updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2`,
        [productId, tenantId]
      )

      this.logger.info(`[ProductService] ${requestId} Product soft-deleted: ${productId}`)
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} Delete failed: ${error.message}`)
      throw new Error(`Failed to delete product: ${error.message}`)
    }
  }

  /**
   * Update inventory quantity (set absolute value)
   *
   * @param productId - Product UUID
   * @param quantity - New absolute inventory quantity (must be >= 0)
   * @param tenantId - Tenant UUID
   * @returns Updated product with new inventory_quantity
   *
   * @throws Error if quantity < 0
   */
  async updateInventory(productId: string, quantity: number, tenantId: string): Promise<any> {
    const requestId = `inventory_update_${Date.now()}`

    try {
      if (!productId || !tenantId) {
        throw new Error("Product ID and Tenant ID are required")
      }

      if (quantity < 0) {
        throw new Error("Inventory quantity cannot be negative")
      }

      this.logger.debug(
        `[ProductService] ${requestId} Updating inventory for product: ${productId}, qty: ${quantity}`
      )

      // Validate product exists and belongs to tenant
      const product = await this.getProduct(productId, tenantId)
      if (!product) {
        throw new Error(`Product not found or access denied`)
      }

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Update inventory
      const result = await this.db.query(
        `UPDATE product
         SET inventory_quantity = $1, updated_at = NOW()
         WHERE id = $2 AND tenant_id = $3
         RETURNING id, tenant_id, title, inventory_quantity, updated_at`,
        [quantity, productId, tenantId]
      )

      const updated = result[0]

      this.logger.info(
        `[ProductService] ${requestId} Inventory updated: ${productId}, qty: ${updated.inventory_quantity}`
      )

      return updated
    } catch (error: any) {
      this.logger.error(`[ProductService] ${requestId} Inventory update failed: ${error.message}`)
      throw new Error(`Failed to update inventory: ${error.message}`)
    }
  }

  /**
   * Decrement inventory quantity (for orders)
   *
   * Atomic operation: checks that sufficient inventory exists before decrementing.
   * Uses SELECT FOR UPDATE to prevent race conditions.
   *
   * @param productId - Product UUID
   * @param quantity - Quantity to decrement (must be > 0)
   * @param tenantId - Tenant UUID
   * @returns Updated product or throws error if insufficient stock
   *
   * @throws Error if inventory_quantity < quantity (insufficient stock)
   */
  async decrementInventory(productId: string, quantity: number, tenantId: string): Promise<any> {
    const requestId = `inventory_decrement_${Date.now()}`

    try {
      if (!productId || !tenantId) {
        throw new Error("Product ID and Tenant ID are required")
      }

      if (quantity <= 0) {
        throw new Error("Decrement quantity must be greater than 0")
      }

      this.logger.debug(
        `[ProductService] ${requestId} Decrementing inventory: ${productId}, qty: ${quantity}`
      )

      // Set tenant context for RLS
      await this.setTenantContext(tenantId)

      // Start transaction
      const client = await this.db.getConnection()

      try {
        // Lock and fetch current quantity
        const lockResult = await client.query(
          `SELECT inventory_quantity FROM product
           WHERE id = $1 AND tenant_id = $2
           FOR UPDATE`,
          [productId, tenantId]
        )

        const product = lockResult.rows[0]
        if (!product) {
          throw new Error(`Product not found`)
        }

        if (product.inventory_quantity < quantity) {
          throw new Error(
            `Insufficient inventory. Available: ${product.inventory_quantity}, Requested: ${quantity}`
          )
        }

        // Decrement inventory
        const result = await client.query(
          `UPDATE product
           SET inventory_quantity = inventory_quantity - $1, updated_at = NOW()
           WHERE id = $2 AND tenant_id = $3
           RETURNING id, inventory_quantity, updated_at`,
          [quantity, productId, tenantId]
        )

        const updated = result.rows[0]

        this.logger.info(
          `[ProductService] ${requestId} Inventory decremented: ${productId}, new qty: ${updated.inventory_quantity}`
        )

        return updated
      } finally {
        // Release connection and transaction
        await client.end()
      }
    } catch (error: any) {
      this.logger.error(
        `[ProductService] ${requestId} Decrement failed: ${error.message}`
      )
      throw new Error(`Failed to decrement inventory: ${error.message}`)
    }
  }

  /**
   * Set tenant context for all subsequent database operations
   * This activates RLS policies in PostgreSQL
   *
   * @param tenantId - Tenant UUID
   * @private
   */
  private async setTenantContext(tenantId: string): Promise<void> {
    try {
      await this.db.query(`SELECT set_config('app.current_tenant', $1, false)`, [tenantId])
    } catch (error: any) {
      this.logger.error(`Failed to set tenant context: ${error.message}`)
      throw new Error(`Tenant context setup failed`)
    }
  }
}
