/**
 * Konfigurasi Canonical & Helper Murni — Wilayah RT/RW Dinamis
 *
 * Aman diimpor oleh Server Component, Route Handler, maupun Client Component.
 * Menjadi Single Source of Truth untuk normalisasi, parsing presisi,
 * pengurutan numerik, dan penyusunan opsi dropdown berjenjang (cascading) RT/RW.
 */

export const DEFAULT_RW_CODES = ["01", "02", "03", "04", "05"] as const;
export const DEFAULT_WILAYAH_RW_LABELS = [
  "RW 01",
  "RW 02",
  "RW 03",
  "RW 04",
  "RW 05",
] as const;

export const RT_CODE_REGEX = /^(0[1-9]|[1-9]\d)$/;
export const RW_CODE_REGEX = /^(0[1-9]|[1-9]\d)$/;
export const RT_RW_FORMAT_REGEX = /^(0[1-9]|[1-9]\d)\/(0[1-9]|[1-9]\d)$/;

export interface WilayahRtItem {
  id?: number;
  kode_rt: string;
  kode_rw: string;
  /** Format baku "RT/RW", mis. "01/05" */
  rt_rw: string;
  is_active: boolean;
  /** True bila pasangan hanya berasal dari data/snapshot historis di luar master wilayah aktif */
  is_historical_only?: boolean;
}

export interface WilayahRwItem {
  id?: number;
  kode_rw: string;
  label: string;
  urutan: number;
  is_active: boolean;
  is_historical_only?: boolean;
  daftar_rt: WilayahRtItem[];
}

export interface WilayahOptionsPayload {
  rw_list: WilayahRwItem[];
  active_rw_codes: string[];
  all_rw_codes: string[];
  all_rt_codes: string[];
  /** Pemetaan kode RW ("01") → daftar kode RT unik terurut (["01", "02", ...]) */
  rt_by_rw: Record<string, string[]>;
  active_rt_by_rw: Record<string, string[]>;
  include_historical: boolean;
  menggunakan_default_fallback?: boolean;
  timestamp: string;
}

export interface WilayahFilterOption {
  value: string;
  label: string;
  description?: string;
  is_active?: boolean;
  is_historical_only?: boolean;
}

export interface RtRwParts {
  rt: string | null;
  rw: string | null;
}

/**
 * Mengembalikan true bila nilai merepresentasikan opsi "Semua RW" / "Semua RT" / kosong.
 */
export function isSemuaWilayah(value?: string | null): boolean {
  if (!value) return true;
  const clean = value.trim().toUpperCase();
  return (
    clean === "" ||
    clean === "SEMUA" ||
    clean === "ALL" ||
    clean === "SEMUA RW" ||
    clean === "SEMUA RT" ||
    clean === "SEMUA_RW" ||
    clean === "SEMUA_RT"
  );
}

/**
 * Menormalisasi kode RT atau RW 1–2 digit ("1", "01", "RW 06", "RT 3") menjadi 2 digit ("01"–"99").
 * Mengembalikan null bila kosong, "SEMUA", "00", > 99, atau tidak valid.
 */
export function normalizeKodeWilayah(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (isSemuaWilayah(trimmed)) return null;
  const stripped = trimmed.replace(/^(?:RW|RT)\s*/i, "").trim();
  if (!/^\d{1,2}$/.test(stripped)) return null;
  const padded = stripped.padStart(2, "0");
  return RW_CODE_REGEX.test(padded) ? padded : null;
}

/**
 * Menormalisasi parameter filter RW menjadi kode 2 digit ("01"–"99") atau null untuk Semua RW.
 * Juga mendukung input berformat "RT/RW" dengan mengekstrak segmen setelah `/`.
 */
export function normalizeRwFilterValue(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (isSemuaWilayah(trimmed)) return null;
  if (trimmed.includes("/")) {
    return parseRtRwParts(trimmed).rw;
  }
  return normalizeKodeWilayah(trimmed);
}

/**
 * Menormalisasi parameter filter RT menjadi kode 2 digit ("01"–"99") atau null untuk Semua RT.
 * Juga mendukung input berformat "RT/RW" dengan mengekstrak segmen sebelum `/`.
 */
export function normalizeRtFilterValue(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (isSemuaWilayah(trimmed)) return null;
  if (trimmed.includes("/")) {
    return parseRtRwParts(trimmed).rt;
  }
  return normalizeKodeWilayah(trimmed);
}

/**
 * Parsing eksak string "RT/RW" tanpa pencocokan substring longgar.
 * - "01/05" → { rt: "01", rw: "05" }
 * - "1/5"   → { rt: "01", rw: "05" }
 * - "05"    → { rt: null, rw: "05" }
 * - "RW 06" → { rt: null, rw: "06" }
 */
export function parseRtRwParts(raw?: string | null): RtRwParts {
  if (!raw || typeof raw !== "string") return { rt: null, rw: null };
  const trimmed = raw.trim();
  if (!trimmed || trimmed === "-") return { rt: null, rw: null };

  if (trimmed.includes("/")) {
    const parts = trimmed.split("/");
    if (parts.length !== 2) return { rt: null, rw: null };
    const rt = normalizeKodeWilayah(parts[0]);
    const rw = normalizeKodeWilayah(parts[1]);
    return { rt, rw };
  }

  const rw = normalizeKodeWilayah(trimmed);
  return { rt: null, rw };
}

/**
 * Mengekstrak kode RT (2 digit "01"–"99") dari segmen sebelum `/` secara presisi.
 */
export function extractRtCode(rtRw?: string | null): string | null {
  return parseRtRwParts(rtRw).rt;
}

/**
 * Mengekstrak kode RW (2 digit "01"–"99") dari segmen setelah `/` (atau nilai RW tunggal).
 */
export function extractRwCode(rtRw?: string | null): string | null {
  return parseRtRwParts(rtRw).rw;
}

/**
 * Memeriksa kecocokan filter RW secara eksak (bukan substring longgar).
 */
export function matchesRwFilter(
  rtRw: string | null | undefined,
  rwFilter: string | null | undefined,
): boolean {
  const targetRw = normalizeRwFilterValue(rwFilter);
  if (!targetRw) return true;
  return extractRwCode(rtRw) === targetRw;
}

/**
 * Memeriksa kecocokan filter RT secara eksak pada segmen sebelum `/`.
 * Menjamin RT "01" tidak pernah salah cocok dengan RW "01" (mis. "02/01").
 */
export function matchesRtFilter(
  rtRw: string | null | undefined,
  rtFilter: string | null | undefined,
): boolean {
  const targetRt = normalizeRtFilterValue(rtFilter);
  if (!targetRt) return true;
  return extractRtCode(rtRw) === targetRt;
}

/**
 * Memeriksa kecocokan gabungan filter RW dan RT secara presisi.
 */
export function matchesRtRwFilter(
  rtRw: string | null | undefined,
  rwFilter?: string | null,
  rtFilter?: string | null,
): boolean {
  return matchesRwFilter(rtRw, rwFilter) && matchesRtFilter(rtRw, rtFilter);
}

/**
 * Memformat kode RW ke label tampilan baku, mis. "06" → "RW 06".
 */
export function formatRwLabel(kodeRw: string): string {
  const normalized = normalizeKodeWilayah(kodeRw) ?? kodeRw.trim().padStart(2, "0");
  return `RW ${normalized}`;
}

/**
 * Memformat kode RT ke label tampilan baku, mis. "01" → "RT 01".
 */
export function formatRtLabel(kodeRt: string): string {
  const normalized = normalizeKodeWilayah(kodeRt) ?? kodeRt.trim().padStart(2, "0");
  return `RT ${normalized}`;
}

/**
 * Membentuk format baku "RT/RW", mis. ("1", "6") → "01/06".
 */
export function formatRtRw(kodeRt: string, kodeRw: string): string {
  const rt = normalizeKodeWilayah(kodeRt) ?? kodeRt.trim().padStart(2, "0");
  const rw = normalizeKodeWilayah(kodeRw) ?? kodeRw.trim().padStart(2, "0");
  return `${rt}/${rw}`;
}

/**
 * Mengurutkan kode RT/RW 2 digit secara numerik menaik ("01", "02", ..., "10").
 */
export function sortKodeWilayah(codes: Iterable<string>): string[] {
  return Array.from(new Set(codes)).sort((a, b) => {
    const na = Number.parseInt(a, 10);
    const nb = Number.parseInt(b, 10);
    if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) {
      return na - nb;
    }
    return a.localeCompare(b, "id");
  });
}

/**
 * Mengembalikan opsi fallback default RW 01–05 (dipakai bila tabel DB belum tersedia / initial SSR fallback).
 */
export function buildDefaultWilayahOptionsPayload(): WilayahOptionsPayload {
  const rwList: WilayahRwItem[] = DEFAULT_RW_CODES.map((kodeRw, idx) => ({
    kode_rw: kodeRw,
    label: `RW ${kodeRw}`,
    urutan: idx + 1,
    is_active: true,
    daftar_rt: [],
  }));

  const rtByRw: Record<string, string[]> = {};
  for (const rw of DEFAULT_RW_CODES) {
    rtByRw[rw] = [];
  }

  return {
    rw_list: rwList,
    active_rw_codes: [...DEFAULT_RW_CODES],
    all_rw_codes: [...DEFAULT_RW_CODES],
    all_rt_codes: [],
    rt_by_rw: rtByRw,
    active_rt_by_rw: { ...rtByRw },
    include_historical: false,
    menggunakan_default_fallback: true,
    timestamp: new Date().toISOString(),
  };
}

/**
 * Menyusun array opsi dropdown Wilayah RW dari WilayahOptionsPayload / daftar RW.
 */
export function buildRwFilterOptions(
  payload?: WilayahOptionsPayload | null,
  options?: {
    allValue?: string;
    allLabel?: string;
    includeInactive?: boolean;
    valueFormat?: "code" | "label";
    includeDescription?: boolean;
  },
): WilayahFilterOption[] {
  const allValue = options?.allValue ?? "";
  const allLabel = options?.allLabel ?? "Semua RW";
  const includeInactive = options?.includeInactive ?? false;
  const valueFormat = options?.valueFormat ?? "code";

  const sourceList = payload?.rw_list ?? buildDefaultWilayahOptionsPayload().rw_list;
  const items = sourceList.filter((rw) => includeInactive || rw.is_active || rw.is_historical_only);

  const sortedCodes = sortKodeWilayah(items.map((rw) => rw.kode_rw));
  const itemByCode = new Map(items.map((rw) => [rw.kode_rw, rw]));

  const rwRangeDesc =
    sortedCodes.length > 0
      ? sortedCodes.length === 1
        ? `RW ${sortedCodes[0]}`
        : `RW ${sortedCodes[0]} – RW ${sortedCodes[sortedCodes.length - 1]}`
      : "Seluruh wilayah RW";

  const result: WilayahFilterOption[] = [
    {
      value: allValue,
      label: allLabel,
      ...(options?.includeDescription ? { description: rwRangeDesc } : {}),
    },
  ];

  for (const code of sortedCodes) {
    const rw = itemByCode.get(code);
    const label = rw?.label || formatRwLabel(code);
    const suffix = rw && !rw.is_active ? " (Nonaktif)" : "";
    result.push({
      value: valueFormat === "label" ? label : code,
      label: `${label}${suffix}`,
      ...(options?.includeDescription ? { description: `Wilayah ${label}${suffix}` } : {}),
      is_active: rw?.is_active ?? true,
      is_historical_only: rw?.is_historical_only ?? false,
    });
  }

  return result;
}

/**
 * Menyusun array opsi dropdown Wilayah RT secara berjenjang (cascading) berdasarkan RW terpilih.
 * - Jika `selectedRw` adalah Semua RW ("", "SEMUA", "ALL"), mengembalikan gabungan RT unik dari seluruh RW.
 * - Jika `selectedRw` spesifik (mis. "02" atau "RW 02"), hanya mengembalikan daftar RT di bawah RW tersebut.
 */
export function buildRtFilterOptions(
  payload: WilayahOptionsPayload | null | undefined,
  selectedRw?: string | null,
  options?: {
    allValue?: string;
    allLabel?: string;
    includeInactive?: boolean;
  },
): WilayahFilterOption[] {
  const allValue = options?.allValue ?? "";
  const allLabel = options?.allLabel ?? "Semua RT";
  const includeInactive = options?.includeInactive ?? false;

  const result: WilayahFilterOption[] = [{ value: allValue, label: allLabel }];
  if (!payload) return result;

  const rwCode = normalizeRwFilterValue(selectedRw);
  const rtCodesSet = new Set<string>();
  const inactiveOnlySet = new Set<string>();

  if (rwCode) {
    const rwEntry = payload.rw_list.find((item) => item.kode_rw === rwCode);
    if (rwEntry) {
      for (const rt of rwEntry.daftar_rt) {
        if (!includeInactive && !rt.is_active && !rt.is_historical_only) continue;
        rtCodesSet.add(rt.kode_rt);
        if (!rt.is_active) inactiveOnlySet.add(rt.kode_rt);
      }
    } else {
      const fallbackList = includeInactive ? payload.rt_by_rw[rwCode] : payload.active_rt_by_rw[rwCode];
      if (fallbackList) {
        fallbackList.forEach((code) => rtCodesSet.add(code));
      }
    }
  } else {
    for (const rw of payload.rw_list) {
      if (!includeInactive && !rw.is_active && !rw.is_historical_only) continue;
      for (const rt of rw.daftar_rt) {
        if (!includeInactive && !rt.is_active && !rt.is_historical_only) continue;
        rtCodesSet.add(rt.kode_rt);
        if (rt.is_active) {
          inactiveOnlySet.delete(rt.kode_rt);
        } else if (!inactiveOnlySet.has(rt.kode_rt)) {
          inactiveOnlySet.add(rt.kode_rt);
        }
      }
    }
    if (rtCodesSet.size === 0 && payload.all_rt_codes.length > 0) {
      payload.all_rt_codes.forEach((code) => rtCodesSet.add(code));
    }
  }

  for (const rtCode of sortKodeWilayah(rtCodesSet)) {
    // Tandai (Nonaktif) hanya bila RT spesifik RW terpilih sedang nonaktif
    const showInactiveTag = Boolean(rwCode && inactiveOnlySet.has(rtCode));
    result.push({
      value: rtCode,
      label: showInactiveTag ? `RT ${rtCode} (Nonaktif)` : `RT ${rtCode}`,
      is_active: !showInactiveTag,
    });
  }

  return result;
}

/**
 * Menggabungkan label ringkas RT/RW untuk keterangan nama file / header dokumen.
 */
export function formatRwRtSummaryLabel(
  rw?: string | null,
  rt?: string | null,
): string {
  const rwCode = normalizeRwFilterValue(rw);
  const rtCode = normalizeRtFilterValue(rt);
  const rwPart = rwCode ? `RW ${rwCode}` : "Semua RW";
  if (!rtCode) return rwPart;
  return `${rwPart} • RT ${rtCode}`;
}
