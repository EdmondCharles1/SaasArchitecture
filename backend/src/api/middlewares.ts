import { defineMiddlewares } from "@medusajs/framework/http"
import { createTenantContextMiddleware } from "./tenant-context-handler"
import { createTenantAuthMiddleware } from "./tenant-auth-middleware"

export default defineMiddlewares({
  routes: [
    // 1. Set tenant context for all requests (required for RLS policies)
    {
      matcher: "/*",
      method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      middlewares: [createTenantContextMiddleware()],
    },
    // 2. Validate tenant-scoped JWT tokens for authenticated routes
    {
      matcher: ["/admin/*", "/store/*"],
      method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      middlewares: [createTenantAuthMiddleware()],
    },
  ],
})
