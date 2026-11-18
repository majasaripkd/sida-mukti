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
 * Membersihkan draf lama (misal lebih dari 24 jam) agar penyimpanan browser tetap bersih dan optimal.
 */
export function cleanOldScreeningDrafts(maxAgeMs = 24 * 60 * 60 * 1000): void {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        try {
          const item = JSON.parse(localStorage.getItem(key) || "{}");
          if (item && item.updatedAt && now - item.updatedAt > maxAgeMs) {
            localStorage.removeItem(key);
          }
        } catch {
          // Abaikan kesalahan parse item tunggal
        }
      }
    }
  } catch (e) {
    console.warn("Gagal membersihkan draf lama:", e);
  }
}
