import { Module } from "@medusajs/framework/utils"
import SpacesClient from "./spaces-client"

/**
 * Storage Module - DigitalOcean Spaces Integration
 *
 * Registers the SpacesClient as a MedusaJS module for dependency injection.
 * Provides file upload, deletion, and management capabilities to other modules.
 *
 * Usage in other modules:
 * const spacesClient = container.resolve("spacesClient")
 * const result = await spacesClient.uploadFile(buffer, key, contentType, tenantId)
 */
export default Module("storage", {
  service: SpacesClient,
})
