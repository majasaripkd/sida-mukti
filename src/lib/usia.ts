import { isStatusMedis, type SasaranIndividu, type StatusUsia } from "@/lib/skrining";
import {
  DEFAULT_ATURAN_STATUS_USIA,
  getAmbangUsia,
  getAturanMap,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";

/**
 * Canonical Calendar Rule — Single Source of Truth
 *
 * Mengimplementasikan §1.6.1 dari 02.md secara identik untuk seluruh layer:
 *   - Node.js / backend
 *   - snapshot
 *   - validasi eligibility
 *
 * Timezone canonical: Asia/Jakarta (WIB / UTC+7) — §17.1
 *
 * ATURAN POKOK (§1.6.1):
 *   1. Reference date selalu pada timezone Asia/Jakarta, kecuali warga
 *      berstatus Meninggal → gunakan tanggal_meninggal sebagai freeze date.
 *   2. Apabila tanggal kalender target tidak tersedia pada bulan/tahun tujuan,
 *      normalisasi ke hari terakhir bulan tersebut.
 *   3. tanggal_lahir = 29 Feb → anniversary pada tahun bukan kabisat = 28 Feb.
 *   4. usia: tahun penuh; bertambah saat refDate ≥ anniversary canonical.
 *   5. usia_bulan: total bulan penuh; bertambah saat refDate ≥ anniversary
 *      canonical setelah penambahan bulan dari tanggal_lahir.
 *   6. updated_at DILARANG digunakan sebagai sumber waktu kalkulasi usia.
 */

/** Zona waktu resmi aplikasi (§17.1). */
export const TIMEZONE_CANONICAL = "Asia/Jakarta";

/**
 * Mengembalikan jumlah hari dalam sebulan pada tahun tertentu.
 * @param year  Tahun (misalnya 2024)
 * @param month Bulan 1-indexed (1 = Januari)
 */
function daysInMonth(year: number, month: number): number {
  // Dengan menyetel tanggal ke 0 bulan berikutnya, JS mengembalikan hari
  // terakhir bulan yang diminta.
  return new Date(year, month, 0).getDate();
}

/**
 * Apakah tahun tertentu merupakan tahun kabisat (leap year).
 */
function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Mendapatkan komponen tanggal kalender { year, month (1-indexed), day } dari objek Date
 * pada zona waktu canonical (Asia/Jakarta / WIB) (§17.1).
 *
 * @param date Objek Date yang akan dikonversi.
 * @returns Objek { year, month (1-indexed), day } dalam zona waktu Asia/Jakarta.
 */
export function getCalendarDateInJakarta(date: Date): {
  year: number;
  month: number;
  day: number;
} {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);

  const get = (type: string) =>
    parseInt(parts.find((p) => p.type === type)!.value, 10);

  return { year: get("year"), month: get("month"), day: get("day") };
}

/**
 * Mendapatkan tanggal kalender saat ini pada timezone Asia/Jakarta
 * sebagai objek { year, month (1-indexed), day }.
 */
function todayInJakarta(): { year: number; month: number; day: number } {
  return getCalendarDateInJakarta(new Date());
}

/**
 * Reference Date — §1.6.1
 *
 * - Jika warga berstatus Meninggal → kembalikan tanggal_meninggal sebagai
 *   freeze date (pengunci usia).
 * - Jika tidak → kembalikan tanggal kalender hari ini pada Asia/Jakarta.
 *
 * DILARANG menggunakan updated_at sebagai reference date (§1.19).
 *
 * @param tanggalMeninggal Nilai dari kolom tanggal_meninggal; null/undefined
 *                         jika warga tidak berstatus Meninggal.
 * @returns Objek { year, month (1-indexed), day } sebagai reference date.
 */
export function getRefDate(
  tanggalMeninggal?: Date | null,
): { year: number; month: number; day: number } {
  if (tanggalMeninggal != null) {
    // Gunakan tanggal_meninggal sebagai freeze reference.
    // Timestamp disimpan di database sebagai UTC; konversikan ke Asia/Jakarta
    // untuk mendapatkan tanggal kalender yang benar.
    return getCalendarDateInJakarta(tanggalMeninggal);
  }

  return todayInJakarta();
}

/**
 * Canonical Anniversary — §1.6.1
 *
 * Menghitung tanggal anniversary canonical saat menambahkan sejumlah tahun
 * atau bulan dari tanggal_lahir ke bulan/tahun tujuan.
 *
 * Aturan normalisasi:
 *   - Jika tanggal lahir = 29 Feb dan tahun tujuan bukan kabisat → 28 Feb.
 *   - Jika hari melebihi hari terakhir bulan tujuan → normalisasi ke hari
 *     terakhir bulan tersebut.
 *
 * @param birthDay   Hari lahir (1-indexed)
 * @param birthMonth Bulan lahir (1-indexed)
 * @param birthYear  Tahun lahir
 * @param targetYear  Tahun tujuan anniversary
 * @param targetMonth Bulan tujuan anniversary (1-indexed)
 * @returns Objek { year, month, day } tanggal anniversary canonical.
 */
export function canonicalAnniversary(
  birthDay: number,
  birthMonth: number,
  birthYear: number,
  targetYear: number,
  targetMonth: number,
): { year: number; month: number; day: number } {
  // Kasus khusus 29 Februari (§1.6.1 contoh pertama)
  const isBirthFeb29 = birthMonth === 2 && birthDay === 29;

  let day = birthDay;

  if (isBirthFeb29 && !isLeapYear(targetYear)) {
    // Normalisasi ke 28 Februari pada tahun non-kabisat.
    day = 28;
  } else {
    // Normalisasi ke hari terakhir bulan tujuan apabila hari lahir
    // melebihi jumlah hari bulan tersebut (§1.6.1 contoh kedua).
    const maxDay = daysInMonth(targetYear, targetMonth);
    if (day > maxDay) {
      day = maxDay;
    }
  }

  return { year: targetYear, month: targetMonth, day };
}

/**
 * Membandingkan dua tanggal sebagai { year, month, day }.
 * Mengembalikan true jika a >= b.
 */
function dateGte(
  a: { year: number; month: number; day: number },
  b: { year: number; month: number; day: number },
): boolean {
  if (a.year !== b.year) return a.year > b.year;
  if (a.month !== b.month) return a.month > b.month;
  return a.day >= b.day;
}

/**
 * Hitung Usia (tahun penuh) — §1.6
 *
 * Tahun penuh dianggap telah terlewati apabila refDate telah mencapai atau
 * melewati tanggal anniversary canonical pada tahun tersebut.
 *
 * @param tanggalLahir Tanggal lahir (kolom DATE dari database)
 * @param refDate      Reference date dari getRefDate()
 * @returns Usia dalam tahun penuh (non-negatif).
 */
export function hitungUsia(
  tanggalLahir: Date,
  refDate: { year: number; month: number; day: number },
): number {
  const { year: birthYear, month: birthMonth, day: birthDay } =
    getCalendarDateInJakarta(tanggalLahir);

  let usia = refDate.year - birthYear;

  // Kurangi satu apabila anniversary canonical tahun ini belum tercapai.
  const anniversary = canonicalAnniversary(
    birthDay,
    birthMonth,
    birthYear,
    refDate.year,
    birthMonth,
  );

  if (!dateGte(refDate, anniversary)) {
    usia -= 1;
  }

  return Math.max(0, usia);
}

/**
 * Hitung Usia Bulan (total bulan penuh) — §1.7
 *
 * Satu bulan penuh dianggap telah terlewati apabila refDate telah mencapai
 * atau melewati tanggal anniversary canonical setelah penambahan bulan dari
 * tanggal_lahir.
 *
 * Algoritma (§1.6.1):
 *   1. Hitung jumlah bulan kandidat berdasarkan selisih tahun dan bulan.
 *   2. Tentukan anniversary canonical untuk bulan kandidat tersebut.
 *   3. Jika refDate belum mencapai anniversary → kurangi satu bulan.
 *
 * @param tanggalLahir Tanggal lahir (kolom DATE dari database)
 * @param refDate      Reference date dari getRefDate()
 * @returns Total bulan penuh (non-negatif).
 */
export function hitungUsiaBulan(
  tanggalLahir: Date,
  refDate: { year: number; month: number; day: number },
): number {
  const { year: birthYear, month: birthMonth, day: birthDay } =
    getCalendarDateInJakarta(tanggalLahir);

  // Jumlah bulan kandidat: selisih tahun × 12 + selisih bulan
  let candidateMonths =
    (refDate.year - birthYear) * 12 + (refDate.month - birthMonth);

  // Tentukan anniversary canonical untuk bulan kandidat
  const totalMonthsFromBirth = birthMonth - 1 + candidateMonths;
  const anniversaryYear = birthYear + Math.floor(totalMonthsFromBirth / 12);
  const anniversaryMonth = (totalMonthsFromBirth % 12) + 1;

  const anniversary = canonicalAnniversary(
    birthDay,
    birthMonth,
    birthYear,
    anniversaryYear,
    anniversaryMonth,
  );

  // Jika refDate belum mencapai anniversary canonical → kurangi satu bulan
  if (!dateGte(refDate, anniversary)) {
    candidateMonths -= 1;
  }

  return Math.max(0, candidateMonths);
}

/**
 * Status Usia — §1.16
 *
 * Ditetapkan berdasarkan usia_bulan (untuk Bayi/Balita/Apras)
 * dan usia dalam tahun (untuk kategori lain).
 *
 * Rentang default canonical (jika parameter `aturan` tidak diberikan):
 *   Bayi   : 0–11 bulan
 *   Balita : 12–59 bulan
 *   Apras  : 60–71 bulan
 *   Anak   : 6–9 tahun (usia_bulan ≥ 72, usia ≤ 9)
 *   Remaja : 10–17 tahun
 *   Dewasa : 18–59 tahun
 *   Lansia : 60 tahun ke atas
 */
export function hitungStatusUsia(
  usiaBulan: number,
  usia: number,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): StatusUsia {
  const map = getAturanMap(aturan ?? DEFAULT_ATURAN_STATUS_USIA);

  const bayiMax = map.Bayi.batas_atas ?? 11;
  const balitaMax = map.Balita.batas_atas ?? 59;
  const aprasMax = map.Apras.batas_atas ?? 71;
  const anakMax = map.Anak.batas_atas ?? 9;
  const remajaMax = map.Remaja.batas_atas ?? 17;
  const dewasaMax = map.Dewasa.batas_atas ?? 59;

  if (usiaBulan <= bayiMax) return "Bayi";
  if (usiaBulan <= balitaMax) return "Balita";
  if (usiaBulan <= aprasMax) return "Apras";
  if (usia <= anakMax) return "Anak";
  if (usia <= remajaMax) return "Remaja";
  if (usia <= dewasaMax) return "Dewasa";
  return "Lansia";
}

/**
 * Hitung Sasaran Individu Efektif — §1.16
 *
 * Basis: Status Usia dari usia_bulan / usia.
 *
 * Override oleh Status Medis — §1.16, §1.17:
 *   - Hanya berlaku jika jenisKelamin === 'Perempuan' DAN usia < 60.
 *   - Jika usia ≥ 60, status_medis tersimpan TIDAK digunakan untuk override;
 *     sasaran_individu efektif mengikuti Status Usia (§1.17, §1.18).
 *   - Status medis yang dapat melakukan override:
 *       'Ibu Hamil', 'Ibu Nifas', 'Ibu Menyusui'
 *
 * @param usiaBulan    Total bulan penuh dari hitungUsiaBulan()
 * @param usia         Tahun penuh dari hitungUsia()
 * @param statusMedis  Nilai enum status_medis (DB label), atau null
 * @param jenisKelamin Nilai enum jenis_kelamin (DB label): 'Laki-laki'|'Perempuan'
 * @param aturan       Aturan rentang usia aktif (opsional; default aturan canonical)
 * @returns String sasaran_individu efektif (tidak pernah null/undefined)
 */
export function hitungSasaranIndividu(
  usiaBulan: number,
  usia: number,
  statusMedis: string | null | undefined,
  jenisKelamin: string,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): SasaranIndividu {
  const statusUsia = hitungStatusUsia(usiaBulan, usia, aturan);

  const normalizedJenisKelamin =
    jenisKelamin === "PEREMPUAN" || jenisKelamin === "Perempuan"
      ? "Perempuan"
      : "Laki-laki";

  const normalizedStatusMedis =
    statusMedis === "IBU_HAMIL"
      ? "Ibu Hamil"
      : statusMedis === "IBU_NIFAS"
        ? "Ibu Nifas"
        : statusMedis === "IBU_MENYUSUI"
          ? "Ibu Menyusui"
          : statusMedis;

  // Override Status Medis hanya valid untuk:
  //   - Jenis kelamin Perempuan
  //   - Usia >= ambang.statusMedisMinTahun (default 10) dan <= ambang.statusMedisMaxTahun (default 59 / < Lansia)
  //   - status_medis bukan null
  const ambang = getAmbangUsia(aturan);
  const overrideable =
    normalizedStatusMedis != null &&
    normalizedJenisKelamin === "Perempuan" &&
    usia >= ambang.statusMedisMinTahun &&
    usia <= ambang.statusMedisMaxTahun;

  if (overrideable && isStatusMedis(normalizedStatusMedis)) {
    // Nilai statusMedis adalah DB label sesuai @map() di schema:
    // 'Ibu Hamil', 'Ibu Nifas', 'Ibu Menyusui'
    return normalizedStatusMedis;
  }

  return statusUsia;
}

/**
 * Hasil kalkulasi lengkap satu warga — siap untuk disisipkan ke response API.
 */
export interface DerivedWargaAttributes {
  usia: number;
  usia_bulan: number;
  sasaran_individu: SasaranIndividu;
}

/**
 * Menghitung sekaligus usia, usia_bulan, dan sasaran_individu untuk satu warga.
 *
 * @param tanggalLahir         Kolom DATE dari master_warga
 * @param tanggalMeninggal     Kolom tanggal_meninggal (null jika bukan Meninggal)
 * @param statusMedis          Kolom status_medis (null jika tidak ada)
 * @param jenisKelamin         Kolom jenis_kelamin (DB label)
 */
export function hitungDerivedWarga(
  tanggalLahir: Date,
  tanggalMeninggal: Date | null | undefined,
  statusMedis: string | null | undefined,
  jenisKelamin: string,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): DerivedWargaAttributes {
  const refDate = getRefDate(tanggalMeninggal);
  const usia = hitungUsia(tanggalLahir, refDate);
  const usia_bulan = hitungUsiaBulan(tanggalLahir, refDate);
  const sasaran_individu = hitungSasaranIndividu(
    usia_bulan,
    usia,
    statusMedis,
    jenisKelamin,
    aturan,
  );

  return { usia, usia_bulan, sasaran_individu };
}
