// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";
import type {
  SnapshotPeriodeRow,
  DataRegisterIbuHamilNifasMenyusui,
  DataRegisterBayiBalitaApras,
  DataRegisterAnakRemaja,
  DataRegisterDewasaLansia,
} from "../src/server/laporan";

async function run() {
  const {
    DAFTAR_BULAN_REGISTER,
    MAPPING_BULAN_ANGKA_KE_KOLOM,
    NAMA_OUTPUT_LAPORAN,
    cocokkanNamaBayi,
    hitungRegisterIbuHamilNifasMenyusui,
    hitungRegisterBayiBalitaApras,
    hitungRegisterAnakRemaja,
    hitungRegisterDewasaLansia,
    _buildDataRegisterInTx,
  } = await import("../src/server/laporan");

  console.log("=== Running Tests: Engine Data Register Fase 4 (§11 & §12) ===");

  // ─── Test 1: §11.1 & §12.1 — Ketentuan Umum & Hierarki Kolom Bulan ─────────
  console.log("Test 1: §11.1 & §12.1 — Ketentuan Umum & Hierarki Kolom Bulan");
  assert.equal(DAFTAR_BULAN_REGISTER.length, 12);
  assert.deepEqual(DAFTAR_BULAN_REGISTER, [
    "Jan",
    "Feb",
    "Maret",
    "April",
    "Mei",
    "Juni",
    "Juli",
    "Agust",
    "Sept",
    "Okt",
    "Nov",
    "Des",
  ]);
  assert.equal(MAPPING_BULAN_ANGKA_KE_KOLOM[1], "Jan");
  assert.equal(MAPPING_BULAN_ANGKA_KE_KOLOM[3], "Maret");
  assert.equal(MAPPING_BULAN_ANGKA_KE_KOLOM[8], "Agust");
  assert.equal(MAPPING_BULAN_ANGKA_KE_KOLOM[9], "Sept");
  assert.equal(MAPPING_BULAN_ANGKA_KE_KOLOM[12], "Des");
  console.log("  ✓ Test 1 passed");

  // ─── Test 2: §11.2 — Pencocokan Relasi Nama Bayi ───────────────────────────
  console.log("Test 2: §11.2 — Pencocokan Relasi Nama Bayi");
  const childPool: SnapshotPeriodeRow[] = [
    {
      warga_id: 101,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi Andi",
      jenis_kelamin_snapshot: "Laki-laki",
      tanggal_lahir_snapshot: new Date("2025-10-10"),
      no_kk_snapshot: "330301001",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Budi",
      nama_ibu_snapshot: "Siti Aminah",
    },
    {
      warga_id: 102,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita Kembar A",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("2024-05-01"),
      no_kk_snapshot: "330301002",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Candra",
      nama_ibu_snapshot: "Dewi Lestari",
    },
    {
      warga_id: 103,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Balita",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Balita Kembar B",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("2024-05-01"),
      no_kk_snapshot: "330301002",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Candra",
      nama_ibu_snapshot: "Dewi Lestari",
    },
    {
      warga_id: 104,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi KK Beda",
      jenis_kelamin_snapshot: "Laki-laki",
      tanggal_lahir_snapshot: new Date("2025-11-11"),
      no_kk_snapshot: "330301999",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Eko",
      nama_ibu_snapshot: "Siti Aminah",
    },
  ];

  // Kasus 1: Tepat 1 anak cocok -> TERHUBUNG
  const cocok1 = cocokkanNamaBayi("Siti Aminah", "330301001", childPool);
  assert.equal(cocok1.status_relasi_bayi, "TERHUBUNG");
  assert.equal(cocok1.nama_bayi, "Bayi Andi");
  assert.equal(cocok1.bayi_warga_id, 101);

  // Kasus 2: 0 anak cocok -> TIDAK_DITEMUKAN, nama_bayi = "-"
  const cocok0 = cocokkanNamaBayi("Rina Melati", "330301003", childPool);
  assert.equal(cocok0.status_relasi_bayi, "TIDAK_DITEMUKAN");
  assert.equal(cocok0.nama_bayi, "-");

  // Kasus 3: > 1 anak cocok (kembar / 2 balita di KK sama) -> AMBIGU (§11.2 poin 4–5)
  const cocokAmbigu = cocokkanNamaBayi("Dewi Lestari", "330301002", childPool);
  assert.equal(cocokAmbigu.status_relasi_bayi, "AMBIGU");
  assert.equal(cocokAmbigu.kondisi_ambigu, true);
  assert.equal(cocokAmbigu.nama_bayi, "-");
  assert.equal(cocokAmbigu.kandidat_bayi?.length, 2);
  assert.ok(cocokAmbigu.kandidat_bayi?.includes("Balita Kembar A"));
  assert.ok(cocokAmbigu.kandidat_bayi?.includes("Balita Kembar B"));

  // Kasus 4: Nama ibu sama tapi KK berbeda -> TIDAK_DITEMUKAN
  const cocokKkBeda = cocokkanNamaBayi("Siti Aminah", "330301005", childPool);
  assert.equal(cocokKkBeda.status_relasi_bayi, "TIDAK_DITEMUKAN");
  assert.equal(cocokKkBeda.nama_bayi, "-");
  console.log("  ✓ Test 2 passed");

  // ─── Test 3: §11.2 — Register Ibu Hamil/Nifas/Menyusui ───────────────────────
  console.log("Test 3: §11.2 — Register Ibu Hamil/Nifas/Menyusui");
  const ibuSnapshot: SnapshotPeriodeRow[] = [
    {
      warga_id: 1,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Hamil",
      status_medis_snapshot: "IBU_HAMIL",
      rt_rw_snapshot: "01",
      nama_snapshot: "Siti Aminah",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("1995-03-15"),
      no_kk_snapshot: "330301001",
      nama_pasangan_snapshot: "Budi Santoso",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    {
      warga_id: 2,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Nifas",
      status_medis_snapshot: "IBU_NIFAS",
      rt_rw_snapshot: "01",
      nama_snapshot: "Dewi Lestari",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("1993-07-20"),
      no_kk_snapshot: "330301002",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
  ];

  const kunjunganIbu = new Map<number, Map<number, number>>();
  const k1 = new Map<number, number>();
  k1.set(1, 1);
  k1.set(2, 2);
  kunjunganIbu.set(1, k1);

  const k2 = new Map<number, number>();
  k2.set(1, 1);
  kunjunganIbu.set(2, k2);

  const regIbu: DataRegisterIbuHamilNifasMenyusui = hitungRegisterIbuHamilNifasMenyusui(
    ibuSnapshot,
    childPool,
    kunjunganIbu,
    2026,
    "01",
  );

  assert.equal(regIbu.judul, "Data Register Ibu Hamil/Nifas/Menyusui");
  assert.equal(regIbu.kategori, "K2");
  assert.equal(regIbu.baris.length, 2);

  const b1 = regIbu.baris[0]!;
  assert.equal(b1.no, 1);
  assert.equal(b1.nama_ibu, "Siti Aminah");
  assert.equal(b1.nama_suami, "Budi Santoso");
  assert.equal(b1.nama_bayi, "Bayi Andi");
  assert.equal(b1.status_relasi_bayi, "TERHUBUNG");
  assert.equal(b1.kunjungan_bulanan["Jan"], 1);
  assert.equal(b1.kunjungan_bulanan["Feb"], 2);

  const b2 = regIbu.baris[1]!;
  assert.equal(b2.no, 2);
  assert.equal(b2.nama_ibu, "Dewi Lestari");
  assert.equal(b2.nama_suami, "-");
  assert.equal(b2.nama_bayi, "-");
  assert.equal(b2.status_relasi_bayi, "AMBIGU");
  assert.equal(b2.kondisi_ambigu, true);
  assert.equal(b2.kunjungan_bulanan["Jan"], 1);
  assert.equal(b2.kunjungan_bulanan["Feb"], 0);

  assert.equal(regIbu.ringkasan.jumlah_kunjungan["Jan"], 2);
  assert.equal(regIbu.ringkasan.jumlah_sasaran["Jan"], 2);
  assert.equal(regIbu.ringkasan.jumlah_kunjungan["Feb"], 2);
  assert.equal(regIbu.ringkasan.jumlah_sasaran["Feb"], 2); // Dewi tidak berkunjung di Feb, sasaran tetap 2 (denominator populasi target riil)
  assert.equal(regIbu.ringkasan.jumlah_kunjungan["Maret"], 0);
  assert.equal(regIbu.ringkasan.jumlah_sasaran["Maret"], 2); // Kunjungan nihil di Maret, sasaran tetap 2
  assert.equal(regIbu.ringkasan.jumlah_kunjungan["Nov"], null);
  assert.equal(regIbu.ringkasan.jumlah_sasaran["Nov"], null); // Bulan masa depan tetap null (blank)

  console.log("  ✓ Test 3 passed");

  // ─── Test 4: §11.3 — Register Bayi/Balita/Apras ──────────────────────────────
  console.log("Test 4: §11.3 — Register Bayi/Balita/Apras");
  const anakSnapshot: SnapshotPeriodeRow[] = [
    {
      warga_id: 10,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Bayi",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Bayi Citra",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("2025-08-15"),
      no_kk_snapshot: "330301010",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: "Hendra",
      nama_ibu_snapshot: "Maya",
    },
  ];

  const kunjunganAnak = new Map<number, Map<number, number>>();
  const ka = new Map<number, number>();
  ka.set(1, 1);
  kunjunganAnak.set(10, ka);

  const regAnak: DataRegisterBayiBalitaApras = hitungRegisterBayiBalitaApras(
    anakSnapshot,
    kunjunganAnak,
    2026,
    "01",
  );

  assert.equal(regAnak.judul, "Data Register Bayi/Balita/Apras");
  assert.equal(regAnak.baris.length, 1);
  const rowAnak = regAnak.baris[0]!;
  assert.equal(rowAnak.nama_bayi_balita_apras, "Bayi Citra");
  assert.equal(rowAnak.jenis_kelamin, "Perempuan");
  assert.equal(rowAnak.tanggal_lahir, "2025-08-15");
  assert.equal(rowAnak.nama_ibu, "Maya");
  assert.equal(rowAnak.nama_ayah, "Hendra");
  assert.equal(rowAnak.kunjungan_bulanan["Jan"], 1);
  console.log("  ✓ Test 4 passed");

  // ─── Test 5: §11.4 — Register Anak/Remaja ────────────────────────────────────
  console.log("Test 5: §11.4 — Register Anak/Remaja");
  const remajaSnapshot: SnapshotPeriodeRow[] = [
    {
      warga_id: 20,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Remaja",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Remaja Dimas",
      jenis_kelamin_snapshot: "Laki-laki",
      tanggal_lahir_snapshot: new Date("2012-04-10"),
      no_kk_snapshot: "330301020",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: "Ratna",
    },
  ];

  const regRemaja: DataRegisterAnakRemaja = hitungRegisterAnakRemaja(
    remajaSnapshot,
    new Map(),
    2026,
    "01",
  );

  assert.equal(regRemaja.judul, "Data Register Anak/Remaja");
  assert.equal(regRemaja.baris.length, 1);
  const rowRemaja = regRemaja.baris[0]!;
  assert.equal(rowRemaja.nama_anak_remaja, "Remaja Dimas");
  assert.equal(rowRemaja.nama_ayah, "-");
  assert.equal(rowRemaja.nama_ibu, "Ratna");
  assert.equal(rowRemaja.kunjungan_bulanan["Jan"], 0);
  console.log("  ✓ Test 5 passed");

  // ─── Test 6: §12.1 & §12.2 — Register Dewasa/Lansia & Isolasi KJ K2 ─────────
  console.log("Test 6: §12.1 & §12.2 — Register Dewasa/Lansia & Isolasi Shared KJ K2");
  const dewasaLansiaSnapshot: SnapshotPeriodeRow[] = [
    {
      warga_id: 30,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Dewasa",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Dewasa Joko",
      jenis_kelamin_snapshot: "Laki-laki",
      tanggal_lahir_snapshot: new Date("1985-02-14"),
      no_kk_snapshot: "330301030",
      nama_pasangan_snapshot: "Sri",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    {
      warga_id: 31,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Lansia",
      status_medis_snapshot: null,
      rt_rw_snapshot: "01",
      nama_snapshot: "Lansia Slamet",
      jenis_kelamin_snapshot: "Laki-laki",
      tanggal_lahir_snapshot: new Date("1955-11-20"),
      no_kk_snapshot: "330301031",
      nama_pasangan_snapshot: null,
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
    {
      warga_id: 99,
      bulan_tahun: new Date("2026-01-01"),
      status_keaktifan_snapshot: "AKTIF",
      sasaran_individu_snapshot: "Ibu Hamil",
      status_medis_snapshot: "IBU_HAMIL",
      rt_rw_snapshot: "01",
      nama_snapshot: "Ibu Hamil Shared KJ",
      jenis_kelamin_snapshot: "Perempuan",
      tanggal_lahir_snapshot: new Date("1998-01-01"),
      no_kk_snapshot: "330301099",
      nama_pasangan_snapshot: "Suami Hamil",
      nama_ayah_snapshot: null,
      nama_ibu_snapshot: null,
    },
  ];

  const regDewasa: DataRegisterDewasaLansia = hitungRegisterDewasaLansia(
    dewasaLansiaSnapshot,
    new Map(),
    2026,
    "01",
  );

  assert.equal(regDewasa.judul, "Data Register Dewasa/Lansia");
  assert.equal(regDewasa.kategori, "K3");
  assert.equal(regDewasa.baris.length, 2);
  assert.equal(regDewasa.baris[0]!.nama_dewasa_lansia, "Dewasa Joko");
  assert.equal(regDewasa.baris[1]!.nama_dewasa_lansia, "Lansia Slamet");
  const foundK2 = regDewasa.baris.some((b) => b.warga_id === 99);
  assert.equal(foundK2, false, "§12.1 poin 2: K2 shared KJ must not appear in Dewasa/Lansia register");
  console.log("  ✓ Test 6 passed");

  // ─── Test 7: Definisi Agregasi Bulanan & Deduplikasi Multiple Visit ─────────
  console.log("Test 7: Definisi Agregasi Bulanan & Deduplikasi Multiple Visit (§11.2, §15 poin 3)");
  const mapMultiVisit = new Map<number, Map<number, number>>();
  const kmv = new Map<number, number>();
  kmv.set(1, 3);
  mapMultiVisit.set(30, kmv);

  const regMulti = hitungRegisterDewasaLansia(
    [dewasaLansiaSnapshot[0]!],
    mapMultiVisit,
    2026,
    "01",
  );

  assert.equal(regMulti.baris[0]!.kunjungan_bulanan["Jan"], 3);
  assert.equal(regMulti.ringkasan.jumlah_kunjungan["Jan"], 3);
  assert.equal(regMulti.ringkasan.jumlah_sasaran["Jan"], 1);
  console.log("  ✓ Test 7 passed");

  // ─── Test 8: Time-check & Bulan Masa Depan (§16, §6.2) ─────────────────────
  console.log("Test 8: Time-check & Bulan Masa Depan (§16, §6.2)");
  const regMasaDepan = hitungRegisterDewasaLansia(
    [dewasaLansiaSnapshot[0]!],
    mapMultiVisit,
    2030,
    "01",
  );
  for (const col of DAFTAR_BULAN_REGISTER) {
    assert.equal(
      regMasaDepan.baris[0]!.kunjungan_bulanan[col],
      null,
      `Bulan ${col} di masa depan harus null (blank)`,
    );
    assert.equal(
      regMasaDepan.ringkasan.jumlah_kunjungan[col],
      null,
      `Ringkasan kunjungan ${col} di masa depan harus null`,
    );
    assert.equal(
      regMasaDepan.ringkasan.jumlah_sasaran[col],
      null,
      `Ringkasan sasaran ${col} di masa depan harus null`,
    );
  }
  console.log("  ✓ Test 8 passed");

  // ─── Test 9: Integrasi Mock Transaction Database (_buildDataRegisterInTx) ───
  console.log("Test 9: Integrasi Mock Transaction Database (_buildDataRegisterInTx)");
  const mockTx = {
    snapshot_sasaran_bulanan: {
      findMany: async (args: { where?: { sasaran_individu_snapshot?: { in?: string[] } } }) => {
        if (args.where?.sasaran_individu_snapshot?.in?.includes("Bayi")) {
          return [childPool[0]];
        }
        return [ibuSnapshot[0]];
      },
      count: async () => 1,
    },
    hasil_skrining: {
      findMany: async () => [
        {
          warga_id: 1,
          riwayat_pendaftaran_id: 501,
          tanggal_kunjungan: new Date("2026-01-15T00:00:00.000Z"),
        },
        {
          warga_id: 1,
          riwayat_pendaftaran_id: 501,
          tanggal_kunjungan: new Date("2026-01-15T00:00:00.000Z"),
        },
      ],
    },
  };

  const regDb = await _buildDataRegisterInTx(
    {
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
      rw: "01",
      tahun: 2026,
    },
    mockTx as unknown as Parameters<typeof _buildDataRegisterInTx>[1],
  );

  assert.ok(regDb);
  assert.equal(regDb.tipe, "Ibu Hamil/Nifas/Menyusui");
  assert.equal(regDb.data.baris.length, 1);
  assert.equal(regDb.data.baris[0]!.nama_bayi, "Bayi Andi");
  assert.equal(regDb.data.baris[0]!.kunjungan_bulanan["Jan"], 1);
  assert.equal(regDb.data.ringkasan.jumlah_kunjungan["Jan"], 1);
  assert.equal(regDb.data.ringkasan.jumlah_sasaran["Jan"], 1);
  console.log("  ✓ Test 9 passed");

  console.log("\n=== All Fase 4 Data Register Tests Passed Successfully! ===");
}

run().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
