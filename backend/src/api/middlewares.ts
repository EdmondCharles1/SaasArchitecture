import { defineMiddlewares } from "@medusajs/framework/http"
import { createTenantContextMiddleware } from "./tenant-context-handler"

export default defineMiddlewares({
  routes: [
    {
      matcher: "/*",
      method: ["GET", "POST", "PUT", "DELETE", "PATCH"],
      middlewares: [createTenantContextMiddleware()],
    },
  ],
})
