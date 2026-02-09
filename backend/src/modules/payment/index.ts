import { Module } from "@medusajs/framework/utils"
import MonCashProviderService from "./providers/moncash"

/**
 * Payment Module
 * Handles all payment provider integrations
 * Currently supports: MonCash
 */
export const paymentModule = new Module("payment", {
  providers: [MonCashProviderService],
})

export { MonCashProviderService }
export default paymentModule
