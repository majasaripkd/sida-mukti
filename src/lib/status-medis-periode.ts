/**
 * Helper Murni — Perhitungan Periode, Durasi, dan Estimasi Status Medis Ibu
 *
 * Seluruh kalkulasi kalender menggunakan zona waktu resmi WIB (Asia/Jakarta)
 * agar tidak meleset ±1 hari akibat selisih UTC.
 * Seluruh estimasi bersifat INFORMATIF (tidak mengubah status_medis otomatis).
 *
 * Tanpa dependensi server-only maupun Prisma sehingga aman dipakai pada
 * Server Components, API routes, backend service, dan Client Components.
 */

import { getCalendarDateInJakarta } from "@/lib/usia";

// ─── Konstanta Medis Informatif ───────────────────────────────────────────────

export const DURASI_HAMIL_HARI = 280; // 40 minggu
export const DURASI_NIFAS_HARI = 42; // 6 minggu
export const ASI_EKSKLUSIF_BULAN = 6;
export const MENYUSUI_LANJUTAN_BULAN = 24;

export const MIN_STATUS_MEDIS_DATE_YMD = "2000-01-01";
export const MAX_HAMIL_LOOKBACK_DAYS = 730; // 2 tahun (batas wajar input HPHT)
export const MAX_PERSALINAN_LOOKBACK_DAYS = 1826; // 5 tahun (batas wajar input tanggal bersalin)
export const MAX_USIA_KEHAMILAN_AWAL_MINGGU = 45;

const MS_PER_DAY = 86_400_000;

const BULAN_PENDEK_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

// ─── Tipe ─────────────────────────────────────────────────────────────────────

export type StatusMedisAktifLabel = "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui";

export type SumberTanggalKategori =
  | "KLINIS_MANUAL"
  | "ADMINISTRATIF"
  | "BELUM_TERCATAT";

export type SumberTanggalKode =
  | "MANUAL_HPHT"
  | "MANUAL_TANGGAL_MULAI"
  | "MANUAL_TANGGAL_BERSALIN"
  | "DATA_KLINIS_K2"
  | "REKAM_STATUS"
  | "PENUTUP_MENINGGAL";

export interface CalendarDate {
  year: number;
  month: number; // 1-indexed
  day: number; // 1-indexed
}

export interface StatusMedisPeriodeSummary {
  status_medis: StatusMedisAktifLabel;
  is_nonaktif: boolean;
  label_nonaktif: string | null;
  sumber_kategori: SumberTanggalKategori;
  sumber_kode: SumberTanggalKode | null;
  sumber_label: string;
  is_estimasi_klinis: boolean;
  tanggal_mulai: string | null; // YYYY-MM-DD
  tanggal_mulai_label: string;
  durasi_hari: number | null;
  durasi_label: string | null;
  trimester: "TM I" | "TM II" | "TM III" | null;
  estimasi_selesai: string | null; // YYYY-MM-DD (HPL / 42 hr nifas / 24 bln menyusui)
  milestone_asi_eksklusif: string | null; // YYYY-MM-DD (6 bln menyusui)
  milestone_menyusui_lanjutan: string | null; // YYYY-MM-DD (24 bln menyusui)
  fase_menyusui: "ASI Eksklusif" | "Menyusui Lanjutan" | "Melewati 24 bulan" | null;
  sisa_atau_lewat_label: string | null;
  is_melewati_estimasi: boolean;
  perlu_tinjau: boolean;
  ringkasan_card: string;
  catatan_status: string | null;
  /** Nilai YYYY-MM-DD siap dipakai untuk prefill input HPHT/Tanggal Mulai atau Tanggal Bersalin di modal. */
  hpht_prefill: string | null;
  tanggal_bersalin_prefill: string | null;
  tanggal_bersalin_dari_siklus: boolean;
}

export interface RiwayatStatusMedisRawInput {
  id: number;
  warga_id: number;
  status_medis_lama: StatusMedisAktifLabel | null;
  status_medis_baru: StatusMedisAktifLabel | null;
  diubah_oleh_modul: string;
  nama_aktor_snapshot: string;
  diperbarui_pada: Date | string;
  tanggal_mulai_efektif?: Date | string | null;
  estimasi_selesai?: Date | string | null;
  sumber_tanggal_mulai?: string | null;
  catatan_status?: string | null;
}

export interface EnrichedRiwayatStatusMedisItem {
  id: number;
  warga_id: number;
  status_medis_lama: string | null;
  status_medis_baru: string | null;
  diubah_oleh_modul: string;
  nama_aktor_snapshot: string;
  diperbarui_pada: string;
  tanggal_mulai_efektif: string | null;
  estimasi_selesai: string | null;
  sumber_tanggal_mulai: string | null;
  catatan_status: string | null;
  berakhir_pada: string | null;
  durasi_hari: number | null;
  durasi_label: string | null;
  masih_berlangsung: boolean;
}

export interface SiklusReproduksiPeriodeInput {
  hpht?: Date | string | null;
  hpl_estimasi?: Date | string | null;
  tanggal_kunjungan_pertama?: Date | string | null;
  usia_kehamilan_awal?: number | null;
  created_at: Date | string;
}

// ─── Helper Kalender Murni WIB (Zero DST / Zero UTC Drift) ────────────────────

export function isValidYmdString(ymd: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return false;
  const parts = ymd.split("-");
  const year = parseInt(parts[0] ?? "", 10);
  const month = parseInt(parts[1] ?? "", 10);
  const day = parseInt(parts[2] ?? "", 10);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day <= maxDay;
}

export function parseYmd(ymd: string | null | undefined): CalendarDate | null {
  if (!ymd || !isValidYmdString(ymd)) return null;
  const [yStr, mStr, dStr] = ymd.split("-");
  return {
    year: parseInt(yStr!, 10),
    month: parseInt(mStr!, 10),
    day: parseInt(dStr!, 10),
  };
}

export function formatYmd(c: CalendarDate): string {
  const y = String(c.year).padStart(4, "0");
  const m = String(c.month).padStart(2, "0");
  const d = String(c.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getTodayJakartaYmd(now: Date = new Date()): string {
  return formatYmd(getCalendarDateInJakarta(now));
}

/**
 * Mengonversi TIMESTAMP (seperti `diperbarui_pada`, `created_at`, `tanggal_meninggal`)
 * menjadi tanggal kalender WIB (Asia/Jakarta) berformat YYYY-MM-DD.
 */
export function timestampToJakartaYmd(
  value: Date | string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return isValidYmdString(trimmed) ? trimmed : null;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return null;
    return formatYmd(getCalendarDateInJakarta(parsed));
  }
  if (Number.isNaN(value.getTime())) return null;
  return formatYmd(getCalendarDateInJakarta(value));
}

/**
 * Mengonversi kolom PostgreSQL DATE (`@db.Date`) menjadi YYYY-MM-DD tanpa geser zona waktu.
 */
export function dbDateToYmd(
  value: Date | string | null | undefined,
): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return isValidYmdString(trimmed) ? trimmed : null;
    }
    if (/^\d{4}-\d{2}-\d{2}T00:00:00(\.000)?Z$/.test(trimmed)) {
      const ymd = trimmed.slice(0, 10);
      return isValidYmdString(ymd) ? ymd : null;
    }
    return timestampToJakartaYmd(trimmed);
  }
  if (Number.isNaN(value.getTime())) return null;
  if (
    value.getUTCHours() === 0 &&
    value.getUTCMinutes() === 0 &&
    value.getUTCSeconds() === 0 &&
    value.getUTCMilliseconds() === 0
  ) {
    const ymd = value.toISOString().slice(0, 10);
    return isValidYmdString(ymd) ? ymd : null;
  }
  return formatYmd(getCalendarDateInJakarta(value));
}

/**
 * Mengonversi string YYYY-MM-DD menjadi objek Date UTC midnight untuk disimpan pada kolom PostgreSQL DATE.
 */
export function ymdToDbDate(ymd: string | null | undefined): Date | null {
  const parsed = parseYmd(ymd);
  if (!parsed) return null;
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
}

function toUtcEpochDay(ymd: string): number {
  const c = parseYmd(ymd);
  if (!c) {
    throw new Error(`Format tanggal YYYY-MM-DD tidak valid: ${ymd}`);
  }
  return Math.floor(Date.UTC(c.year, c.month - 1, c.day) / MS_PER_DAY);
}

export function diffCalendarDays(fromYmd: string, toYmd: string): number {
  return toUtcEpochDay(toYmd) - toUtcEpochDay(fromYmd);
}

export function addCalendarDays(ymd: string, days: number): string {
  const epochDays = toUtcEpochDay(ymd) + Math.trunc(days);
  return new Date(epochDays * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addCalendarMonths(ymd: string, monthsToAdd: number): string {
  const c = parseYmd(ymd);
  if (!c) {
    throw new Error(`Format tanggal YYYY-MM-DD tidak valid: ${ymd}`);
  }
  const totalMonths = c.month - 1 + Math.trunc(monthsToAdd);
  const targetYear = c.year + Math.floor(totalMonths / 12);
  const targetMonth = (((totalMonths % 12) + 12) % 12) + 1;
  const maxDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const targetDay = Math.min(c.day, maxDay);
  return formatYmd({ year: targetYear, month: targetMonth, day: targetDay });
}

export function hitungBulanDanHari(
  fromYmd: string,
  toYmd: string,
): { bulan: number; hari: number; totalHari: number } {
  const start = parseYmd(fromYmd);
  const end = parseYmd(toYmd);
  if (!start || !end) {
    return { bulan: 0, hari: 0, totalHari: 0 };
  }
  const totalHari = diffCalendarDays(fromYmd, toYmd);
  if (totalHari <= 0) {
    return { bulan: 0, hari: 0, totalHari: 0 };
  }

  let candidateMonths =
    (end.year - start.year) * 12 + (end.month - start.month);
  let anchorYmd = addCalendarMonths(fromYmd, candidateMonths);
  if (anchorYmd > toYmd) {
    candidateMonths -= 1;
    anchorYmd = addCalendarMonths(fromYmd, candidateMonths);
  }
  const bulan = Math.max(0, candidateMonths);
  const hari = Math.max(0, diffCalendarDays(anchorYmd, toYmd));
  return { bulan, hari, totalHari };
}

// ─── Helper Format Tampilan Bahasa Indonesia ──────────────────────────────────

export function formatTanggalPendekId(ymd: string | null | undefined): string {
  const c = parseYmd(ymd);
  if (!c) return "-";
  const bulan = BULAN_PENDEK_ID[c.month - 1] ?? "";
  return `${c.day} ${bulan} ${c.year}`;
}

export function formatBulanTahunId(ymd: string | null | undefined): string {
  const c = parseYmd(ymd);
  if (!c) return "-";
  const bulan = BULAN_PENDEK_ID[c.month - 1] ?? "";
  return `${bulan} ${c.year}`;
}

export function formatMingguHari(totalHari: number): string {
  const safeHari = Math.max(0, Math.trunc(totalHari));
  const mgg = Math.floor(safeHari / 7);
  const hr = safeHari % 7;
  if (mgg === 0) return `${hr} hr`;
  if (hr === 0) return `${mgg} mgg`;
  return `${mgg} mgg ${hr} hr`;
}

export function getTrimesterLabel(minggu: number): "TM I" | "TM II" | "TM III" {
  if (minggu < 13) return "TM I";
  if (minggu < 28) return "TM II";
  return "TM III";
}

export function formatDurasiEpisodeLabel(
  statusMedis: string | null,
  fromYmd: string,
  toYmd: string,
): { durasiHari: number; label: string } {
  const rawDiff = diffCalendarDays(fromYmd, toYmd);
  const durasiHari = Math.max(0, rawDiff);

  if (durasiHari === 0) {
    return { durasiHari: 0, label: "< 1 hr" };
  }

  if (statusMedis === "Ibu Hamil") {
    return { durasiHari, label: formatMingguHari(durasiHari) };
  }

  if (statusMedis === "Ibu Menyusui" && durasiHari >= 30) {
    const { bulan, hari } = hitungBulanDanHari(fromYmd, toYmd);
    const label = hari > 0 ? `${bulan} bln ${hari} hr` : `${bulan} bln`;
    return { durasiHari, label };
  }

  return { durasiHari, label: `${durasiHari} hr` };
}

export function extractTanggalBersalinFromProfilJson(
  rawJson: unknown,
): string | null {
  if (!rawJson || typeof rawJson !== "object" || Array.isArray(rawJson)) {
    return null;
  }
  const rec = rawJson as Record<string, unknown>;
  const rawDate = rec["tanggal_bersalin"];
  if (typeof rawDate === "string") {
    return dbDateToYmd(rawDate);
  }
  if (rawDate instanceof Date) {
    return dbDateToYmd(rawDate);
  }
  return null;
}

/**
 * Validasi agar tanggal_bersalin dari profil_riwayat_skrining_warga (1 baris per warga)
 * tidak terbawa dari kehamilan/persalinan anak sebelumnya.
 */
export function resolveValidTanggalBersalinForActiveCycle(params: {
  profilTanggalBersalinYmd: string | null | undefined;
  activeCycle: SiklusReproduksiPeriodeInput | null | undefined;
  todayYmd: string;
}): string | null {
  const { profilTanggalBersalinYmd, activeCycle, todayYmd } = params;
  const candidate = dbDateToYmd(profilTanggalBersalinYmd);
  if (!candidate || candidate > todayYmd) return null;
  if (!activeCycle) return null;

  const cycleCreatedYmd = timestampToJakartaYmd(activeCycle.created_at);
  if (!cycleCreatedYmd) return null;
  if (candidate < cycleCreatedYmd) return null;

  const cycleHphtYmd = dbDateToYmd(activeCycle.hpht);
  if (cycleHphtYmd && candidate < cycleHphtYmd) return null;

  return candidate;
}

export function normalizeStatusMedisLabel(
  raw: string | null | undefined,
): StatusMedisAktifLabel | null {
  if (!raw) return null;
  if (raw === "IBU_HAMIL" || raw === "Ibu Hamil") return "Ibu Hamil";
  if (raw === "IBU_NIFAS" || raw === "Ibu Nifas") return "Ibu Nifas";
  if (raw === "IBU_MENYUSUI" || raw === "Ibu Menyusui") return "Ibu Menyusui";
  return null;
}

// ─── Kalkulator Pratinjau Modal (Client-Safe) ─────────────────────────────────

export interface PreviewEstimasiInput {
  statusMedis: StatusMedisAktifLabel;
  tanggalYmd: string;
  todayYmd?: string;
}

export function hitungPratinjauInputTanggal(input: PreviewEstimasiInput): {
  isValid: boolean;
  error?: string;
  summaryText?: string;
  estimasiSelesaiYmd?: string;
  milestoneAsiEksklusifYmd?: string;
  milestoneMenyusuiLanjutanYmd?: string;
} {
  const todayYmd = input.todayYmd ?? getTodayJakartaYmd();
  if (!isValidYmdString(input.tanggalYmd)) {
    return { isValid: false, error: "Format tanggal tidak valid." };
  }
  if (input.tanggalYmd > todayYmd) {
    return {
      isValid: false,
      error: "Tanggal tidak boleh berada di masa depan (WIB).",
    };
  }
  if (input.tanggalYmd < MIN_STATUS_MEDIS_DATE_YMD) {
    return { isValid: false, error: "Tanggal minimal tahun 2000." };
  }

  const elapsed = diffCalendarDays(input.tanggalYmd, todayYmd);
  if (input.statusMedis === "Ibu Hamil") {
    if (elapsed > MAX_HAMIL_LOOKBACK_DAYS) {
      return {
        isValid: false,
        error: "Tanggal HPHT terlalu lampau (maksimal 2 tahun sebelum hari ini).",
      };
    }
    const hplYmd = addCalendarDays(input.tanggalYmd, DURASI_HAMIL_HARI);
    const minggu = Math.floor(elapsed / 7);
    const sisaHr = elapsed % 7;
    const tm = getTrimesterLabel(minggu);
    const isOverdue = elapsed > DURASI_HAMIL_HARI;
    if (isOverdue) {
      const lewatText = formatMingguHari(elapsed - DURASI_HAMIL_HARI);
      const usiaLabel =
        minggu >= 41 || sisaHr === 0
          ? `${minggu} mgg (melewati HPL)`
          : `${minggu} mgg ${sisaHr} hr (melewati HPL)`;
      return {
        isValid: true,
        estimasiSelesaiYmd: hplYmd,
        summaryText: `Est. HPL: ${formatTanggalPendekId(hplYmd)} • ${usiaLabel}, lewat ${lewatText}`,
      };
    }
    return {
      isValid: true,
      estimasiSelesaiYmd: hplYmd,
      summaryText: `Est. HPL: ${formatTanggalPendekId(hplYmd)} • Usia kehamilan ${formatMingguHari(elapsed)} (${tm})`,
    };
  }

  if (elapsed > MAX_PERSALINAN_LOOKBACK_DAYS) {
    return {
      isValid: false,
      error:
        "Tanggal bersalin terlalu lampau (maksimal 5 tahun sebelum hari ini).",
    };
  }

  if (input.statusMedis === "Ibu Nifas") {
    const selesaiYmd = addCalendarDays(input.tanggalYmd, DURASI_NIFAS_HARI);
    const hariLabel = elapsed === 0 ? "Hari persalinan" : `Hari ke-${elapsed}`;
    const tail =
      elapsed > DURASI_NIFAS_HARI
        ? `melewati 42 hr (${elapsed - DURASI_NIFAS_HARI} hr)`
        : `sisa ${DURASI_NIFAS_HARI - elapsed} hr`;
    return {
      isValid: true,
      estimasiSelesaiYmd: selesaiYmd,
      summaryText: `Est. selesai (42 hr): ${formatTanggalPendekId(selesaiYmd)} • ${hariLabel}, ${tail}`,
    };
  }

  // Ibu Menyusui
  const asi6 = addCalendarMonths(input.tanggalYmd, ASI_EKSKLUSIF_BULAN);
  const lanjutan24 = addCalendarMonths(
    input.tanggalYmd,
    MENYUSUI_LANJUTAN_BULAN,
  );
  return {
    isValid: true,
    estimasiSelesaiYmd: lanjutan24,
    milestoneAsiEksklusifYmd: asi6,
    milestoneMenyusuiLanjutanYmd: lanjutan24,
    summaryText: `ASI Eks. s.d. ${formatTanggalPendekId(asi6)} • Lanjutan s.d. ${formatTanggalPendekId(lanjutan24)}`,
  };
}

// ─── Builder Periode Status Aktif (Prioritas 1 → 2 → 3) ──────────────────────

export function hitungPeriodeStatusAktif(params: {
  statusMedis: string | null | undefined;
  statusKeaktifanWarga: string;
  isLansia: boolean;
  activeCycle: SiklusReproduksiPeriodeInput | null | undefined;
  /** Diurutkan terbaru → terlama (diperbarui_pada DESC, id DESC). */
  riwayatRowsDesc: readonly RiwayatStatusMedisRawInput[];
  profilDataAwalNifasMenyusui?: unknown;
  todayYmd?: string;
}): StatusMedisPeriodeSummary | null {
  const statusLabel = normalizeStatusMedisLabel(params.statusMedis);
  if (!statusLabel) return null;

  const todayYmd = params.todayYmd ?? getTodayJakartaYmd();

  // Status tersimpan non-aktif (Pindah / Lansia / Meninggal defensif)
  if (
    params.statusKeaktifanWarga === "Pindah" ||
    params.statusKeaktifanWarga === "Meninggal" ||
    params.isLansia
  ) {
    const labelNonaktif =
      params.statusKeaktifanWarga === "Pindah"
        ? "Non-aktif • Pindah"
        : params.statusKeaktifanWarga === "Meninggal"
          ? "Non-aktif • Meninggal"
          : "Non-aktif • Usia Lansia";
    return {
      status_medis: statusLabel,
      is_nonaktif: true,
      label_nonaktif: labelNonaktif,
      sumber_kategori: "BELUM_TERCATAT",
      sumber_kode: null,
      sumber_label: labelNonaktif,
      is_estimasi_klinis: false,
      tanggal_mulai: null,
      tanggal_mulai_label: "-",
      durasi_hari: null,
      durasi_label: null,
      trimester: null,
      estimasi_selesai: null,
      milestone_asi_eksklusif: null,
      milestone_menyusui_lanjutan: null,
      fase_menyusui: null,
      sisa_atau_lewat_label: null,
      is_melewati_estimasi: false,
      perlu_tinjau: false,
      ringkasan_card: labelNonaktif,
      catatan_status: null,
      hpht_prefill: null,
      tanggal_bersalin_prefill: null,
      tanggal_bersalin_dari_siklus: false,
    };
  }

  // Ambil episode aktif kontigu paling atas dari riwayat (terbaru → terlama)
  const contiguousActiveRows: RiwayatStatusMedisRawInput[] = [];
  for (const row of params.riwayatRowsDesc) {
    if (normalizeStatusMedisLabel(row.status_medis_baru) === statusLabel) {
      contiguousActiveRows.push(row);
    } else {
      break;
    }
  }
  const latestActiveRow = contiguousActiveRows[0] ?? null;
  const earliestActiveRow =
    contiguousActiveRows[contiguousActiveRows.length - 1] ?? null;
  const latestCatatan =
    contiguousActiveRows.find(
      (r) => typeof r.catatan_status === "string" && r.catatan_status.trim() !== "",
    )?.catatan_status?.trim() ?? null;

  const activeEpisodeManualRow =
    contiguousActiveRows.find((r) => dbDateToYmd(r.tanggal_mulai_efektif) !== null) ??
    null;
  const activeEpisodeManualYmd = dbDateToYmd(
    activeEpisodeManualRow?.tanggal_mulai_efektif,
  );

  // Cari tanggal bersalin valid dari siklus aktif (untuk prefill & fallback prioritas 1)
  const profilTglBersalinRaw = extractTanggalBersalinFromProfilJson(
    params.profilDataAwalNifasMenyusui,
  );
  const validProfilTglBersalinYmd = resolveValidTanggalBersalinForActiveCycle({
    profilTanggalBersalinYmd: profilTglBersalinRaw,
    activeCycle: params.activeCycle,
    todayYmd,
  });

  // Cek juga riwayat Nifas/Menyusui sebelumnya dalam rantai kontigu yang sama
  // (berhenti bila melewati NULL atau Ibu Hamil) yang punya MANUAL_TANGGAL_BERSALIN.
  // Tidak dipotong oleh activeCycle.created_at karena tanggal lahir bayi wajar lebih awal
  // daripada tanggal pencatatan status di Posyandu.
  let priorCycleTglBersalinYmd: string | null = null;
  if (statusLabel === "Ibu Nifas" || statusLabel === "Ibu Menyusui") {
    for (const row of params.riwayatRowsDesc) {
      const st = normalizeStatusMedisLabel(row.status_medis_baru);
      if (st === null || st === "Ibu Hamil") break;
      const tgl = dbDateToYmd(row.tanggal_mulai_efektif);
      if (
        tgl &&
        row.sumber_tanggal_mulai === "MANUAL_TANGGAL_BERSALIN" &&
        tgl <= todayYmd
      ) {
        priorCycleTglBersalinYmd = tgl;
        break;
      }
    }
  }

  // ── Resolusi Prioritas 1 → 2 → 3 ──
  let startYmd: string | null = null;
  let sumberKategori: SumberTanggalKategori = "BELUM_TERCATAT";
  let sumberKode: SumberTanggalKode | null = null;
  let sumberLabel = "Belum tercatat";
  let isEstimasiKlinis = false;
  let hphtPrefill: string | null = null;
  let tglBersalinPrefill: string | null = null;
  let tglBersalinDariSiklus = false;

  if (statusLabel === "Ibu Hamil") {
    const cycleHphtYmd = dbDateToYmd(params.activeCycle?.hpht);
    const kunjunganPertamaYmd = dbDateToYmd(
      params.activeCycle?.tanggal_kunjungan_pertama,
    );
    const usiaAwalMgg = params.activeCycle?.usia_kehamilan_awal;

    if (cycleHphtYmd && cycleHphtYmd <= todayYmd) {
      startYmd = cycleHphtYmd;
      sumberKategori = "KLINIS_MANUAL";
      sumberKode = "MANUAL_HPHT";
      sumberLabel = "HPHT tercatat";
      hphtPrefill = cycleHphtYmd;
    } else if (activeEpisodeManualYmd && activeEpisodeManualYmd <= todayYmd) {
      startYmd = activeEpisodeManualYmd;
      sumberKategori = "KLINIS_MANUAL";
      sumberKode =
        activeEpisodeManualRow?.sumber_tanggal_mulai === "MANUAL_HPHT"
          ? "MANUAL_HPHT"
          : "MANUAL_TANGGAL_MULAI";
      sumberLabel =
        sumberKode === "MANUAL_HPHT" ? "HPHT tercatat" : "Tanggal mulai tercatat";
      hphtPrefill = activeEpisodeManualYmd;
    } else if (
      kunjunganPertamaYmd &&
      typeof usiaAwalMgg === "number" &&
      Number.isFinite(usiaAwalMgg) &&
      usiaAwalMgg >= 0 &&
      usiaAwalMgg <= MAX_USIA_KEHAMILAN_AWAL_MINGGU
    ) {
      const estHpht = addCalendarDays(kunjunganPertamaYmd, -Math.trunc(usiaAwalMgg) * 7);
      if (isValidYmdString(estHpht) && estHpht <= todayYmd) {
        startYmd = estHpht;
        sumberKategori = "KLINIS_MANUAL";
        sumberKode = "DATA_KLINIS_K2";
        sumberLabel = "Estimasi dari skrining K2";
        isEstimasiKlinis = true;
      }
    }
  } else {
    // Ibu Nifas / Ibu Menyusui
    if (activeEpisodeManualYmd && activeEpisodeManualYmd <= todayYmd) {
      startYmd = activeEpisodeManualYmd;
      sumberKategori = "KLINIS_MANUAL";
      sumberKode =
        activeEpisodeManualRow?.sumber_tanggal_mulai === "MANUAL_TANGGAL_MULAI"
          ? "MANUAL_TANGGAL_MULAI"
          : "MANUAL_TANGGAL_BERSALIN";
      sumberLabel =
        sumberKode === "MANUAL_TANGGAL_BERSALIN"
          ? "Tanggal bersalin tercatat"
          : "Tanggal mulai tercatat";
      tglBersalinPrefill = activeEpisodeManualYmd;
    } else if (priorCycleTglBersalinYmd) {
      startYmd = priorCycleTglBersalinYmd;
      sumberKategori = "KLINIS_MANUAL";
      sumberKode = "MANUAL_TANGGAL_BERSALIN";
      sumberLabel = "Tanggal bersalin siklus aktif";
      tglBersalinPrefill = priorCycleTglBersalinYmd;
      tglBersalinDariSiklus = true;
    } else if (validProfilTglBersalinYmd) {
      startYmd = validProfilTglBersalinYmd;
      sumberKategori = "KLINIS_MANUAL";
      sumberKode = "DATA_KLINIS_K2";
      sumberLabel = "Tanggal bersalin dari skrining K2";
      tglBersalinPrefill = validProfilTglBersalinYmd;
      tglBersalinDariSiklus = true;
    }
  }

  // Prioritas 2 — Fallback Administratif: riwayat_status_medis.diperbarui_pada
  if (!startYmd && earliestActiveRow) {
    const recYmd = timestampToJakartaYmd(earliestActiveRow.diperbarui_pada);
    if (recYmd) {
      startYmd = recYmd;
      sumberKategori = "ADMINISTRATIF";
      sumberKode = "REKAM_STATUS";
      sumberLabel = "Tercatat administratif";
    }
  }

  // Prioritas 3 — Tidak Tercatat (Data Lama)
  if (!startYmd) {
    return {
      status_medis: statusLabel,
      is_nonaktif: false,
      label_nonaktif: null,
      sumber_kategori: "BELUM_TERCATAT",
      sumber_kode: null,
      sumber_label: "Belum tercatat",
      is_estimasi_klinis: false,
      tanggal_mulai: null,
      tanggal_mulai_label: "Belum tercatat",
      durasi_hari: null,
      durasi_label: null,
      trimester: null,
      estimasi_selesai: null,
      milestone_asi_eksklusif: null,
      milestone_menyusui_lanjutan: null,
      fase_menyusui: null,
      sisa_atau_lewat_label: null,
      is_melewati_estimasi: false,
      perlu_tinjau: false,
      ringkasan_card: "Tanggal mulai belum tercatat",
      catatan_status: latestCatatan,
      hpht_prefill: hphtPrefill,
      tanggal_bersalin_prefill: tglBersalinPrefill,
      tanggal_bersalin_dari_siklus: tglBersalinDariSiklus,
    };
  }

  // Jika sumber adalah ADMINISTRATIF — tampilkan jujur "Tercatat sejak ..." tanpa mengarang HPL/overdue
  if (sumberKategori === "ADMINISTRATIF") {
    const durasiHari = Math.max(0, diffCalendarDays(startYmd, todayYmd));
    const tanggalLabel = `Tercatat sejak ${formatTanggalPendekId(startYmd)}`;
    const durasiLabel =
      durasiHari === 0 ? "Tercatat hari ini" : `Tercatat ${durasiHari} hr`;
    return {
      status_medis: statusLabel,
      is_nonaktif: false,
      label_nonaktif: null,
      sumber_kategori: "ADMINISTRATIF",
      sumber_kode: "REKAM_STATUS",
      sumber_label: "Tercatat administratif",
      is_estimasi_klinis: false,
      tanggal_mulai: startYmd,
      tanggal_mulai_label: tanggalLabel,
      durasi_hari: durasiHari,
      durasi_label: durasiLabel,
      trimester: null,
      estimasi_selesai: null,
      milestone_asi_eksklusif: null,
      milestone_menyusui_lanjutan: null,
      fase_menyusui: null,
      sisa_atau_lewat_label: null,
      is_melewati_estimasi: false,
      perlu_tinjau: false,
      ringkasan_card: tanggalLabel,
      catatan_status: latestCatatan ?? latestActiveRow?.catatan_status ?? null,
      hpht_prefill: null,
      tanggal_bersalin_prefill: validProfilTglBersalinYmd,
      tanggal_bersalin_dari_siklus: validProfilTglBersalinYmd !== null,
    };
  }

  // ── Prioritas 1 — Estimasi Informatif per Status Medis ──
  const elapsed = Math.max(0, diffCalendarDays(startYmd, todayYmd));
  const prefixEst = isEstimasiKlinis ? "±" : "";

  if (statusLabel === "Ibu Hamil") {
    const hplYmd = addCalendarDays(startYmd, DURASI_HAMIL_HARI);
    const minggu = Math.floor(elapsed / 7);
    const sisaHr = elapsed % 7;
    const trimester = getTrimesterLabel(minggu);
    const isOverdue = elapsed > DURASI_HAMIL_HARI;
    const durasiLabel = isOverdue
      ? minggu >= 41 || sisaHr === 0
        ? `${prefixEst}${minggu} mgg (melewati HPL)`
        : `${prefixEst}${minggu} mgg ${sisaHr} hr (melewati HPL)`
      : `${prefixEst}${formatMingguHari(elapsed)} (${trimester})`;
    const sisaAtauLewatLabel = isOverdue
      ? `Melewati HPL ${formatMingguHari(elapsed - DURASI_HAMIL_HARI)}`
      : `Sisa ${formatMingguHari(DURASI_HAMIL_HARI - elapsed)}`;
    const ringkasanCard = isOverdue
      ? minggu >= 41 || sisaHr === 0
        ? `${prefixEst}${minggu} mgg (melewati HPL)`
        : `${prefixEst}${minggu} mgg ${sisaHr} hr (melewati HPL)`
      : `${prefixEst}${minggu} mgg • Est. ${formatBulanTahunId(hplYmd)}`;

    return {
      status_medis: statusLabel,
      is_nonaktif: false,
      label_nonaktif: null,
      sumber_kategori: "KLINIS_MANUAL",
      sumber_kode: sumberKode,
      sumber_label: sumberLabel,
      is_estimasi_klinis: isEstimasiKlinis,
      tanggal_mulai: startYmd,
      tanggal_mulai_label: isEstimasiKlinis
        ? `Estimasi mulai ${formatTanggalPendekId(startYmd)}`
        : formatTanggalPendekId(startYmd),
      durasi_hari: elapsed,
      durasi_label: durasiLabel,
      trimester,
      estimasi_selesai: hplYmd,
      milestone_asi_eksklusif: null,
      milestone_menyusui_lanjutan: null,
      fase_menyusui: null,
      sisa_atau_lewat_label: sisaAtauLewatLabel,
      is_melewati_estimasi: isOverdue,
      perlu_tinjau: isOverdue,
      ringkasan_card: ringkasanCard,
      catatan_status: latestCatatan,
      hpht_prefill: hphtPrefill,
      tanggal_bersalin_prefill: null,
      tanggal_bersalin_dari_siklus: false,
    };
  }

  if (statusLabel === "Ibu Nifas") {
    const selesaiYmd = addCalendarDays(startYmd, DURASI_NIFAS_HARI);
    const isOverdue = elapsed > DURASI_NIFAS_HARI;
    const hariLabel = elapsed === 0 ? "Hari persalinan" : `Hari ke-${elapsed}`;
    const sisaAtauLewatLabel = isOverdue
      ? `Melewati ${elapsed - DURASI_NIFAS_HARI} hr`
      : `Sisa ${DURASI_NIFAS_HARI - elapsed} hr`;
    const ringkasanCard = isOverdue
      ? `${hariLabel} • Lewat ${elapsed - DURASI_NIFAS_HARI} hr`
      : `${hariLabel} • s.d. ${formatTanggalPendekId(selesaiYmd)}`;

    return {
      status_medis: statusLabel,
      is_nonaktif: false,
      label_nonaktif: null,
      sumber_kategori: "KLINIS_MANUAL",
      sumber_kode: sumberKode,
      sumber_label: sumberLabel,
      is_estimasi_klinis: false,
      tanggal_mulai: startYmd,
      tanggal_mulai_label: formatTanggalPendekId(startYmd),
      durasi_hari: elapsed,
      durasi_label: hariLabel,
      trimester: null,
      estimasi_selesai: selesaiYmd,
      milestone_asi_eksklusif: null,
      milestone_menyusui_lanjutan: null,
      fase_menyusui: null,
      sisa_atau_lewat_label: sisaAtauLewatLabel,
      is_melewati_estimasi: isOverdue,
      perlu_tinjau: isOverdue,
      ringkasan_card: ringkasanCard,
      catatan_status: latestCatatan,
      hpht_prefill: null,
      tanggal_bersalin_prefill: tglBersalinPrefill,
      tanggal_bersalin_dari_siklus: tglBersalinDariSiklus,
    };
  }

  // Ibu Menyusui
  const asi6Ymd = addCalendarMonths(startYmd, ASI_EKSKLUSIF_BULAN);
  const lanjutan24Ymd = addCalendarMonths(startYmd, MENYUSUI_LANJUTAN_BULAN);
  const { bulan, hari } = hitungBulanDanHari(startYmd, todayYmd);
  const isOverdue = todayYmd > lanjutan24Ymd;
  const isAsiEksklusif = todayYmd < asi6Ymd;

  const faseMenyusui: "ASI Eksklusif" | "Menyusui Lanjutan" | "Melewati 24 bulan" =
    isOverdue
      ? "Melewati 24 bulan"
      : isAsiEksklusif
        ? "ASI Eksklusif"
        : "Menyusui Lanjutan";

  const durasiLabel =
    bulan === 0
      ? `${elapsed} hr`
      : hari > 0
        ? `${bulan} bln ${hari} hr`
        : `${bulan} bln`;

  const sisaAtauLewatLabel = isOverdue
    ? `Melewati batas 24 bln (${formatBulanTahunId(lanjutan24Ymd)})`
    : isAsiEksklusif
      ? `ASI Eks. s.d. ${formatTanggalPendekId(asi6Ymd)}`
      : `Lanjutan s.d. ${formatTanggalPendekId(lanjutan24Ymd)}`;

  const ringkasanCard = isOverdue
    ? `${bulan} bln (> 24 bln)`
    : isAsiEksklusif
      ? bulan === 0
        ? `${elapsed} hr • ASI Eks. s.d. ${formatBulanTahunId(asi6Ymd)}`
        : `${bulan} bln • ASI Eks. s.d. ${formatBulanTahunId(asi6Ymd)}`
      : `${bulan} bln • Lanjutan s.d. ${formatBulanTahunId(lanjutan24Ymd)}`;

  return {
    status_medis: statusLabel,
    is_nonaktif: false,
    label_nonaktif: null,
    sumber_kategori: "KLINIS_MANUAL",
    sumber_kode: sumberKode,
    sumber_label: sumberLabel,
    is_estimasi_klinis: false,
    tanggal_mulai: startYmd,
    tanggal_mulai_label: formatTanggalPendekId(startYmd),
    durasi_hari: elapsed,
    durasi_label: durasiLabel,
    trimester: null,
    estimasi_selesai: lanjutan24Ymd,
    milestone_asi_eksklusif: asi6Ymd,
    milestone_menyusui_lanjutan: lanjutan24Ymd,
    fase_menyusui: faseMenyusui,
    sisa_atau_lewat_label: sisaAtauLewatLabel,
    is_melewati_estimasi: isOverdue,
    perlu_tinjau: isOverdue,
    ringkasan_card: ringkasanCard,
    catatan_status: latestCatatan,
    hpht_prefill: null,
    tanggal_bersalin_prefill: tglBersalinPrefill,
    tanggal_bersalin_dari_siklus: tglBersalinDariSiklus,
  };
}

// ─── Pengayaan Durasi Episode pada Riwayat Status Medis ───────────────────────

/**
 * Menerima baris riwayat_status_medis terurut terbaru → terlama (DESC),
 * menghitung `berakhir_pada`, `durasi_hari`, `durasi_label`, dan `masih_berlangsung`,
 * serta mengembalikan urutan terbaru → terlama (DESC).
 */
export function enrichRiwayatStatusMedisEpisodes(params: {
  rowsDesc: readonly RiwayatStatusMedisRawInput[];
  statusKeaktifanWarga: string;
  tanggalMeninggal?: Date | string | null;
  isLansia?: boolean;
  todayYmd?: string;
}): EnrichedRiwayatStatusMedisItem[] {
  const todayYmd = params.todayYmd ?? getTodayJakartaYmd();
  const tglMeninggalYmd = timestampToJakartaYmd(params.tanggalMeninggal);
  const isNonaktif =
    params.statusKeaktifanWarga === "Pindah" ||
    params.statusKeaktifanWarga === "Meninggal" ||
    Boolean(params.isLansia);

  // Urutkan kronologis terlama → terbaru (ASC) untuk merangkai awal/akhir tiap episode
  const rowsAsc = [...params.rowsDesc].sort((a, b) => {
    const tA = new Date(a.diperbarui_pada).getTime();
    const tB = new Date(b.diperbarui_pada).getTime();
    if (tA !== tB) return tA - tB;
    return a.id - b.id;
  });

  const resolvedAsc: EnrichedRiwayatStatusMedisItem[] = [];
  const episodeStartByIndex: string[] = [];

  for (let i = 0; i < rowsAsc.length; i++) {
    const row = rowsAsc[i]!;
    const nextRow = i + 1 < rowsAsc.length ? rowsAsc[i + 1]! : null;

    const statusLama = normalizeStatusMedisLabel(row.status_medis_lama);
    const statusBaru = normalizeStatusMedisLabel(row.status_medis_baru);
    const rowTimestampYmd =
      timestampToJakartaYmd(row.diperbarui_pada) ?? todayYmd;
    const explicitStartYmd = dbDateToYmd(row.tanggal_mulai_efektif);
    const estimasiSelesaiYmd = dbDateToYmd(row.estimasi_selesai);
    const startYmd = explicitStartYmd ?? rowTimestampYmd;
    episodeStartByIndex.push(startYmd);

    let berakhirPada: string | null = null;
    let durasiHari: number | null = null;
    let durasiLabel: string | null = null;
    let masihBerlangsung = false;

    if (statusBaru === null) {
      // Baris penutup (mis. Ibu Nifas -> None atau penutup Meninggal)
      berakhirPada = rowTimestampYmd;
      if (i > 0 && statusLama !== null) {
        const prevEnriched = resolvedAsc[i - 1]!;
        if (prevEnriched.durasi_hari !== null && prevEnriched.status_medis_baru === statusLama) {
          const prevFormatted = formatDurasiEpisodeLabel(
            statusLama,
            episodeStartByIndex[i - 1]!,
            rowTimestampYmd,
          );
          durasiHari = prevFormatted.durasiHari;
          durasiLabel =
            row.sumber_tanggal_mulai === "PENUTUP_MENINGGAL"
              ? `Ditutup • ${prevFormatted.label}`
              : `Status sebelumnya ${prevFormatted.label}`;
        }
      }
    } else if (nextRow) {
      const nextTimestampYmd =
        timestampToJakartaYmd(nextRow.diperbarui_pada) ?? todayYmd;
      const nextExplicitStartYmd = dbDateToYmd(nextRow.tanggal_mulai_efektif);
      const nextStatusBaru = normalizeStatusMedisLabel(nextRow.status_medis_baru);

      // Bila berpindah dari Ibu Hamil -> Ibu Nifas/Menyusui dan tanggal bersalin valid
      // berada di antara awal kehamilan & pencatatan transisi, pakai tanggal bersalin sebagai akhir kehamilan.
      const isBirthEndingPregnancy =
        statusBaru === "Ibu Hamil" &&
        (nextStatusBaru === "Ibu Nifas" || nextStatusBaru === "Ibu Menyusui") &&
        nextExplicitStartYmd !== null &&
        nextRow.sumber_tanggal_mulai === "MANUAL_TANGGAL_BERSALIN" &&
        nextExplicitStartYmd >= startYmd &&
        nextExplicitStartYmd <= nextTimestampYmd;

      const endYmd = isBirthEndingPregnancy
        ? nextExplicitStartYmd!
        : nextTimestampYmd;

      berakhirPada = endYmd;
      const { durasiHari: dHari, label } = formatDurasiEpisodeLabel(
        statusBaru,
        startYmd,
        endYmd,
      );
      durasiHari = dHari;
      durasiLabel = `Berlangsung ${label}`;
    } else if (tglMeninggalYmd) {
      // Data meninggal lama tanpa baris penutup: kunci akhir episode di tanggal_meninggal
      berakhirPada = tglMeninggalYmd;
      const { durasiHari: dHari, label } = formatDurasiEpisodeLabel(
        statusBaru,
        startYmd,
        tglMeninggalYmd,
      );
      durasiHari = dHari;
      durasiLabel = `Berlangsung ${label} (s.d. meninggal)`;
      masihBerlangsung = false;
    } else if (isNonaktif) {
      const { durasiHari: dHari } = formatDurasiEpisodeLabel(
        statusBaru,
        startYmd,
        todayYmd,
      );
      durasiHari = dHari;
      durasiLabel =
        params.statusKeaktifanWarga === "Pindah"
          ? "Non-aktif (Pindah)"
          : "Non-aktif (Usia Lansia)";
      masihBerlangsung = false;
    } else {
      const { durasiHari: dHari, label } = formatDurasiEpisodeLabel(
        statusBaru,
        startYmd,
        todayYmd,
      );
      durasiHari = dHari;
      durasiLabel =
        dHari === 0 ? "Masih berlangsung" : `Masih berlangsung (${label})`;
      masihBerlangsung = true;
    }

    resolvedAsc.push({
      id: row.id,
      warga_id: row.warga_id,
      status_medis_lama: statusLama,
      status_medis_baru: statusBaru,
      diubah_oleh_modul: row.diubah_oleh_modul,
      nama_aktor_snapshot: row.nama_aktor_snapshot,
      diperbarui_pada:
        row.diperbarui_pada instanceof Date
          ? row.diperbarui_pada.toISOString()
          : String(row.diperbarui_pada),
      tanggal_mulai_efektif: explicitStartYmd,
      estimasi_selesai: estimasiSelesaiYmd,
      sumber_tanggal_mulai: row.sumber_tanggal_mulai ?? null,
      catatan_status: row.catatan_status ?? null,
      berakhir_pada: berakhirPada,
      durasi_hari: durasiHari,
      durasi_label: durasiLabel,
      masih_berlangsung: masihBerlangsung,
    });
  }

  return resolvedAsc.reverse();
}
