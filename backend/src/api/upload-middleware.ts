import multer, { MulterError } from "multer"
import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"

/**
 * File Upload Middleware Configuration
 *
 * Features:
 * - Memory storage (files buffered in RAM)
 * - File type validation (images only)
 * - File size limits (5MB max)
 * - Filename sanitization
 * - Error handling with proper HTTP responses
 *
 * Supported file types:
 * - image/jpeg (.jpg, .jpeg)
 * - image/png (.png)
 * - image/webp (.webp)
 * - image/gif (.gif)
 *
 * Usage:
 * import { uploadMiddleware } from "./upload-middleware"
 * app.post("/products", uploadMiddleware.single("image"), productController)
 */

// Configure multer for memory storage
const storage = multer.memoryStorage()

// File type validation
const ALLOWED_MIME_TYPES = [
  "image/jpeg", // .jpg, .jpeg
  "image/png", // .png
  "image/webp", // .webp
  "image/gif", // .gif
]

// File extension whitelist (extra validation)
const ALLOWED_EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif"]

/**
 * Multer file filter
 * Validates file type and rejects invalid files
 */
const fileFilter = (req: any, file: any, cb: any) => {
  // Check MIME type
  if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    return cb(
      new Error(
        `Invalid file type. Only JPEG, PNG, WEBP, and GIF are allowed. Received: ${file.mimetype}`
      )
    )
  }

  // Extract extension from filename
  const filename = file.originalname || ""
  const ext = filename.split(".").pop()?.toLowerCase() || ""

  // Check extension
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return cb(
      new Error(
        `Invalid file extension. Only ${ALLOWED_EXTENSIONS.join(", ")} are allowed. Received: .${ext}`
      )
    )
  }

  // File is valid
  cb(null, true)
}

/**
 * Create multer instance with configuration
 * Exported for use in route handlers
 */
export const uploadMiddleware = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB max file size
    files: 1, // Only allow single file per request
  },
})

/**
 * Middleware wrapper for handling multer errors and providing consistent responses
 *
 * Usage in MedusaJS routes:
 * POST /products
 * Middleware: createUploadErrorHandler()
 * Then use: uploadMiddleware.single("image")
 *
 * This wrapper catches multer errors and converts them to proper HTTP responses
 */
export function createUploadErrorHandler() {
  return (err: any, req: MedusaRequest, res: MedusaResponse, next: Function) => {
    // Check if error is from multer
    if (err instanceof MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          error: "file_too_large",
          message: `File size exceeds maximum allowed (5MB). Received: ${(err.limit! / 1024 / 1024).toFixed(2)}MB`,
        })
      }

      if (err.code === "LIMIT_FILE_COUNT") {
        return res.status(400).json({
          error: "too_many_files",
          message: "Only one file can be uploaded per request",
        })
      }

      if (err.code === "LIMIT_PART_COUNT") {
        return res.status(400).json({
          error: "invalid_request",
          message: "Request contains too many parts",
        })
      }

      // Generic multer error
      return res.status(400).json({
        error: "upload_error",
        message: `Upload failed: ${err.message}`,
      })
    }

    // Check if error is from file filter (custom validation)
    if (err && err.message) {
      return res.status(400).json({
        error: "invalid_file",
        message: err.message,
      })
    }

    // Pass other errors to next middleware
    next(err)
  }
}

/**
 * Helper: Extract file info from multer request
 *
 * Usage in route handler:
 * const fileInfo = getFileFromRequest(req)
 * if (fileInfo) {
 *   const { buffer, originalname, mimetype, size } = fileInfo
 * }
 */
export function getFileFromRequest(req: MedusaRequest): {
  buffer: Buffer
  originalname: string
  mimetype: string
  size: number
  fieldname: string
} | null {
  const file = (req as any).file

  if (!file) {
    return null
  }

  return {
    buffer: file.buffer,
    originalname: file.originalname,
    mimetype: file.mimetype,
    size: file.size,
    fieldname: file.fieldname,
  }
}

/**
 * Helper: Generate safe filename from original filename
 *
 * Removes special characters, preserves extension
 * Example: "My Image (1).jpg" → "my-image-1-1707357600000.jpg"
 */
export function generateSafeFilename(
  originalFilename: string,
  prefix: string = ""
): string {
  // Remove path separators and special characters
  let safe = originalFilename
    .replace(/[^a-zA-Z0-9.-]/g, "-") // Replace non-alphanumeric with hyphens
    .replace(/-+/g, "-") // Collapse multiple hyphens
    .toLowerCase()
    .trim()

  // Remove leading/trailing hyphens
  safe = safe.replace(/^-+|-+$/g, "")

  // Extract extension
  const ext = safe.split(".").pop() || "jpg"

  // Remove extension from name
  const nameWithoutExt = safe.replace(`.${ext}`, "")

  // Generate timestamp for uniqueness
  const timestamp = Date.now()
  const random = Math.random().toString(36).substr(2, 9)

  // Build final filename
  const prefixPart = prefix ? `${prefix}-` : ""
  return `${prefixPart}${nameWithoutExt}-${timestamp}-${random}.${ext}`
}

/**
 * Helper: Validate file exists and extract data
 *
 * Throws error if file not found (middleware can use this)
 */
export function validateUploadedFile(req: MedusaRequest): {
  buffer: Buffer
  originalname: string
  mimetype: string
  size: number
} {
  const file = getFileFromRequest(req)

  if (!file) {
    throw new Error("No file uploaded. Please include a file in the request.")
  }

  return file
}
