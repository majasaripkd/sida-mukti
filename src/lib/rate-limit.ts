/**
 * Zero-dependency in-memory sliding-window rate limiter.
 *
 * CATATAN INFRASTRUKTUR (PENTING):
 * Rate limiter ini menyimpan state di memori per-instance Node.js sehingga efektif
 * untuk menahan lonjakan/spam pada satu instance dan pengujian lokal, namun pada
 * lingkungan serverless multi-instance (seperti Vercel Functions), setiap instance
 * memiliki memori terpisah dan state akan direset saat cold start.
 * Untuk proteksi terdistribusi lintas-instance di produksi, tambahkan lapisan WAF
 * / Rate Limiting di edge (mis. Vercel Firewall / Cloudflare) atau Redis (mis. Upstash).
 */

export interface RateLimitOptions {
  /** Unique namespace per route/action (e.g. "login", "public-display-snapshot"). */
  namespace: string;
  /** Maximum allowed requests within `windowMs`. */
  limit: number;
  /** Sliding window duration in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  resetAt: number;
  retryAfterSec: number;
}

const MAX_TRACKED_KEYS = 5000;
const PRUNE_INTERVAL_MS = 60_000;

const buckets = new Map<string, number[]>();
let lastPruneAt = 0;

function pruneExpiredBuckets(now: number, maxAgeMs: number): void {
  if (now - lastPruneAt < PRUNE_INTERVAL_MS && buckets.size < MAX_TRACKED_KEYS) {
    return;
  }
  lastPruneAt = now;

  for (const [key, timestamps] of buckets.entries()) {
    const cutoff = now - maxAgeMs;
    const active = timestamps.filter((ts) => ts > cutoff);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      buckets.set(key, active);
    }
  }

  // Hard cap eviction (oldest insertion order first) to prevent unbounded memory growth
  while (buckets.size > MAX_TRACKED_KEYS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) break;
    buckets.delete(oldestKey);
  }
}

/**
 * Extracts a best-effort client identifier from request headers without throwing.
 */
export function getClientRateLimitKey(
  headers?: Pick<Headers, "get"> | null,
): string {
  if (!headers) return "unknown";
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first.slice(0, 64);
  }
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

/**
 * Checks and records a single hit in the sliding window for `namespace + identifier`.
 */
export function checkRateLimit(
  identifier: string,
  options: RateLimitOptions,
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - options.windowMs;
  pruneExpiredBuckets(now, Math.max(options.windowMs, 5 * 60_000));

  const safeId = (identifier || "unknown").trim().slice(0, 128);
  const bucketKey = `${options.namespace}:${safeId}`;

  const existing = buckets.get(bucketKey) ?? [];
  const active = existing.filter((ts) => ts > windowStart);

  if (active.length >= options.limit) {
    const oldestActive = active[0] ?? now;
    const resetAt = oldestActive + options.windowMs;
    const retryAfterSec = Math.max(1, Math.ceil((resetAt - now) / 1000));
    buckets.set(bucketKey, active);
    return {
      allowed: false,
      remaining: 0,
      limit: options.limit,
      resetAt,
      retryAfterSec,
    };
  }

  active.push(now);
  // Refresh Map insertion order so active keys are not evicted first
  buckets.delete(bucketKey);
  buckets.set(bucketKey, active);

  const oldestActive = active[0] ?? now;
  const resetAt = oldestActive + options.windowMs;
  return {
    allowed: true,
    remaining: Math.max(0, options.limit - active.length),
    limit: options.limit,
    resetAt,
    retryAfterSec: 0,
  };
}

/**
 * Helper to reset buckets in unit tests.
 */
export function resetRateLimitStoreForTest(): void {
  buckets.clear();
  lastPruneAt = 0;
}
