/**
 * Utilitas terpusat untuk pemanggilan fetch di sisi klien, penanganan timeout &
 * auto-retry ringan khusus GET, deteksi AbortError, serta normalisasi pesan error
 * jaringan (baik dari fetch maupun Server Action) agar ramah bagi petugas Posyandu.
 */

export const FRIENDLY_NETWORK_ERROR_MESSAGE =
  "Koneksi ke server terputus. Periksa jaringan internet Anda lalu coba lagi.";

export const FRIENDLY_OFFLINE_ERROR_MESSAGE =
  "Perangkat sedang offline. Periksa jaringan internet Anda lalu coba lagi.";

export const FRIENDLY_TIMEOUT_ERROR_MESSAGE =
  "Waktu tunggu permintaan ke server habis. Periksa koneksi internet Anda lalu coba lagi.";

export const FRIENDLY_INVALID_RESPONSE_MESSAGE =
  "Server sedang sibuk atau respons tidak dapat diproses. Silakan coba beberapa saat lagi.";

export const DEFAULT_GET_TIMEOUT_MS = 12_000;
export const DEFAULT_MUTATION_TIMEOUT_MS = 20_000;
export const DEFAULT_GET_RETRIES = 2;
export const MAX_GET_RETRIES = 2;
export const DEFAULT_RETRY_DELAY_MS = 450;

const TRANSIENT_GET_RETRY_STATUS_CODES = new Set([502, 503, 504]);

const TRANSIENT_NETWORK_ERROR_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ENOTFOUND",
  "EAI_AGAIN",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "ERR_NETWORK",
  "ERR_INTERNET_DISCONNECTED",
]);

const TIMEOUT_ERROR_CODES = new Set([
  "ETIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
]);

const NETWORK_MESSAGE_PATTERNS = [
  "failed to fetch",
  "failed to load",
  "networkerror",
  "network error",
  "network request failed",
  "load failed",
  "fetch failed",
  "no-response",
  "internet disconnected",
  "err_internet_disconnected",
  "err_network",
  "err_connection_",
  "net::err_",
  "socket hang up",
  "econnreset",
  "econnrefused",
  "enotfound",
  "the internet connection appears to be offline",
  "an unexpected response was received from the server",
  "unable to connect",
  "connection was reset",
] as const;

export class RequestTimeoutError extends Error {
  override readonly cause?: unknown;

  constructor(message = FRIENDLY_TIMEOUT_ERROR_MESSAGE, cause?: unknown) {
    super(message);
    this.name = "TimeoutError";
    this.cause = cause;
  }
}

export class NetworkRequestError extends Error {
  override readonly cause?: unknown;

  constructor(message = FRIENDLY_NETWORK_ERROR_MESSAGE, cause?: unknown) {
    super(message);
    this.name = "NetworkRequestError";
    this.cause = cause;
  }
}

function isNavigatorOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function createAbortError(reason?: unknown): Error {
  if (typeof DOMException !== "undefined") {
    return new DOMException(
      typeof reason === "string" && reason ? reason : "The operation was aborted.",
      "AbortError",
    );
  }
  const err = new Error(
    typeof reason === "string" && reason ? reason : "The operation was aborted.",
  );
  err.name = "AbortError";
  return err;
}

/**
 * Mendeteksi pembatalan request yang disengaja (AbortError) saat pergantian filter,
 * pencarian, perpindahan tab/halaman, atau unmount komponen.
 * Tidak menganggap RequestTimeoutError ("TimeoutError") sebagai AbortError diam-diam.
 */
export function isAbortError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof RequestTimeoutError || error instanceof NetworkRequestError) {
    return false;
  }

  if (typeof error === "object") {
    const err = error as { name?: unknown; code?: unknown; message?: unknown };
    if (err.name === "TimeoutError") {
      return false;
    }
    if (err.name === "AbortError" || err.code === "ABORT_ERR") {
      return true;
    }
    if (typeof err.message === "string") {
      const lower = err.message.toLowerCase();
      if (
        lower.includes("aborterror") ||
        lower.includes("signal is aborted") ||
        lower.includes("the operation was aborted") ||
        lower.includes("the user aborted a request") ||
        /\brequest aborted\b/i.test(lower)
      ) {
        return true;
      }
    }
  }

  if (typeof error === "string") {
    const lower = error.toLowerCase();
    return (
      lower.includes("aborterror") ||
      lower.includes("signal is aborted") ||
      lower.includes("the user aborted a request") ||
      lower.includes("the operation was aborted")
    );
  }

  return false;
}

/**
 * Mendeteksi error timeout teknis dari browser, Node/Undici, atau RequestTimeoutError.
 */
export function isTimeoutError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof RequestTimeoutError) {
    return true;
  }

  if (typeof error === "object") {
    const err = error as { name?: unknown; code?: unknown; message?: unknown };
    if (err.name === "TimeoutError") {
      return true;
    }
    if (typeof err.code === "string" && TIMEOUT_ERROR_CODES.has(err.code)) {
      return true;
    }
    if (typeof err.message === "string" && /\b(timed?\s*out|timeout)\b/i.test(err.message)) {
      return true;
    }
  }

  if (typeof error === "string") {
    return /\b(timed?\s*out|timeout)\b/i.test(error);
  }

  return false;
}

/**
 * Mendeteksi error jaringan bawaan browser (Failed to fetch, NetworkError, Load failed,
 * Workbox no-response, kondisi offline, maupun timeout).
 */
export function isNetworkError(error: unknown): boolean {
  if (!error || isAbortError(error)) {
    return false;
  }

  if (error instanceof NetworkRequestError || isTimeoutError(error)) {
    return true;
  }

  if (typeof error === "object") {
    const err = error as {
      name?: unknown;
      code?: unknown;
      message?: unknown;
      cause?: unknown;
    };

    if (typeof err.code === "string" && TRANSIENT_NETWORK_ERROR_CODES.has(err.code)) {
      return true;
    }

    if (typeof err.message === "string") {
      const lower = err.message.toLowerCase();
      if (NETWORK_MESSAGE_PATTERNS.some((pattern) => lower.includes(pattern))) {
        return true;
      }
    }

    if (error instanceof TypeError && isNavigatorOffline()) {
      const msg = typeof err.message === "string" ? err.message.toLowerCase() : "";
      if (
        !msg.includes("cannot read") &&
        !msg.includes("is not a function") &&
        !msg.includes("is not defined")
      ) {
        return true;
      }
    }

    if (err.cause && err.cause !== error && isNetworkError(err.cause)) {
      return true;
    }
  }

  if (typeof error === "string") {
    const lower = error.toLowerCase();
    return NETWORK_MESSAGE_PATTERNS.some((pattern) => lower.includes(pattern));
  }

  return false;
}

/**
 * Mendeteksi kegagalan parsing JSON akibat respons HTML proxy/502/504 saat gangguan sesaat.
 */
export function isInvalidJsonResponseError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const err = error as { name?: unknown; message?: unknown };
  const isSyntaxErr = error instanceof SyntaxError || err.name === "SyntaxError";
  if (!isSyntaxErr || typeof err.message !== "string") {
    return false;
  }
  const lower = err.message.toLowerCase();
  return (
    lower.includes("unexpected token") ||
    lower.includes("not valid json") ||
    lower.includes("unexpected end of json") ||
    lower.includes("json.parse")
  );
}

export interface NormalizedClientError {
  isAborted: boolean;
  isNetwork: boolean;
  message: string;
}

/**
 * Menormalisasi error dari fetch maupun Server Action di sisi klien:
 * - Mengabaikan AbortError tanpa mencatat error atau mengembalikan pesan ke UI.
 * - Mencatat error teknis asli ke console.warn untuk debugging.
 * - Memetakan error jaringan bawaan browser/offline/timeout ke pesan bahasa Indonesia ramah petugas.
 * - Mempertahankan pesan error bisnis dari backend secara utuh (tidak menimpa teks bisnis).
 */
export function normalizeClientError(
  error: unknown,
  fallbackMessage: string,
  context?: string,
): NormalizedClientError {
  if (isAbortError(error)) {
    return {
      isAborted: true,
      isNetwork: false,
      message: "",
    };
  }

  const logPrefix = context ? `[${context}]` : "[fetchClient]";
  console.warn(logPrefix, error);

  if (isTimeoutError(error)) {
    return {
      isAborted: false,
      isNetwork: true,
      message: FRIENDLY_TIMEOUT_ERROR_MESSAGE,
    };
  }

  if (isNetworkError(error)) {
    return {
      isAborted: false,
      isNetwork: true,
      message: isNavigatorOffline()
        ? FRIENDLY_OFFLINE_ERROR_MESSAGE
        : FRIENDLY_NETWORK_ERROR_MESSAGE,
    };
  }

  if (isInvalidJsonResponseError(error)) {
    return {
      isAborted: false,
      isNetwork: true,
      message: FRIENDLY_INVALID_RESPONSE_MESSAGE,
    };
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return {
      isAborted: false,
      isNetwork: false,
      message: error.message,
    };
  }

  if (typeof error === "string" && error.trim().length > 0) {
    return {
      isAborted: false,
      isNetwork: false,
      message: error,
    };
  }

  return {
    isAborted: false,
    isNetwork: false,
    message: fallbackMessage,
  };
}

/**
 * Mengembalikan pesan error siap-tampil ke UI dari error fetch atau Server Action.
 * Jika error merupakan AbortError, mengembalikan fallbackMessage (gunakan isAbortError()
 * terlebih dahulu apabila ingin menghentikan eksekusi tanpa menampilkan banner error).
 */
export function getFriendlyErrorMessage(
  error: unknown,
  fallbackMessage: string,
  context?: string,
): string {
  const normalized = normalizeClientError(error, fallbackMessage, context);
  if (normalized.isAborted) {
    return fallbackMessage;
  }
  return normalized.message;
}

/**
 * Membaca body JSON secara aman tanpa melempar SyntaxError saat server mengembalikan
 * body kosong atau halaman HTML error sementara.
 */
export async function readJsonSafely<T = Record<string, unknown>>(
  response: Response,
): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

/**
 * Mengekstrak pesan error bisnis dari payload JSON backend (error / message),
 * atau menggunakan fallbackMessage bila tidak tersedia.
 */
export function extractResponseErrorMessage(
  payload: unknown,
  fallbackMessage: string,
): string {
  if (payload && typeof payload === "object") {
    const record = payload as { error?: unknown; message?: unknown };
    if (typeof record.error === "string" && record.error.trim().length > 0) {
      return record.error;
    }
    if (typeof record.message === "string" && record.message.trim().length > 0) {
      return record.message;
    }
  }
  return fallbackMessage;
}

/**
 * Helper aman untuk menutup AbortController tanpa melempar exception.
 */
export function safeAbortController(controller: AbortController | null | undefined): void {
  if (!controller) return;
  try {
    if (!controller.signal.aborted) {
      controller.abort();
    }
  } catch {
    // Abaikan error saat membatalkan controller
  }
}

function sleepWithAbort(delayMs: number, externalSignal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve, reject) => {
    if (externalSignal?.aborted) {
      reject(createAbortError(externalSignal.reason));
      return;
    }

    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(externalSignal?.reason));
    };

    const timer = setTimeout(() => {
      externalSignal?.removeEventListener("abort", onAbort);
      resolve();
    }, delayMs);

    externalSignal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface FetchClientOptions extends RequestInit {
  /** Batas waktu per percobaan request dalam milidetik. */
  timeoutMs?: number;
  /**
   * Jumlah retry ringan KHUSUS untuk request GET (maksimal 2).
   * Mutasi (POST, PUT, PATCH, DELETE, dll.) SELALU memaksa retries = 0.
   */
  retries?: number;
  /** Jeda dasar antar percobaan retry GET dalam milidetik. */
  retryDelayMs?: number;
  /** Label konteks untuk logging console.warn saat terjadi error teknis. */
  errorContext?: string;
}

/**
 * Wrapper fetch terpusat dengan:
 * 1. Timeout terukur menggunakan AbortController.
 * 2. Auto-retry ringan (maksimal 1-2x) HANYA untuk request GET saat gangguan jaringan
 *    transien atau cold start (502/503/504). Mutasi tidak pernah di-retry otomatis.
 * 3. Propagasi AbortError asli saat dibatalkan oleh pemanggil.
 * 4. Normalisasi error jaringan bawaan browser menjadi NetworkRequestError / RequestTimeoutError
 *    berbahasa Indonesia ramah pengguna sambil tetap mencatat error asli ke console.warn.
 */
export async function fetchClient(
  input: RequestInfo | URL,
  init: FetchClientOptions = {},
): Promise<Response> {
  const {
    timeoutMs,
    retries,
    retryDelayMs = DEFAULT_RETRY_DELAY_MS,
    errorContext,
    signal: externalSignal,
    ...requestInit
  } = init;

  const method = (requestInit.method ?? "GET").toUpperCase();
  const isIdempotentGet = method === "GET";
  const effectiveTimeoutMs =
    timeoutMs ?? (isIdempotentGet ? DEFAULT_GET_TIMEOUT_MS : DEFAULT_MUTATION_TIMEOUT_MS);

  // Keamanan anti-duplikasi: hanya request GET yang diizinkan melakukan auto-retry
  const maxRetries = isIdempotentGet
    ? Math.max(0, Math.min(retries ?? DEFAULT_GET_RETRIES, MAX_GET_RETRIES))
    : 0;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (externalSignal?.aborted) {
      throw createAbortError(externalSignal.reason);
    }

    const attemptController = new AbortController();
    let didTimeout = false;

    const onExternalAbort = () => {
      safeAbortController(attemptController);
    };

    if (externalSignal) {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }

    const timeoutTimer =
      effectiveTimeoutMs > 0 && Number.isFinite(effectiveTimeoutMs)
        ? setTimeout(() => {
            didTimeout = true;
            safeAbortController(attemptController);
          }, effectiveTimeoutMs)
        : null;

    try {
      const response = await fetch(input, {
        ...requestInit,
        signal: attemptController.signal,
      });

      const canRetryTransientStatus =
        isIdempotentGet &&
        attempt < maxRetries &&
        !isNavigatorOffline() &&
        TRANSIENT_GET_RETRY_STATUS_CODES.has(response.status);

      if (canRetryTransientStatus) {
        console.warn(
          `[${errorContext ?? "fetchClient"}] HTTP ${response.status} pada GET (percobaan ${attempt + 1}/${maxRetries + 1}), mencoba ulang...`,
        );
        await sleepWithAbort(retryDelayMs * (attempt + 1), externalSignal ?? undefined);
        continue;
      }

      return response;
    } catch (error: unknown) {
      if (externalSignal?.aborted) {
        throw createAbortError(externalSignal.reason);
      }

      if (didTimeout) {
        const timeoutErr = new RequestTimeoutError(FRIENDLY_TIMEOUT_ERROR_MESSAGE, error);
        lastError = timeoutErr;
        console.warn(
          `[${errorContext ?? "fetchClient"}] Request timeout (${effectiveTimeoutMs}ms)`,
          error,
        );

        if (isIdempotentGet && attempt < maxRetries && !isNavigatorOffline()) {
          await sleepWithAbort(retryDelayMs * (attempt + 1), externalSignal ?? undefined);
          continue;
        }

        throw timeoutErr;
      }

      if (isAbortError(error)) {
        throw error;
      }

      if (isNetworkError(error)) {
        const friendlyMsg = isNavigatorOffline()
          ? FRIENDLY_OFFLINE_ERROR_MESSAGE
          : FRIENDLY_NETWORK_ERROR_MESSAGE;
        const networkErr = new NetworkRequestError(friendlyMsg, error);
        lastError = networkErr;
        console.warn(
          `[${errorContext ?? "fetchClient"}] Gangguan jaringan terdeteksi`,
          error,
        );

        if (isIdempotentGet && attempt < maxRetries && !isNavigatorOffline()) {
          await sleepWithAbort(retryDelayMs * (attempt + 1), externalSignal ?? undefined);
          continue;
        }

        throw networkErr;
      }

      throw error;
    } finally {
      if (timeoutTimer !== null) {
        clearTimeout(timeoutTimer);
      }
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new NetworkRequestError(FRIENDLY_NETWORK_ERROR_MESSAGE, lastError);
}
