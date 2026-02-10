import { Logger } from "@medusajs/framework/types"

/**
 * HaitiTaxProvider
 * Implements Haiti TCA (Taxe sur la Consommation) tax calculation
 * TCA is a 10% consumption tax on all goods and services in Haiti
 *
 * Configuration:
 * - default_rate: 0.10 (10% TCA)
 * - regional_rates: Optional per-region rate overrides
 * - exempt_categories: Product categories exempt from TCA
 */
export interface TaxableItem {
  id: string
  product_id: string
  quantity: number
  unit_price: number
  total: number
  category?: string
}

export interface TaxLine {
  code: string
  name: string
  rate: number
  amount: number
  metadata?: any
}

export interface TaxCalculationContext {
  tenantId: string
  region?: string
  customerId?: string
  metadata?: any
}

export interface HaitiTaxConfig {
  default_rate: number
  regional_rates?: Record<string, number>
  exempt_categories?: string[]
}

export class HaitiTaxProvider {
  private readonly logger: Logger
  private readonly db: any
  private readonly config: HaitiTaxConfig

  constructor(
    logger: Logger,
    db: any,
    config?: HaitiTaxConfig
  ) {
    this.logger = logger
    this.db = db
    this.config = config || {
      default_rate: 0.10,
      regional_rates: {
        "port-au-prince": 0.10,
        "cap-haitien": 0.10,
      },
      exempt_categories: [],
    }
  }

  /**
   * Calculate tax for items
   * Returns tax lines with breakdown for display
   */
  async calculateTax(
    items: TaxableItem[],
    context: TaxCalculationContext
  ): Promise<{
    total: number
    lines: TaxLine[]
    rate: number
    currency: string
  }> {
    const requestId = `tax_calc_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`

    try {
      // Get tenant tax configuration
      const tenantConfig = await this.getTenantConfig(context.tenantId)
      const rate = this.getApplicableRate(tenantConfig, context.region)

      // Calculate taxable amount
      let taxableAmount = 0
      const lines: TaxLine[] = []

      for (const item of items) {
        // Check if item is exempt
        if (this.isItemExempt(item, tenantConfig)) {
          this.logger.debug(
            `[HaitiTaxProvider] ${requestId} Item exempt from tax: ${item.id} (category: ${item.category})`
          )
          continue
        }

        taxableAmount += item.total
      }

      // Calculate total tax
      const taxAmount = Math.round(taxableAmount * rate * 100) / 100

      // Create tax line
      lines.push({
        code: "TCA-HT",
        name: "Haiti TCA (Taxe sur la Consommation)",
        rate: rate,
        amount: taxAmount,
        metadata: {
          region: context.region,
          taxableAmount,
          itemCount: items.length,
        },
      })

      this.logger.debug(
        `[HaitiTaxProvider] ${requestId} Tax calculated: ${taxAmount} HTG at ${(rate * 100).toFixed(0)}% (taxable: ${taxableAmount})`
      )

      return {
        total: taxAmount,
        lines,
        rate,
        currency: "HTG",
      }
    } catch (error) {
      this.logger.error(
        `[HaitiTaxProvider] ${requestId} Tax calculation error: ${
          error instanceof Error ? error.message : String(error)
        }`
      )

      // Fallback to default rate on error
      const fallbackRate = this.config.default_rate
      const fallbackAmount = items.reduce((sum, item) => sum + item.total, 0) * fallbackRate

      this.logger.warn(
        `[HaitiTaxProvider] Using fallback rate ${(fallbackRate * 100).toFixed(0)}% due to calculation error`
      )

      return {
        total: fallbackAmount,
        lines: [
          {
            code: "TCA-HT",
            name: "Haiti TCA (Taxe sur la Consommation)",
            rate: fallbackRate,
            amount: fallbackAmount,
            metadata: { fallback: true },
          },
        ],
        rate: fallbackRate,
        currency: "HTG",
      }
    }
  }

  /**
   * Get tax rate for a line item
   * Used for per-item tax display in cart
   */
  async getLineItemTaxRate(
    item: TaxableItem,
    context: TaxCalculationContext
  ): Promise<number> {
    try {
      const tenantConfig = await this.getTenantConfig(context.tenantId)

      if (this.isItemExempt(item, tenantConfig)) {
        return 0
      }

      return this.getApplicableRate(tenantConfig, context.region)
    } catch (error) {
      this.logger.debug(
        `[HaitiTaxProvider] Failed to get line item tax rate: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return this.config.default_rate
    }
  }

  /**
   * Get tenant-specific tax configuration
   */
  private async getTenantConfig(tenantId: string): Promise<HaitiTaxConfig> {
    try {
      const result = await this.db.query(
        `SELECT config FROM tax_config
         WHERE tenant_id = $1 AND provider = $2 AND is_active = true`,
        [tenantId, "haiti-tca"]
      )

      if (result.rows.length > 0) {
        return result.rows[0].config as HaitiTaxConfig
      }

      // Create default config for tenant if not exists
      await this.createDefaultConfig(tenantId)
      return this.config
    } catch (error) {
      this.logger.warn(
        `[HaitiTaxProvider] Failed to get tenant config: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return this.config
    }
  }

  /**
   * Create default tax configuration for tenant
   */
  private async createDefaultConfig(tenantId: string): Promise<void> {
    try {
      await this.db.query(
        `INSERT INTO tax_config (tenant_id, provider, config, is_active)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (tenant_id, provider) DO NOTHING`,
        [
          tenantId,
          "haiti-tca",
          JSON.stringify(this.config),
          true,
        ]
      )

      this.logger.debug(
        `[HaitiTaxProvider] Created default tax config for tenant: ${tenantId}`
      )
    } catch (error) {
      this.logger.warn(
        `[HaitiTaxProvider] Failed to create default config: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }
  }

  /**
   * Get applicable tax rate for region
   */
  private getApplicableRate(config: HaitiTaxConfig, region?: string): number {
    if (!region) {
      return config.default_rate
    }

    const regionalRate = config.regional_rates?.[region.toLowerCase()]
    if (regionalRate !== undefined) {
      return regionalRate
    }

    return config.default_rate
  }

  /**
   * Check if item is exempt from tax
   */
  private isItemExempt(item: TaxableItem, config: HaitiTaxConfig): boolean {
    if (!item.category || !config.exempt_categories) {
      return false
    }

    return config.exempt_categories.includes(item.category.toLowerCase())
  }

  /**
   * Update tenant tax configuration
   */
  async updateTenantConfig(
    tenantId: string,
    config: Partial<HaitiTaxConfig>
  ): Promise<HaitiTaxConfig> {
    try {
      const result = await this.db.query(
        `UPDATE tax_config
         SET config = jsonb_set(config, '{}', $1), updated_at = NOW()
         WHERE tenant_id = $2 AND provider = $3
         RETURNING config`,
        [
          JSON.stringify({
            ...this.config,
            ...config,
          }),
          tenantId,
          "haiti-tca",
        ]
      )

      if (result.rows.length > 0) {
        this.logger.info(
          `[HaitiTaxProvider] Updated config for tenant: ${tenantId}`
        )
        return result.rows[0].config
      }

      throw new Error("Tax config not found")
    } catch (error) {
      this.logger.error(
        `[HaitiTaxProvider] Failed to update config: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      throw error
    }
  }

  /**
   * Get current provider configuration
   */
  getConfiguration(): HaitiTaxConfig {
    return this.config
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.db.query("SELECT 1")
      return true
    } catch (error) {
      this.logger.warn(
        `[HaitiTaxProvider] Health check failed: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
      return false
    }
  }
}

/**
 * Create HaitiTaxProvider instance
 */
export function createHaitiTaxProvider(
  logger: Logger,
  db: any,
  config?: HaitiTaxConfig
): HaitiTaxProvider {
  return new HaitiTaxProvider(logger, db, config)
}
