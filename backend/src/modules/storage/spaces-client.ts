import { S3Client, PutObjectCommand, DeleteObjectCommand, ListObjectsV2Command } from "@aws-sdk/client-s3"
import { getSignedUrl } from "@aws-sdk/s3-request-presigner"
import { GetObjectCommand } from "@aws-sdk/client-s3"
import { Logger } from "@medusajs/framework/types"

/**
 * DigitalOcean Spaces S3 Client
 *
 * Provides methods for uploading, deleting, and managing files in DigitalOcean Spaces.
 * Spaces is an S3-compatible object storage service.
 *
 * Features:
 * - Upload files with tenant-scoped paths
 * - Generate presigned URLs for temporary access
 * - Delete files (for image updates)
 * - List files in a bucket prefix
 * - Error handling and logging
 */
export default class SpacesClient {
  private s3Client: S3Client
  private bucket: string
  private region: string
  private endpoint: string
  private cdnUrl: string
  private logger: Logger

  constructor(container: any) {
    this.logger = container.resolve("logger")

    // Validate required environment variables
    if (!process.env.SPACES_ENDPOINT) {
      throw new Error("SPACES_ENDPOINT environment variable is required")
    }
    if (!process.env.SPACES_REGION) {
      throw new Error("SPACES_REGION environment variable is required")
    }
    if (!process.env.SPACES_BUCKET) {
      throw new Error("SPACES_BUCKET environment variable is required")
    }
    if (!process.env.SPACES_ACCESS_KEY_ID) {
      throw new Error("SPACES_ACCESS_KEY_ID environment variable is required")
    }
    if (!process.env.SPACES_SECRET_ACCESS_KEY) {
      throw new Error("SPACES_SECRET_ACCESS_KEY environment variable is required")
    }

    this.endpoint = process.env.SPACES_ENDPOINT
    this.region = process.env.SPACES_REGION
    this.bucket = process.env.SPACES_BUCKET
    this.cdnUrl = process.env.SPACES_CDN_URL || `https://${this.bucket}.${this.region}.cdn.digitaloceanspaces.com`

    // Initialize S3 client for DigitalOcean Spaces
    this.s3Client = new S3Client({
      endpoint: this.endpoint,
      region: this.region,
      credentials: {
        accessKeyId: process.env.SPACES_ACCESS_KEY_ID!,
        secretAccessKey: process.env.SPACES_SECRET_ACCESS_KEY!,
      },
      forcePathStyle: false, // Use virtual-hosted-style URLs (bucket.region.digitaloceanspaces.com)
    })

    this.logger.info(`[SpacesClient] Initialized for bucket: ${this.bucket}`)
  }

  /**
   * Upload a file to DigitalOcean Spaces
   *
   * @param file - File buffer to upload
   * @param key - S3 object key (path in bucket)
   * @param contentType - MIME type (e.g., "image/jpeg")
   * @param tenantId - Tenant ID for scoped path (optional, prepended to key)
   * @returns Promise with uploaded file info including URL
   *
   * Example:
   * const result = await spacesClient.uploadFile(
   *   imageBuffer,
   *   "products/product-123.jpg",
   *   "image/jpeg",
   *   "tenant_abc123"
   * )
   * // Returns: { key, url, contentType, size }
   */
  async uploadFile(
    file: Buffer,
    key: string,
    contentType: string,
    tenantId?: string
  ): Promise<{
    key: string
    url: string
    contentType: string
    size: number
  }> {
    const requestId = `upload_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      // Prepend tenant ID to key if provided (tenant isolation)
      const fullKey = tenantId ? `tenant_${tenantId}/${key}` : key

      this.logger.debug(
        `[SpacesClient] ${requestId} Uploading file: ${fullKey} (${file.length} bytes)`
      )

      // Upload file to Spaces
      const command = new PutObjectCommand({
        Bucket: this.bucket,
        Key: fullKey,
        Body: file,
        ContentType: contentType,
        // Cache for 1 day (86400 seconds)
        CacheControl: "max-age=86400",
      })

      await this.s3Client.send(command)

      // Generate CDN URL
      const url = `${this.cdnUrl}/${fullKey}`

      this.logger.info(`[SpacesClient] ${requestId} File uploaded successfully: ${url}`)

      return {
        key: fullKey,
        url,
        contentType,
        size: file.length,
      }
    } catch (error: any) {
      this.logger.error(
        `[SpacesClient] ${requestId} Upload failed for key: ${key}. Error: ${error.message}`
      )
      throw new Error(`Failed to upload file to Spaces: ${error.message}`)
    }
  }

  /**
   * Delete a file from DigitalOcean Spaces
   *
   * @param key - S3 object key to delete
   * @returns Promise resolving when deletion completes
   */
  async deleteFile(key: string): Promise<void> {
    const requestId = `delete_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      this.logger.debug(`[SpacesClient] ${requestId} Deleting file: ${key}`)

      const command = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })

      await this.s3Client.send(command)

      this.logger.info(`[SpacesClient] ${requestId} File deleted: ${key}`)
    } catch (error: any) {
      this.logger.error(
        `[SpacesClient] ${requestId} Delete failed for key: ${key}. Error: ${error.message}`
      )
      throw new Error(`Failed to delete file from Spaces: ${error.message}`)
    }
  }

  /**
   * Generate a presigned URL for temporary access to a file
   *
   * Useful for:
   * - Downloading private files
   * - Temporary upload permissions
   * - Expiring access to sensitive content
   *
   * @param key - S3 object key
   * @param expiresIn - Seconds until URL expires (default: 3600 = 1 hour)
   * @returns Promise with presigned URL
   */
  async getSignedUrl(key: string, expiresIn: number = 3600): Promise<string> {
    const requestId = `signed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      this.logger.debug(`[SpacesClient] ${requestId} Generating presigned URL for: ${key}`)

      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: key,
      })

      const url = await getSignedUrl(this.s3Client, command, { expiresIn })

      this.logger.info(
        `[SpacesClient] ${requestId} Presigned URL generated (expires in ${expiresIn}s)`
      )

      return url
    } catch (error: any) {
      this.logger.error(
        `[SpacesClient] ${requestId} Failed to generate presigned URL for: ${key}. Error: ${error.message}`
      )
      throw new Error(`Failed to generate presigned URL: ${error.message}`)
    }
  }

  /**
   * List files in a bucket with optional prefix filter
   *
   * @param prefix - Prefix to filter results (e.g., "tenant_abc123/products/")
   * @param maxKeys - Maximum number of results to return (default: 100)
   * @returns Promise with list of file keys and metadata
   */
  async listFiles(
    prefix: string = "",
    maxKeys: number = 100
  ): Promise<{
    files: Array<{ key: string; size: number; lastModified: Date }>
    truncated: boolean
    continuationToken?: string
  }> {
    const requestId = `list_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`

    try {
      this.logger.debug(`[SpacesClient] ${requestId} Listing files with prefix: ${prefix}`)

      const command = new ListObjectsV2Command({
        Bucket: this.bucket,
        Prefix: prefix,
        MaxKeys: maxKeys,
      })

      const response = await this.s3Client.send(command)

      const files = (response.Contents || []).map((obj) => ({
        key: obj.Key || "",
        size: obj.Size || 0,
        lastModified: obj.LastModified || new Date(),
      }))

      this.logger.info(`[SpacesClient] ${requestId} Found ${files.length} files`)

      return {
        files,
        truncated: response.IsTruncated || false,
        continuationToken: response.NextContinuationToken,
      }
    } catch (error: any) {
      this.logger.error(
        `[SpacesClient] ${requestId} List failed for prefix: ${prefix}. Error: ${error.message}`
      )
      throw new Error(`Failed to list files from Spaces: ${error.message}`)
    }
  }

  /**
   * Extract tenant ID and filename from a Spaces URL
   *
   * @param url - Full CDN URL or object key
   * @returns Object with tenantId and filename
   *
   * Example:
   * parseUrl("https://bucket.nyc3.cdn.digitaloceanspaces.com/tenant_abc/products/file.jpg")
   * // Returns: { tenantId: "abc", filename: "file.jpg", key: "tenant_abc/products/file.jpg" }
   */
  parseUrl(url: string): {
    tenantId: string | null
    filename: string | null
    key: string
  } {
    let key: string

    // Extract key from full URL or use as-is if already a key
    if (url.includes(this.cdnUrl)) {
      key = url.replace(`${this.cdnUrl}/`, "")
    } else if (url.includes(this.endpoint)) {
      key = url.replace(`${this.endpoint}/${this.bucket}/`, "")
    } else {
      key = url
    }

    // Extract tenant ID if present (format: tenant_ID/...)
    const tenantMatch = key.match(/^tenant_([a-f0-9-]+)\//)
    const tenantId = tenantMatch ? tenantMatch[1] : null

    // Extract filename (last part of path)
    const filename = key.split("/").pop() || null

    return { tenantId, filename, key }
  }

  /**
   * Health check - verify connection to Spaces is working
   */
  async healthCheck(): Promise<boolean> {
    const requestId = `health_${Date.now()}`

    try {
      this.logger.debug(`[SpacesClient] ${requestId} Running health check`)

      // Try to list files with maxKeys=1
      const command = new ListObjectsV2Command({
        Bucket: this.bucket,
        MaxKeys: 1,
      })

      await this.s3Client.send(command)

      this.logger.info(`[SpacesClient] ${requestId} Health check passed`)
      return true
    } catch (error: any) {
      this.logger.error(`[SpacesClient] ${requestId} Health check failed: ${error.message}`)
      return false
    }
  }
}
