/**
 * MonCash Webhook Rate Limiter
 * Prevents DoS attacks and abuse on webhook endpoint
 *
 * Two-tier rate limiting:
 * 1. Per-transaction limit: 100 requests/min (allows for retries)
 * 2. Global limit: 1000 requests/min (prevents bulk DoS)
 */

/**
 * In-memory store for rate limiting
 * Maps request key to { count, resetTime }
 *
 * For production with multiple instances, use Redis store instead
 */
class InMemoryRateLimitStore {
  private store: Map<string, { count: number; resetTime: number }> = new Map()
  private cleanupInterval: NodeJS.Timeout

  constructor() {
    // Clean up expired entries every 60 seconds
    this.cleanupInterval = setInterval(() => {
      const now = Date.now()
      for (const [key, value] of this.store.entries()) {
        if (value.resetTime < now) {
          this.store.delete(key)
        }
      }
    }, 60000)
  }

  /**
   * Increment counter for a key
   * Returns new count
   */
  increment(key: string, windowMs: number = 60000): number {
    const now = Date.now()
    let entry = this.store.get(key)

    if (!entry || entry.resetTime < now) {
      // Create new entry
      entry = {
        count: 1,
        resetTime: now + windowMs,
      }
    } else {
      // Increment existing entry
      entry.count++
    }

    this.store.set(key, entry)
    return entry.count
  }

  /**
   * Get current count for a key
   */
  getCount(key: string): number {
    const entry = this.store.get(key)
    if (!entry || entry.resetTime < Date.now()) {
      return 0
    }
    return entry.count
  }

  /**
   * Clear specific key
   */
  clear(key: string): void {
    this.store.delete(key)
  }

  /**
   * Clear all entries
   */
  clearAll(): void {
    this.store.clear()
  }

  /**
   * Cleanup on shutdown
   */
  destroy(): void {
    clearInterval(this.cleanupInterval)
    this.store.clear()
  }
}

/**
 * Per-transaction rate limiter
 * 100 requests per minute per transaction ID
 */
const transactionStore = new InMemoryRateLimitStore()
const TRANSACTION_LIMIT = 100
const TRANSACTION_WINDOW_MS = 60 * 1000 // 1 minute

/**
 * Global rate limiter
 * 1000 requests per minute total
 */
const globalStore = new InMemoryRateLimitStore()
const GLOBAL_LIMIT = 1000
const GLOBAL_WINDOW_MS = 60 * 1000 // 1 minute

/**
 * Extract transaction ID from webhook payload
 */
function extractTransactionId(req: any): string {
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : req.body
    return body?.transactionId || "unknown"
  } catch {
    return "unknown"
  }
}

/**
 * Rate limiting middleware for MonCash webhooks
 *
 * Usage:
 * ```typescript
 * app.post("/webhooks/moncash", webhookRateLimiter, webhookHandler)
 * ```
 */
export function webhookRateLimiter(req: any, res: any, next: any): void {
  const transactionId = extractTransactionId(req)
  const clientIp = req.ip || req.connection.remoteAddress || "unknown"

  // Per-transaction limit
  const transactionKey = `transaction-${transactionId}`
  const transactionCount = transactionStore.increment(transactionKey, TRANSACTION_WINDOW_MS)

  if (transactionCount > TRANSACTION_LIMIT) {
    return res.status(429).json({
      error: "rate_limit_exceeded",
      message: "Too many requests for this transaction",
      retryAfter: 60,
      limit: TRANSACTION_LIMIT,
      window: "1 minute",
      current: transactionCount,
    })
  }

  // Global limit
  const globalKey = "global"
  const globalCount = globalStore.increment(globalKey, GLOBAL_WINDOW_MS)

  if (globalCount > GLOBAL_LIMIT) {
    return res.status(503).json({
      error: "service_overloaded",
      message: "Service temporarily unavailable",
      retryAfter: 60,
    })
  }

  // Add rate limit info to request for logging
  ;(req as any).rateLimit = {
    transactionCount,
    globalCount,
    transactionId,
  }

  next()
}

/**
 * Reset rate limiting (useful for testing)
 */
export function resetRateLimits(): void {
  transactionStore.clearAll()
  globalStore.clearAll()
}

/**
 * Get rate limit status (for monitoring)
 */
export function getRateLimitStatus(): {
  transaction: { limit: number; window: string }
  global: { limit: number; window: string }
} {
  return {
    transaction: {
      limit: TRANSACTION_LIMIT,
      window: "1 minute",
    },
    global: {
      limit: GLOBAL_LIMIT,
      window: "1 minute",
    },
  }
}

/**
 * Cleanup on shutdown
 */
export function cleanupRateLimiter(): void {
  transactionStore.destroy()
  globalStore.destroy()
}

/**
 * Redis-backed rate limiter (for distributed deployments)
 * Optional: Import redis and implement if needed
 *
 * Example with Redis:
 * ```typescript
 * import Redis from "ioredis"
 *
 * const redis = new Redis(process.env.REDIS_URL)
 *
 * export async function webhookRateLimiterRedis(req: any, res: any, next: any) {
 *   const transactionId = extractTransactionId(req)
 *   const key = `webhook-rate:${transactionId}`
 *
 *   const count = await redis.incr(key)
 *   if (count === 1) {
 *     await redis.expire(key, 60)
 *   }
 *
 *   if (count > TRANSACTION_LIMIT) {
 *     return res.status(429).json({
 *       error: "rate_limit_exceeded",
 *       message: "Too many requests for this transaction",
 *     })
 *   }
 *
 *   next()
 * }
 * ```
 */
