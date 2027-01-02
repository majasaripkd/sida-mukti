import { createRequire } from "node:module";
import withPWA from "next-pwa";

const require = createRequire(import.meta.url);
const defaultRuntimeCaching = require("next-pwa/cache");

const isProductionBuild = process.env.NODE_ENV === "production";

// Wajib selaras dengan PostgreSQL (Asia/Jakarta) per §17.1
process.env.TZ = "Asia/Jakarta";

/**
 * Konfigurasi Workbox runtimeCaching:
 * - Seluruh endpoint /api/... menggunakan NetworkOnly agar tidak pernah terkena
 *   batas timeout Workbox NetworkFirst (10 detik -> error 'no-response' / 'Failed to fetch')
 *   dan tidak menyajikan data antrean atau mutasi basi dari cache saat offline.
 * - Rute terproteksi (/bidan, /meja-*, /login, /public-display) dan permintaan RSC (?_rsc=)
 *   juga dipaksa NetworkOnly agar data medis/sesi tidak pernah tersimpan di Cache Storage.
 * - Rule bawaan `apis`, `next-data`, `next-image`, `static-data-assets`, dan `cross-origin`
 *   dikecualikan demi keamanan perangkat bersama.
 * - Caching aset statis (font, gambar, JS/CSS) serta file audio panggilan (/audio/...)
 *   tetap dipertahankan sesuai konfigurasi standar next-pwa.
 */
const EXCLUDED_WORKBOX_CACHE_NAMES = new Set([
  "apis",
  "next-data",
  "next-image",
  "static-data-assets",
  "cross-origin",
]);

const PROTECTED_PATH_PREFIXES = [
  "/bidan",
  "/meja-pendaftaran",
  "/meja-kluster-2",
  "/meja-kluster-3",
  "/login",
  "/public-display",
];

const runtimeCaching = [
  {
    urlPattern: ({ url }) =>
      self.origin === url.origin && url.pathname.startsWith("/api/"),
    handler: "NetworkOnly",
    method: "GET",
  },
  {
    urlPattern: ({ url }) => {
      if (self.origin !== url.origin) return false;
      if (url.searchParams.has("_rsc")) return true;
      return PROTECTED_PATH_PREFIXES.some(
        (prefix) =>
          url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
      );
    },
    handler: "NetworkOnly",
    method: "GET",
  },
  ...defaultRuntimeCaching
    .filter(
      (entry) =>
        entry?.options?.cacheName !== "apis" &&
        !EXCLUDED_WORKBOX_CACHE_NAMES.has(entry?.options?.cacheName),
    )
    .map((entry) => {
      if (entry?.options?.cacheName === "others") {
        return {
          ...entry,
          urlPattern: ({ url }) => {
            if (self.origin !== url.origin) return false;
            if (url.pathname.startsWith("/api/")) return false;
            if (url.searchParams.has("_rsc")) return false;
            if (
              PROTECTED_PATH_PREFIXES.some(
                (prefix) =>
                  url.pathname === prefix || url.pathname.startsWith(`${prefix}/`),
              )
            ) {
              return false;
            }
            return true;
          },
        };
      }
      return entry;
    }),
];

const noindexRoutes = [
  "/login",
  "/public-display",
  "/bidan/:path*",
  "/meja-pendaftaran/:path*",
  "/meja-kluster-2/:path*",
  "/meja-kluster-3/:path*",
];

const nextConfig = {
  turbopack: {},
  images: {
    unoptimized: true,
  },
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
      ...noindexRoutes.map((source) => ({
        source,
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      })),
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
    runtimeCaching,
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
