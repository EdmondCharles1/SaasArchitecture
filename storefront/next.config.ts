import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Standalone mode for Docker deployment
  output: "standalone",

  // Compression
  compress: true,

  // Image optimization
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "tds-products.nyc3.cdn.digitaloceanspaces.com",
      },
    ],
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60,
  },

  // Headers for Brotli and caching
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Accept-Encoding",
            value: "br, gzip, deflate",
          },
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
