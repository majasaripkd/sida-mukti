/**
 * Pure cross-runtime security helpers (safe for both Client Components,
 * Server Components, Route Handlers, Service Workers, and Edge Runtime).
 * Do NOT import `server-only`, Prisma, or Node-only built-ins here.
 */

const SAFE_RELATIVE_PATH_RE = /^\/(?!\/)[^\s\\]*$/;

const ALLOWED_WEB_PUSH_HOST_PATTERNS: readonly RegExp[] = [
  /^fcm\.googleapis\.com$/i,
  /^android\.googleapis\.com$/i,
  /^updates\.push\.services\.mozilla\.com$/i,
  /^updates-autopush\.stage\.mozaws\.net$/i,
  /^push\.services\.mozilla\.com$/i,
  /^[a-z0-9-]+\.push\.apple\.com$/i,
  /^[a-z0-9-]+\.notify\.windows\.com$/i,
  /^web\.push\.apple\.com$/i,
];

const PRIVATE_OR_LOCAL_IP_RE =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0|\[::1?\]|::1|fc[0-9a-f]{2}:|fd[0-9a-f]{2}:|fe80:)/i;

const DANGEROUS_OBJECT_KEYS = new Set([
  "__proto__",
  "constructor",
  "prototype",
]);

/**
 * Validates that an image/avatar `src` is safe to bind to `<img src>` or `<Image src>`.
 * Allows only:
 * - Same-origin relative paths starting with a single `/` (rejects `//`, `\`, control chars).
 * - Absolute `https://` URLs with valid hostname and no embedded credentials.
 * Optionally allows local preview `blob:` or `data:image/(jpeg|png|webp);base64,...` when
 * `allowPreview: true` (for file-picker previews prior to upload).
 */
export function isSafeAvatarSrc(
  value: unknown,
  options?: { allowPreview?: boolean },
): value is string {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  if (options?.allowPreview) {
    if (trimmed.startsWith("blob:")) {
      return true;
    }
    if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
      return true;
    }
  }

  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("//") || trimmed.includes("\\")) {
      return false;
    }
    return SAFE_RELATIVE_PATH_RE.test(trimmed);
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Normalizes and validates an internal post-login `callbackUrl` against an expected
 * module route prefix (e.g. `/bidan`, `/meja-pendaftaran`).
 * Rejects protocol-relative (`//`), backslashes (`\`), open redirects, and prefix
 * spoofing such as `/bidan-palsu`.
 */
export function isSafeInternalCallbackUrl(
  rawUrl: unknown,
  expectedPrefix: string,
): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\")) {
    return null;
  }
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return null;
  }

  const normalizedPrefix =
    expectedPrefix.length > 1 ? expectedPrefix.replace(/\/+$/, "") : expectedPrefix;

  try {
    const parsed = new URL(trimmed, "http://local.invalid");
    if (parsed.origin !== "http://local.invalid") {
      return null;
    }

    const decodedPath = decodeURIComponent(parsed.pathname);
    if (decodedPath.includes("\\") || decodedPath.includes("..")) {
      return null;
    }

    const matchesPrefix =
      decodedPath === normalizedPrefix ||
      decodedPath.startsWith(`${normalizedPrefix}/`);

    if (!matchesPrefix) {
      return null;
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return null;
  }
}

/**
 * Sanitizes a filename fragment for safe use in `Content-Disposition` headers.
 * Strips directory components, quotes, CR/LF, and non-`[A-Za-z0-9_-]` characters.
 */
export function sanitizeHeaderFilename(
  rawName: unknown,
  fallback = "export",
  maxLength = 80,
): string {
  const safeFallback = fallback.replace(/[^A-Za-z0-9_-]/g, "") || "export";
  if (typeof rawName !== "string") return safeFallback;

  const base = rawName.replace(/[\r\n\0]/g, "").split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, "_")
    .replace(/[^A-Za-z0-9_-]/g, "")
    .replace(/_+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "")
    .slice(0, maxLength);

  return cleaned || safeFallback;
}

/**
 * Parses a strictly positive integer from a string, number, or unknown input.
 * Rejects `NaN`, `Infinity`, floats (`"1.5"`), hex (`"0x10"`), scientific notation,
 * trailing garbage (`"12abc"`), zero, and negative numbers.
 */
export function parseStrictPositiveInt(
  value: unknown,
  max = Number.MAX_SAFE_INTEGER,
): number | null {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || !Number.isSafeInteger(value)) return null;
    if (value < 1 || value > max) return null;
    return value;
  }

  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) return null;
  return parsed;
}

/**
 * Validates Web Push subscription endpoints against an explicit allowlist of
 * official browser push services (FCM, Mozilla, Apple, WNS) to prevent SSRF.
 * Requires HTTPS on default port 443 and blocks private/loopback/link-local hosts.
 */
export function isAllowedWebPushEndpoint(rawEndpoint: unknown): boolean {
  if (typeof rawEndpoint !== "string") return false;
  const trimmed = rawEndpoint.trim();
  if (!trimmed || trimmed.length > 2048) return false;
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || PRIVATE_OR_LOCAL_IP_RE.test(hostname)) {
    return false;
  }

  return ALLOWED_WEB_PUSH_HOST_PATTERNS.some((pattern) =>
    pattern.test(hostname),
  );
}

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel DDE) by prefixing a leading
 * single quote when a cell value begins with `=`, `+`, `@`, `\t`, `\r`, or `-`
 * (except a standalone placeholder `"-"` or numeric literals).
 */
export function neutralizeSpreadsheetFormula<T>(value: T): T {
  if (typeof value !== "string") return value;
  if (value.length === 0 || value === "-") return value;

  const first = value[0];
  if (
    first === "=" ||
    first === "+" ||
    first === "@" ||
    first === "\t" ||
    first === "\r" ||
    first === "-"
  ) {
    // Preserve standalone negative/positive numbers only if exact numeric literal
    if ((first === "-" || first === "+") && /^[+-]?\d+(?:\.\d+)?$/.test(value)) {
      return value;
    }
    return `'${value}` as T;
  }

  return value;
}

/**
 * Converts unknown errors into safe, non-leaking Indonesian messages suitable for
 * API responses and Server Action payloads.
 * Only forwards `error.message` when explicitly included in `allowedMessages`.
 */
export function sanitizeClientErrorMessage(
  error: unknown,
  fallback = "Terjadi gangguan sementara pada sistem. Silakan coba beberapa saat lagi.",
  allowedMessages?: ReadonlySet<string> | readonly string[],
): string {
  if (error instanceof Error && error.message && allowedMessages) {
    const allowed = Array.isArray(allowedMessages)
      ? allowedMessages.includes(error.message)
      : (allowedMessages as ReadonlySet<string>).has(error.message);
    if (allowed) {
      return error.message;
    }
  }
  return fallback;
}

/**
 * Validates that a value is a plain JSON object (not null, array, Date, etc.).
 */
export function isPlainObject(
  value: unknown,
): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * Recursively checks whether an object contains prototype-pollution keys
 * (`__proto__`, `constructor`, `prototype`).
 */
export function hasDangerousObjectKey(
  value: unknown,
  maxDepth = 10,
  currentDepth = 0,
): boolean {
  if (currentDepth > maxDepth) return true;
  if (Array.isArray(value)) {
    return value.some((item) =>
      hasDangerousObjectKey(item, maxDepth, currentDepth + 1),
    );
  }
  if (isPlainObject(value)) {
    for (const key of Object.getOwnPropertyNames(value)) {
      if (DANGEROUS_OBJECT_KEYS.has(key)) {
        return true;
      }
      if (hasDangerousObjectKey(value[key], maxDepth, currentDepth + 1)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Verifies real JPEG or PNG file magic bytes to reject renamed non-image payloads.
 * - JPEG: FF D8 FF
 * - PNG : 89 50 4E 47 0D 0A 1A 0A
 */
export function detectImageMagicBytes(
  bytes: Uint8Array,
): "jpeg" | "png" | null {
  if (bytes.length < 8) return null;

  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "jpeg";
  }

  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "png";
  }

  return null;
}

/**
 * Validates that a persisted photo path/URL matches the expected entity upload folder
 * (or official placeholder path) and rejects traversal or foreign domains.
 * On the server, checks configured storage provider hosts strictly when an `https://` URL is used.
 */
export function isAllowedUploadPhotoPath(
  rawValue: string,
  folder: "bidan" | "kader" | "struktur" | "dokumentasi",
  options?: { allowPlaceholder?: boolean },
): boolean {
  const value = rawValue.trim();
  if (!value) return true;
  if (/[\u0000-\u001F\u007F\\]/.test(value) || value.includes("..")) {
    return false;
  }

  if (value.startsWith("/")) {
    if (value.startsWith("//")) return false;
    const uploadRe = new RegExp(
      `^/uploads/${folder}/[A-Za-z0-9._-]+\\.(jpg|jpeg|png)$`,
      "i",
    );
    if (uploadRe.test(value)) return true;

    if (options?.allowPlaceholder && folder === "dokumentasi") {
      if (/^\/dokumentasi\/placeholder-\d+\.(jpg|jpeg|png)$/i.test(value)) {
        return true;
      }
    }
    return false;
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (!/\.(jpg|jpeg|png)$/i.test(parsed.pathname)) return false;

  // Enforce configured storage origins strictly when running on the server
  if (typeof window === "undefined" && typeof process !== "undefined" && process.env) {
    const allowedOrigins = new Set<string>();
    const addOrigin = (raw?: string) => {
      if (!raw) return;
      try {
        allowedOrigins.add(new URL(raw).origin.toLowerCase());
      } catch {
        // ignore invalid env
      }
    };

    addOrigin(process.env.SUPABASE_URL);
    addOrigin(process.env.AWS_S3_ENDPOINT || process.env.S3_ENDPOINT);
    const s3Bucket = process.env.AWS_S3_BUCKET || process.env.S3_BUCKET;
    const s3Region = process.env.AWS_REGION || process.env.S3_REGION || "ap-southeast-1";
    if (s3Bucket) {
      allowedOrigins.add(`https://${s3Bucket}.s3.${s3Region}.amazonaws.com`.toLowerCase());
    }
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    if (cloudName) {
      allowedOrigins.add("https://res.cloudinary.com");
      if (!parsed.pathname.startsWith(`/${cloudName}/`)) {
        return false;
      }
    }

    if (allowedOrigins.size > 0) {
      return allowedOrigins.has(parsed.origin.toLowerCase());
    }

    // In cloud mode without resolvable origin env, reject unknown hosts
    if ((process.env.STORAGE_MODE || "").toLowerCase() === "cloud") {
      return false;
    }

    // In local mode, do not accept arbitrary external https URLs
    return false;
  }

  return true;
}

/**
 * Normalizes email consistently for lookups and persistence.
 */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}
