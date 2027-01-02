/**
 * NIK Sementara Generator — §1.2
 *
 * Format: [Kode Khusus 2-digit] + [Tanggal Lahir Bayi DDMMYY 6-digit] + [Angka Urut 8-digit]
 *
 * Ketentuan:
 *   - Prefix "99" (di luar rentang kode wilayah Dukcapil).
 *   - DD: tanggal lahir normal untuk laki-laki; tanggal + 40 untuk perempuan.
 *   - DD max: 31 (laki-laki), 71 (perempuan).
 *   - MMYY: bulan dan 2 digit terakhir tahun.
 *   - Angka urut 8 digit dari global sequence "nik_sementara_seq".
 *     Scope: GLOBAL — tidak di-reset per tanggal/RW/jenis kelamin (§1.2).
 *   - Seluruh proses wajib berada dalam Atomic Transaction PostgreSQL.
 *   - Race condition dicegah via SELECT nextval() dalam transaksi yang sama.
 *   - Jika sequence habis (nextval > 99999999), tolak dengan error eksplisit.
 *
 * Contoh (§1.2):
 *   Bayi laki-laki, lahir 15 Agustus 2026 → 99 + 150826 + 00000001
 *   Bayi perempuan, lahir 15 Agustus 2026 → 99 + 550826 + 00000002 (DD = 15+40 = 55)
 */

import { PrismaClient } from "@prisma/client";
import { getCalendarDateInJakarta } from "@/lib/usia";

/** Kode khusus prefix NIK Sementara (§1.2). */
const NIK_SEMENTARA_PREFIX = "99";

/** Nilai DD maksimum setelah penambahan +40 untuk perempuan (§1.2). */
const DD_MAX_LAKI = 31;
const DD_MAX_PEREMPUAN = 71;

/**
 * Apakah NIK yang diberikan merupakan NIK Sementara.
 * Digunakan oleh validator Zod frontend maupun backend untuk
 * mengecualikan pemeriksaan kode wilayah standar Dukcapil (§1.2).
 */
export function isNikSementara(nik: string): boolean {
  return nik.startsWith(NIK_SEMENTARA_PREFIX);
}

/**
 * Memvalidasi bahwa tanggal lahir adalah tanggal kalender yang valid (§1.2).
 * Harus sesuai jumlah hari pada bulan dan tahun kelahiran.
 *
 * @throws Error jika tanggal tidak valid.
 */
function assertTanggalLahirValid(tanggalLahir: Date): void {
  const { year, month, day } = getCalendarDateInJakarta(tanggalLahir);

  const maxDay = new Date(year, month, 0).getDate();
  if (day < 1 || day > maxDay) {
    throw new Error(
      `Tanggal lahir tidak valid: ${day}/${month}/${year} — ` +
      `bulan ini hanya memiliki ${maxDay} hari.`,
    );
  }
}

/**
 * Membangun komponen DDMMYY dari tanggal lahir sesuai jenis kelamin (§1.2).
 *
 * @throws Error jika nilai DD melebihi batas maksimum.
 */
function buildDdmmyy(tanggalLahir: Date, jenisKelamin: "Laki-laki" | "Perempuan"): string {
  const { year: fullYear, month, day } = getCalendarDateInJakarta(tanggalLahir);
  const year = fullYear % 100; // 2 digit terakhir

  let dd = day;
  if (jenisKelamin === "Perempuan") {
    dd = day + 40;
  }

  // Validasi batas DD (§1.2)
  const ddMax = jenisKelamin === "Perempuan" ? DD_MAX_PEREMPUAN : DD_MAX_LAKI;
  if (dd > ddMax) {
    throw new Error(
      `Nilai DD NIK Sementara melebihi batas maksimum: ` +
      `DD=${dd}, maksimum=${ddMax} untuk ${jenisKelamin}.`,
    );
  }

  const ddStr = String(dd).padStart(2, "0");
  const mmStr = String(month).padStart(2, "0");
  const yyStr = String(year).padStart(2, "0");

  return `${ddStr}${mmStr}${yyStr}`;
}

/**
 * Generates NIK Sementara dalam Atomic Transaction PostgreSQL.
 *
 * Menggunakan SELECT nextval('nik_sementara_seq') untuk mendapatkan angka
 * urut yang unik secara global dan bebas race condition (§1.2).
 *
 * @param tanggalLahir Tanggal lahir bayi (DATE).
 * @param jenisKelamin Jenis kelamin bayi.
 * @param tx           Prisma Transaction Client — WAJIB dipanggil dari dalam
 *                     transaksi yang sama dengan INSERT master_warga.
 * @returns NIK Sementara 16 digit.
 * @throws Error jika sequence habis atau tanggal tidak valid.
 */
const ensuredSequenceDbs = new WeakSet<object>();

export async function generateNikSementara(
  tanggalLahir: Date,
  jenisKelamin: "Laki-laki" | "Perempuan",
  tx: Parameters<Parameters<PrismaClient["$transaction"]>[0]>[0],
): Promise<string> {
  // Validasi tanggal lahir (§1.2)
  assertTanggalLahirValid(tanggalLahir);

  // Guard DDL runtime: periksa eksistensi sequence terlebih dahulu agar tidak
  // mengeksekusi DDL CREATE SEQUENCE berulang kali pada setiap pendaftaran.
  if (!ensuredSequenceDbs.has(tx)) {
    const seqCheck = await tx.$queryRaw<Array<{ exists: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind = 'S' AND c.relname = 'nik_sementara_seq'
      ) AS exists
    `;
    if (!seqCheck[0]?.exists) {
      await tx.$executeRawUnsafe(`
        CREATE SEQUENCE IF NOT EXISTS "nik_sementara_seq"
          START WITH 1
          INCREMENT BY 1
          MINVALUE 1
          MAXVALUE 99999999
          NO CYCLE;
      `);
    }
    ensuredSequenceDbs.add(tx);
  }

  // Ambil angka urut dari sequence dalam transaksi yang sama (§1.2)
  const result = await tx.$queryRaw<[{ nextval: bigint }]>`
    SELECT nextval('nik_sementara_seq') AS nextval
  `;

  const seqValue = Number(result[0].nextval);

  // Tolak jika sequence habis (§1.2)
  if (seqValue > 99_999_999) {
    throw new Error(
      "Batas maksimum NIK Sementara telah tercapai. " +
      "Sistem tidak dapat membuat NIK Sementara baru.",
    );
  }

  const ddmmyy = buildDdmmyy(tanggalLahir, jenisKelamin);
  const angkaUrut = String(seqValue).padStart(8, "0");

  return `${NIK_SEMENTARA_PREFIX}${ddmmyy}${angkaUrut}`;
}
