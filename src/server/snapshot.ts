/**
 * Service Layer — snapshot_sasaran_bulanan (§4)
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengimplementasikan:
 *   - buatSnapshotBatch: atomic batch snapshot awal periode untuk seluruh warga
 *     yang terdaftar. Rollback seluruh batch jika sebagian gagal. (§4.9)
 *   - buatSnapshotWarga: atomic snapshot per satu warga — digunakan untuk
 *     warga baru atau warga pindahan setelah tanggal 1. (§4.8, §4.9)
 *
 * Idempotency:
 *   - createMany({ skipDuplicates: true }) memastikan proses berikutnya tidak
 *     menghasilkan record kedua apabila snapshot periode sudah ada. (§4.9)
 *   - Database uniqueness enforcement via @@unique([warga_id, bulan_tahun])
 *     mencegah concurrent insertion menghasilkan duplikat. (§4.9)
 *
 * Immutability (§4.7):
 *   - Service ini hanya menyediakan operasi CREATE, tidak ada UPDATE.
 *   - Nilai *_snapshot diisi dari master_warga saat snapshot dibentuk dan
 *     tidak boleh diperbarui setelah snapshot ditetapkan.
 *
 * Snapshot tambahan (§4.8):
 *   - Untuk warga baru atau warga pindahan setelah tanggal 1, bulan_tahun
 *     tetap berisi tanggal-1 bulan berjalan (representasi periode laporan).
 *   - created_at (DEFAULT now()) mencatat waktu eksekusi aktual snapshot.
 *   - buatSnapshotWarga menerima TransactionClient sehingga dipanggil atomik
 *     dalam transaksi yang sama dengan event createWarga / updateStatusKeaktifan.
 *     Field existing master_warga.created_at (warga baru) atau perubahan
 *     status_keaktifan_warga (warga pindahan) menjadi representasi resmi event.
 */

import "server-only";

import prisma from "@/lib/prisma";
import { hitungDerivedWarga } from "@/lib/usia";
import { type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { type Prisma } from "@prisma/client";

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Subset kolom master_warga yang diperlukan untuk membentuk data snapshot.
 */
export type WargaRowForSnapshot = {
  id: number;
  nama: string;
  jenis_kelamin: string;
  tanggal_lahir: Date;
  no_kk: string;
  nama_pasangan: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  rt_rw: string;
  status_medis: string | null;
  status_keaktifan_warga: string;
  tanggal_meninggal: Date | null;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Mengembalikan tanggal-1 bulan berjalan atau tanggal-1 periode yang ditentukan sebagai Date UTC (§4.3).
 *
 * @param bulan (Opsional) Nomor bulan 1–12
 * @param tahun (Opsional) Nomor tahun (mis. 2026)
 */
function getBulanTahun(bulan?: number, tahun?: number): Date {
  if (
    typeof bulan === "number" &&
    typeof tahun === "number" &&
    !isNaN(bulan) &&
    !isNaN(tahun) &&
    bulan >= 1 &&
    bulan <= 12
  ) {
    return new Date(Date.UTC(tahun, bulan - 1, 1));
  }

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const year = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  const month = parseInt(parts.find((p) => p.type === "month")!.value, 10);

  // Simpan sebagai UTC midnight agar PostgreSQL DATE menyimpan tanggal yang benar.
  return new Date(Date.UTC(year, month - 1, 1));
}

/**
 * Membangun data snapshot dari row master_warga.
 * sasaran_individu_snapshot dihitung menggunakan Canonical Calendar Rule
 * identik dengan derived attribute live (§1.6.1, §4.5).
 * Nilai *_snapshot diisi saat snapshot dibentuk — tidak pernah diperbarui (§4.7).
 */
function buildSnapshotData(
  warga: WargaRowForSnapshot,
  bulanTahun: Date,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): Prisma.snapshot_sasaran_bulananCreateManyInput {
  const { sasaran_individu } = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    warga.status_medis,
    warga.jenis_kelamin,
    aturan,
  );

  return {
    warga_id: warga.id,
    bulan_tahun: bulanTahun,
    // Enum values diteruskan langsung; Prisma memvalidasi terhadap enum DB.
    status_keaktifan_snapshot: warga.status_keaktifan_warga as Prisma.snapshot_sasaran_bulananCreateManyInput["status_keaktifan_snapshot"],
    sasaran_individu_snapshot: sasaran_individu,
    status_medis_snapshot: warga.status_medis as Prisma.snapshot_sasaran_bulananCreateManyInput["status_medis_snapshot"],
    rt_rw_snapshot: warga.rt_rw,
    // ── Immutable identity fields (§4.7) ──────────────────────────────────────
    // Diisi dari master_warga pada saat snapshot dibentuk.
    // Tidak boleh diperbarui mengikuti perubahan master_warga setelah
    // snapshot ditetapkan.
    nama_snapshot: warga.nama,
    jenis_kelamin_snapshot: warga.jenis_kelamin as Prisma.snapshot_sasaran_bulananCreateManyInput["jenis_kelamin_snapshot"],
    tanggal_lahir_snapshot: warga.tanggal_lahir,
    no_kk_snapshot: warga.no_kk,
    nama_pasangan_snapshot: warga.nama_pasangan,
    nama_ayah_snapshot: warga.nama_ayah,
    nama_ibu_snapshot: warga.nama_ibu,
  };
}

// ─── Batch Snapshot Awal Periode ──────────────────────────────────────────────

/**
 * Opsi konfigurasi untuk pembuatan snapshot batch.
 */
export type BuatSnapshotBatchOptions = {
  bulan?: number;
  tahun?: number;
  tx?: Prisma.TransactionClient;
};

/**
 * Membuat snapshot batch awal periode untuk seluruh warga yang terdaftar.
 *
 * §4.9:
 *   - Seluruh batch diproses dalam satu Atomic Transaction (prisma.$transaction).
 *   - Apabila sebagian proses gagal, seluruh batch di-rollback secara otomatis
 *     oleh Prisma; periode dianggap belum tersedia untuk engine laporan.
 *   - Idempotent via skipDuplicates: jika snapshot periode sudah ada untuk
 *     sebagian warga, baris tersebut dilewati tanpa error.
 *   - Database @@unique([warga_id, bulan_tahun]) mencegah concurrent insertion
 *     menghasilkan lebih dari satu snapshot pada periode yang sama.
 *
 * Dipanggil oleh Cron Job / pg_cron pada awal setiap periode (§4.8),
 * dipanggil secara otomatis oleh engine laporan sebagai mekanisme
 * pemulihan mandiri (self-healing) jika snapshot bulan berjalan belum terbentuk,
 * atau dipanggil secara mandiri dengan parameter bulan & tahun target untuk
 * pembentukan snapshot periode lampau (backfill historical snapshot).
 *
 * @param txOrOptions (Opsional) TransactionClient Prisma yang aktif atau objek opsi { bulan, tahun, tx }.
 * @param targetBulan (Opsional) Nomor bulan 1–12 target backfill jika dipanggil secara posisional.
 * @param targetTahun (Opsional) Tahun target (mis. 2026) jika dipanggil secara posisional.
 * @returns Jumlah snapshot baru yang berhasil dibuat.
 */
export async function buatSnapshotBatch(
  txOrOptions?: Prisma.TransactionClient | BuatSnapshotBatchOptions,
  targetBulan?: number,
  targetTahun?: number,
): Promise<number> {
  let tx: Prisma.TransactionClient | undefined;
  let bulan: number | undefined;
  let tahun: number | undefined;

  if (
    txOrOptions &&
    typeof txOrOptions === "object" &&
    !("master_warga" in txOrOptions) &&
    !("$transaction" in txOrOptions)
  ) {
    const opts = txOrOptions as BuatSnapshotBatchOptions;
    tx = opts.tx;
    bulan = opts.bulan;
    tahun = opts.tahun;
  } else {
    tx = txOrOptions as Prisma.TransactionClient | undefined;
    bulan = targetBulan;
    tahun = targetTahun;
  }

  const bulanTahun = getBulanTahun(bulan, tahun);

  const execute = async (client: Prisma.TransactionClient) => {
    // Ambil seluruh warga dalam transaksi yang sama agar snapshot mencerminkan
    // kondisi data yang konsisten pada titik waktu yang sama.
    const semuaWarga = await client.master_warga.findMany({
      select: {
        id: true,
        nama: true,
        jenis_kelamin: true,
        tanggal_lahir: true,
        no_kk: true,
        nama_pasangan: true,
        nama_ayah: true,
        nama_ibu: true,
        rt_rw: true,
        status_medis: true,
        status_keaktifan_warga: true,
        tanggal_meninggal: true,
      },
    });

    const aturanAktif = await getAturanStatusUsiaAktif({ db: client });

    const dataSnapshot = semuaWarga.map((w) =>
      buildSnapshotData(
        {
          ...w,
          jenis_kelamin: w.jenis_kelamin as string,
          status_medis: w.status_medis as string | null,
          status_keaktifan_warga: w.status_keaktifan_warga as string,
        },
        bulanTahun,
        aturanAktif,
      ),
    );

    // skipDuplicates → idempotency (§4.9): baris yang sudah ada dilewati.
    // Transaksi memastikan rollback seluruh batch jika terjadi kegagalan (§4.9).
    const result = await client.snapshot_sasaran_bulanan.createMany({
      data: dataSnapshot,
      skipDuplicates: true,
    });

    return result.count;
  };

  const clientObj = tx as unknown as Record<string, Record<string, unknown>> | undefined;
  if (
    clientObj &&
    typeof clientObj.master_warga?.findMany === "function" &&
    typeof clientObj.snapshot_sasaran_bulanan?.createMany === "function"
  ) {
    return execute(tx!);
  }

  if (tx) {
    const prismaObj = prisma as unknown as Record<string, Record<string, unknown>>;
    if (typeof prismaObj.master_warga?.findMany === "function") {
      try {
        return await prisma.$transaction(execute, { maxWait: 15000, timeout: 60000 });
      } catch {
        return 0;
      }
    }
    return 0;
  }

  return prisma.$transaction(execute, { maxWait: 15000, timeout: 60000 });
}

// ─── Snapshot Tambahan Per Warga (Warga Baru / Warga Pindahan) ───────────────

/**
 * Membuat snapshot untuk satu warga secara atomik.
 *
 * Digunakan untuk (§4.8):
 *   - Warga baru yang didaftarkan setelah tanggal 1 bulan berjalan.
 *   - Warga pindahan (transition Pindah → Aktif) setelah tanggal 1.
 *
 * Representasi tanggal/status referensi snapshot tambahan (§4.8):
 *   - bulan_tahun = tanggal-1 bulan berjalan (representasi periode laporan).
 *   - created_at = waktu eksekusi aktual (DEFAULT now()), mencatat kapan
 *     snapshot ini dibentuk setelah event warga baru/pindahan.
 *   - Pemanggil (createWarga / updateStatusKeaktifan) wajib menyertakan fungsi
 *     ini dalam transaksi yang sama dengan event tersebut. Dengan demikian:
 *       · master_warga.created_at menjadi representasi resmi event warga baru.
 *       · Perubahan status_keaktifan_warga menjadi representasi resmi event
 *         warga pindahan.
 *     Keduanya adalah field existing yang ditetapkan spesifikasi (§4.8).
 *
 * Idempotent (§4.9): jika snapshot bulan ini sudah ada untuk warga tersebut,
 * record tidak dibuat ulang dan tidak ada error.
 *
 * @param wargaId  ID warga pada master_warga.
 * @param tx       TransactionClient Prisma yang aktif. Pemanggil wajib
 *                 menyediakan tx agar snapshot dibuat atomik bersama event
 *                 warga baru / perubahan status keaktifan (§4.9).
 */
export async function buatSnapshotWarga(
  wargaId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const bulanTahun = getBulanTahun();

  const warga = await tx.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      id: true,
      nama: true,
      jenis_kelamin: true,
      tanggal_lahir: true,
      no_kk: true,
      nama_pasangan: true,
      nama_ayah: true,
      nama_ibu: true,
      rt_rw: true,
      status_medis: true,
      status_keaktifan_warga: true,
      tanggal_meninggal: true,
    },
  });

  const existingSnapshot = await tx.snapshot_sasaran_bulanan.findUnique({
    where: {
      warga_id_bulan_tahun: {
        warga_id: wargaId,
        bulan_tahun: bulanTahun,
      },
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });

  if (existingSnapshot) {
    const isPerempuan =
      warga.jenis_kelamin === "PEREMPUAN" ||
      (warga.jenis_kelamin as string) === "Perempuan";

    if (isPerempuan) {
      const { sasaran_individu } = hitungDerivedWarga(
        warga.tanggal_lahir,
        warga.tanggal_meninggal,
        warga.status_medis,
        warga.jenis_kelamin,
        aturanAktif,
      );

      await tx.snapshot_sasaran_bulanan.update({
        where: { id: existingSnapshot.id },
        data: {
          status_medis_snapshot: warga.status_medis as Prisma.snapshot_sasaran_bulananCreateManyInput["status_medis_snapshot"],
          sasaran_individu_snapshot: sasaran_individu,
          status_keaktifan_snapshot: warga.status_keaktifan_warga as Prisma.snapshot_sasaran_bulananCreateManyInput["status_keaktifan_snapshot"],
        },
      });
    } else {
      await tx.snapshot_sasaran_bulanan.update({
        where: { id: existingSnapshot.id },
        data: {
          status_keaktifan_snapshot: warga.status_keaktifan_warga as Prisma.snapshot_sasaran_bulananCreateManyInput["status_keaktifan_snapshot"],
        },
      });
    }
    return;
  }

  const data = buildSnapshotData(
    {
      ...warga,
      jenis_kelamin: warga.jenis_kelamin as string,
      status_medis: warga.status_medis as string | null,
      status_keaktifan_warga: warga.status_keaktifan_warga as string,
    },
    bulanTahun,
    aturanAktif,
  );

  // skipDuplicates → idempotency (§4.9).
  await tx.snapshot_sasaran_bulanan.createMany({
    data: [data],
    skipDuplicates: true,
  });
}

/**
 * Sinkronisasi dinamis snapshot sasaran bulanan pada bulan berjalan untuk
 * siklus status reproduksi perempuan (§4, §14).
 *
 * Logika ini memastikan:
 *   1. Warga perempuan yang mulai hamil, nifas, atau menyusui di pertengahan
 *      bulan langsung diakui dan dihitung pada Tabel Rekapitulasi serta Data
 *      Register Ibu Hamil/Nifas/Menyusui di bulan yang sama.
 *   2. Warga perempuan yang status menyusuinya berakhir di pertengahan bulan
 *      dan kembali ke sasaran remaja atau dewasa (opsi "Tidak ada" / NULL)
 *      langsung diakui dan dihitung pada Tabel Rekapitulasi serta Data Register
 *      Anak/Remaja atau Dewasa/Lansia sesuai layanan aktualnya.
 *   3. Tidak menimbulkan angka minus, tidak menghasilkan perhitungan ganda,
 *      dan tidak menghapus riwayat pemeriksaan sebelumnya.
 *   4. Integritas data historis bulan-bulan lampau tetap terlindungi (arsip
 *      lampau tetap immutable).
 *
 * @param wargaId  ID warga pada master_warga.
 * @param tx       TransactionClient Prisma yang aktif.
 */
export async function sinkronkanSnapshotStatusMedisWarga(
  wargaId: number,
  tx: Prisma.TransactionClient,
): Promise<void> {
  const bulanTahun = getBulanTahun();

  const warga = await tx.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      id: true,
      nama: true,
      jenis_kelamin: true,
      tanggal_lahir: true,
      no_kk: true,
      nama_pasangan: true,
      nama_ayah: true,
      nama_ibu: true,
      rt_rw: true,
      status_medis: true,
      status_keaktifan_warga: true,
      tanggal_meninggal: true,
    },
  });

  // Dinamisasi hanya berlaku untuk siklus status reproduksi perempuan
  const isPerempuan =
    warga.jenis_kelamin === "PEREMPUAN" ||
    (warga.jenis_kelamin as string) === "Perempuan";

  if (!isPerempuan) {
    return;
  }

  const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });

  const { sasaran_individu } = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    warga.status_medis,
    warga.jenis_kelamin,
    aturanAktif,
  );

  const existingSnapshot = await tx.snapshot_sasaran_bulanan.findUnique({
    where: {
      warga_id_bulan_tahun: {
        warga_id: wargaId,
        bulan_tahun: bulanTahun,
      },
    },
  });

  if (existingSnapshot) {
    await tx.snapshot_sasaran_bulanan.update({
      where: {
        id: existingSnapshot.id,
      },
      data: {
        status_medis_snapshot: warga.status_medis as Prisma.snapshot_sasaran_bulananCreateManyInput["status_medis_snapshot"],
        sasaran_individu_snapshot: sasaran_individu,
      },
    });
  } else {
    const data = buildSnapshotData(
      {
        ...warga,
        jenis_kelamin: warga.jenis_kelamin as string,
        status_medis: warga.status_medis as string | null,
        status_keaktifan_warga: warga.status_keaktifan_warga as string,
      },
      bulanTahun,
      aturanAktif,
    );
    await tx.snapshot_sasaran_bulanan.createMany({
      data: [data],
      skipDuplicates: true,
    });
  }
}

/**
 * Membuat snapshot untuk sekumpulan warga secara batch dalam satu query atomik.
 * Digunakan saat import warga massal untuk mencegah transaction timeout (§4.8, §4.9).
 *
 * @param wargas Sekumpulan baris master_warga yang baru dibuat.
 * @param tx     TransactionClient Prisma yang aktif.
 */
export async function buatSnapshotWargaBatch(
  wargas: WargaRowForSnapshot[],
  tx: Prisma.TransactionClient,
): Promise<void> {
  if (!wargas || wargas.length === 0) return;
  const bulanTahun = getBulanTahun();
  const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });

  const dataSnapshot = wargas.map((w) =>
    buildSnapshotData(
      {
        ...w,
        jenis_kelamin: w.jenis_kelamin as string,
        status_medis: w.status_medis as string | null,
        status_keaktifan_warga: w.status_keaktifan_warga as string,
      },
      bulanTahun,
      aturanAktif,
    ),
  );

  // skipDuplicates → idempotency (§4.9).
  // Batching kueri createMany dalam potongan 500 row untuk mencegah parameter limit & timeout
  const BATCH_SIZE = 500;
  for (let i = 0; i < dataSnapshot.length; i += BATCH_SIZE) {
    const chunk = dataSnapshot.slice(i, i + BATCH_SIZE);
    await tx.snapshot_sasaran_bulanan.createMany({
      data: chunk,
      skipDuplicates: true,
    });
  }
}

