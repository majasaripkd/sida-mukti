import withPWA from "next-pwa";

const isProductionBuild = process.env.NODE_ENV === "production";

// Wajib selaras dengan PostgreSQL (Asia/Jakarta) per §17.1
process.env.TZ = "Asia/Jakarta";

const nextConfig = {
  turbopack: {},
  env: {
    TZ: "Asia/Jakarta",
  },
  outputFileTracingIncludes: {
    "/*": ["./public/images/**/*"],
    "/api/**/*": ["./public/images/**/*"],
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "SAMEORIGIN",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains; preload",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default isProductionBuild
  ? withPWA({
    dest: "public",
    disable: false,
    register: false,
    skipWaiting: true,
    buildExcludes: [
      /app-build-manifest\.json$/,
      /\/uploads\/.*$/,
      /\/audio\/.*$/,
    ],
    publicExcludes: [
      "!noprecache/**/*",
      "!uploads/**/*",
      "!audio/**/*",
    ],
  })(nextConfig)
  : nextConfig;
// Trigger dev server restart after prisma fix
