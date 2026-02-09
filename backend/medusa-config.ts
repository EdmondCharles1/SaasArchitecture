import { loadEnv, defineConfig } from "@medusajs/framework/utils";

loadEnv(process.env.NODE_ENV || "development", process.cwd());

module.exports = defineConfig({
  projectConfig: {
    databaseUrl: process.env.DATABASE_URL,
    databaseLogging: false,
    redisUrl: process.env.REDIS_URL,
    http: {
      storeCors: process.env.STORE_CORS!,
      adminCors: process.env.ADMIN_CORS!,
      authCors: process.env.AUTH_CORS!,
      jwtSecret: process.env.JWT_SECRET || "supersecret",
      cookieSecret: process.env.COOKIE_SECRET || "supersecret",
    },
    workerMode:
      (process.env.WORKER_MODE as "shared" | "worker" | "server") || "shared",
  },
  admin: {
    backendUrl: process.env.MEDUSA_BACKEND_URL || "http://localhost:7001",
  },
  modules: [
    {
      resolve: "./src/modules/tenant",
    },
    {
      resolve: "./src/modules/payment",
      options: {
        providers: [
          {
            resolve: "./src/modules/payment/providers/moncash",
            id: "moncash",
            options: {
              environment: process.env.MONCASH_ENV || "sandbox",
              clientId: process.env.MONCASH_CLIENT_ID,
              clientSecret: process.env.MONCASH_CLIENT_SECRET,
              redirectUrl: process.env.MONCASH_REDIRECT_URL || "http://localhost:7001/payment/callback",
              encryptionKey: process.env.PAYMENT_ENCRYPTION_KEY,
            },
          },
        ],
      },
    },
  ],
});
