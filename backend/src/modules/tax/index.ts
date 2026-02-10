import { Module } from "@medusajs/framework/utils"
import { createHaitiTaxProvider, HaitiTaxProvider } from "./providers/haiti"

/**
 * Tax Module
 * Manages tax calculation with pluggable provider architecture
 *
 * Providers:
 * - haiti-tca: Haiti TCA (Taxe sur la Consommation) 10% provider
 *
 * Features:
 * - Per-tenant tax configuration
 * - Regional rate overrides
 * - Product category exemptions
 * - Fallback to default rate on errors
 * - Graceful error handling with logging
 */

export default Module(
  "tax",
  {},
  {
    loaders: [
      async (container) => {
        const logger = container.resolve("logger")
        const db = container.resolve("database")

        // Create Haiti TCA tax provider
        const haitiTaxProvider = createHaitiTaxProvider(
          logger,
          db,
          {
            default_rate: 0.10, // 10% TCA
            regional_rates: {
              "port-au-prince": 0.10,
              "cap-haitien": 0.10,
            },
            exempt_categories: [],
          }
        )

        // Register provider in container
        container.register("haitiTaxProvider", haitiTaxProvider)

        // Log initialization
        logger.info("[Tax Module] Haiti TCA provider initialized successfully")

        // Health check
        const isHealthy = await haitiTaxProvider.healthCheck()
        if (!isHealthy) {
          logger.warn(
            "[Tax Module] Health check failed - tax calculations may fail"
          )
        }
      },
    ],
  }
)

export { HaitiTaxProvider } from "./providers/haiti"
export type { TaxableItem, TaxLine, TaxCalculationContext, HaitiTaxConfig } from "./providers/haiti"
