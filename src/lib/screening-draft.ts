"use client";

export interface ScreeningDraft {
  queueId: string;
  updatedAt: number;
  activeSharedForm?: string | null;
  skippedAnnualForms?: string[];
  identity?: {
    namaAyah?: string | null;
    namaIbu?: string | null;
    namaPasangan?: string | null;
    noHp?: string | null;
  } | null;
  forms: Record<string, Record<string, unknown>>;
}

const STORAGE_PREFIX = "sida_mukti_screening_draft";

/**
 * Mendapatkan key localStorage spesifik untuk ID antrean aktif.
 */
export function getScreeningDraftKey(queueId: string): string {
  return `${STORAGE_PREFIX}_${queueId}`;
}

/**
 * Memuat draf formulir skrining dari localStorage berdasarkan queueId.
 */
export function loadScreeningDraft(queueId: string): ScreeningDraft | null {
  if (typeof window === "undefined" || !queueId) return null;
  try {
    const raw = localStorage.getItem(getScreeningDraftKey(queueId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && parsed.queueId === queueId) {
      return parsed as ScreeningDraft;
    }
  } catch (e) {
    console.warn("Gagal membaca draf skrining dari localStorage:", e);
  }
  return null;
}

/**
 * Menyimpan draf jawaban formulir skrining tertentu secara real-time.
 */
export function saveScreeningFormDraft(
  queueId: string,
  formName: string,
  answers: Record<string, unknown>
): void {
  if (typeof window === "undefined" || !queueId) return;
  try {
    const existing = loadScreeningDraft(queueId) ?? {
      queueId,
      updatedAt: Date.now(),
      forms: {},
    };
    existing.forms = existing.forms ?? {};
    existing.forms[formName] = answers;
    existing.updatedAt = Date.now();
    localStorage.setItem(getScreeningDraftKey(queueId), JSON.stringify(existing));
  } catch (e) {
    console.warn("Gagal menyimpan draf form skrining:", e);
  }
}

/**
 * Menyimpan draf isian identitas opsional (nama pasangan, ayah, ibu, no. hp).
 */
export function saveScreeningIdentityDraft(
  queueId: string,
  identity: {
    namaAyah?: string | null;
    namaIbu?: string | null;
    namaPasangan?: string | null;
    noHp?: string | null;
  }
): void {
  if (typeof window === "undefined" || !queueId) return;
  try {
    const existing = loadScreeningDraft(queueId) ?? {
      queueId,
      updatedAt: Date.now(),
      forms: {},
    };
    existing.identity = identity;
    existing.updatedAt = Date.now();
    localStorage.setItem(getScreeningDraftKey(queueId), JSON.stringify(existing));
  } catch (e) {
    console.warn("Gagal menyimpan draf identitas skrining:", e);
  }
}

/**
 * Menyimpan status navigasi formulir skrining susulan (form aktif & form yang dilewati).
 */
export function saveScreeningNavigationDraft(
  queueId: string,
  navigation: {
    activeSharedForm?: string | null;
    skippedAnnualForms?: string[];
  }
): void {
  if (typeof window === "undefined" || !queueId) return;
  try {
    const existing = loadScreeningDraft(queueId) ?? {
      queueId,
      updatedAt: Date.now(),
      forms: {},
    };
    if (navigation.activeSharedForm !== undefined) {
      existing.activeSharedForm = navigation.activeSharedForm;
    }
    if (navigation.skippedAnnualForms !== undefined) {
      existing.skippedAnnualForms = navigation.skippedAnnualForms;
    }
    existing.updatedAt = Date.now();
    localStorage.setItem(getScreeningDraftKey(queueId), JSON.stringify(existing));
  } catch (e) {
    console.warn("Gagal menyimpan draf navigasi skrining:", e);
  }
}

/**
 * Menghapus draf pasien yang bersangkutan dari localStorage setelah berhasil disimpan atau dilewati.
 */
export function removeScreeningDraft(queueId: string): void {
  if (typeof window === "undefined" || !queueId) return;
  try {
    localStorage.removeItem(getScreeningDraftKey(queueId));
  } catch (e) {
    console.warn("Gagal menghapus draf skrining dari localStorage:", e);
  }
}

/**
 * Membersihkan draf lama (misal lebih dari 24 jam) serta entri rusak/tanpa updatedAt valid
 * agar penyimpanan browser tetap bersih dan optimal.
 * Iterasi mundur dipakai agar penghapusan item tidak menggeser indeks elemen berikutnya.
 */
export function cleanOldScreeningDrafts(maxAgeMs = 24 * 60 * 60 * 1000): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const keysToRemove: string[] = [];
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        try {
          const raw = localStorage.getItem(key);
          if (!raw) {
            keysToRemove.push(key);
            continue;
          }
          const item = JSON.parse(raw) as { updatedAt?: unknown } | null;
          const updatedAt =
            item && typeof item === "object" ? item.updatedAt : undefined;
          if (
            typeof updatedAt !== "number" ||
            !Number.isFinite(updatedAt) ||
            updatedAt <= 0 ||
            now - updatedAt > maxAgeMs
          ) {
            keysToRemove.push(key);
          }
        } catch {
          // Item JSON rusak -> bersihkan
          keysToRemove.push(key);
        }
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch (e) {
    console.warn("Gagal membersihkan draf lama:", e);
  }
}

/**
 * Menghapus seluruh draf skrining yang tersimpan di localStorage (mis. saat logout).
 */
export function clearAllScreeningDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    const keysToRemove: string[] = [];
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // Abaikan jika localStorage dibatasi peramban
  }
}

const PROTECTED_CACHE_PREFIXES = [
  "/bidan",
  "/meja-pendaftaran",
  "/meja-kluster-2",
  "/meja-kluster-3",
  "/login",
  "/public-display",
  "/api/",
];

/**
 * Pembersihan keamanan sisi klien saat logout (khusus perangkat bersama):
 * - Menghapus seluruh draf skrining (`sida_mukti_screening_draft_*`)
 * - Menghapus sisa kredensial TV (`sida_mukti_display_credentials`)
 * - (Opsional untuk Bidan) membatalkan Web Push subscription pada perangkat ini
 * - Menghapus entri halaman terproteksi/API dari Cache Storage PWA
 */
export async function performClientLogoutCleanup(options?: {
  unsubscribePush?: boolean;
}): Promise<void> {
  if (typeof window === "undefined") return;

  clearAllScreeningDrafts();

  try {
    localStorage.removeItem("sida_mukti_display_credentials");
  } catch {
    // Abaikan
  }

  if (options?.unsubscribePush && typeof navigator !== "undefined" && "serviceWorker" in navigator) {
    try {
      const reg = await Promise.race([
        navigator.serviceWorker.getRegistration(),
        new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 2500)),
      ]);
      const sub = reg?.pushManager ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        const endpoint = sub.endpoint;
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        }).catch(() => undefined);
        await sub.unsubscribe().catch(() => false);
      }
    } catch {
      // Jangan blokir proses logout
    }
  }

  if ("caches" in window) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames.map(async (cacheName) => {
          const cache = await window.caches.open(cacheName);
          const requests = await cache.keys();
          await Promise.all(
            requests.map(async (req) => {
              try {
                const url = new URL(req.url);
                if (
                  url.origin === window.location.origin &&
                  (url.searchParams.has("_rsc") ||
                    PROTECTED_CACHE_PREFIXES.some(
                      (prefix) =>
                        url.pathname === prefix ||
                        url.pathname.startsWith(`${prefix}/`) ||
                        (prefix.endsWith("/") && url.pathname.startsWith(prefix)),
                    ))
                ) {
                  await cache.delete(req);
                }
              } catch {
                // Abaikan URL tidak valid
              }
            }),
          );
        }),
      );
    } catch {
      // Jangan blokir logout jika Cache Storage dibatasi
    }
  }
}
