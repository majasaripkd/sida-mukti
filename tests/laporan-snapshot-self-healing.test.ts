/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Mekanisme Pemulihan Otomatis (Self-Healing) Snapshot Sasaran Bulanan Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { buatSnapshotBatch } = await import("../src/server/snapshot");
  const {
    querySnapshotPeriode,
    buildLaporanPeriode,
    buildDataRegister,
    _buildDataRegisterInTx,
    NAMA_OUTPUT_LAPORAN,
  } = await import("../src/server/laporan");

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const tahunSekarang = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  const bulanSekarang = parseInt(parts.find((p) => p.type === "month")!.value, 10);
  const bulanTahunSekarang = new Date(Date.UTC(tahunSekarang, bulanSekarang - 1, 1));

  // Periode lampau (misal: 6 bulan lalu)
  const pastMonth = bulanSekarang > 6 ? bulanSekarang - 6 : bulanSekarang + 6;
  const pastYear = bulanSekarang > 6 ? tahunSekarang : tahunSekarang - 1;

  console.log(`Periode saat ini: ${bulanSekarang}/${tahunSekarang}`);

  await t.test("1. Idempotensi buatSnapshotBatch: eksekusi batch aman dan tidak menduplikasi data", async () => {
    // Jalankan buatSnapshotBatch pertama
    const count1 = await buatSnapshotBatch();
    assert.ok(typeof count1 === "number", "count1 harus berupa angka");

    // Jalankan buatSnapshotBatch kedua pada periode yang sama (harus skip duplicate)
    const count2 = await buatSnapshotBatch();
    assert.equal(count2, 0, "Pemanggilan kedua harus melewati warga yang sudah memiliki snapshot (skipDuplicates = true)");
  });

  await t.test("2. Self-Healing pada querySnapshotPeriode saat snapshot bulan berjalan belum terbentuk", async () => {
    let batchCalled = false;
    let queryCount = 0;

    // Mock tx di mana pemanggilan count pertama menghasilkan 0, lalu setelah batch menghasilkan 5
    const mockTx: any = {
      snapshot_sasaran_bulanan: {
        count: async () => {
          queryCount++;
          if (queryCount === 1) return 0; // belum ada snapshot
          return 5; // snapshot telah terbentuk
        },
        createMany: async () => ({ count: 5 }),
        findMany: async () => {
          return [
            {
              warga_id: 101,
              bulan_tahun: bulanTahunSekarang,
              status_keaktifan_snapshot: "AKTIF",
              sasaran_individu_snapshot: "Bayi",
              status_medis_snapshot: null,
              rt_rw_snapshot: "01/01",
              nama_snapshot: "Bayi Sehat",
              jenis_kelamin_snapshot: "LAKI_LAKI",
              tanggal_lahir_snapshot: new Date(tahunSekarang, bulanSekarang - 2, 1),
              no_kk_snapshot: "3201010101010001",
              nama_pasangan_snapshot: null,
              nama_ayah_snapshot: "Ayah",
              nama_ibu_snapshot: "Ibu",
            },
          ];
        },
        update: async () => ({}),
      },
      master_warga: {
        findMany: async () => {
          batchCalled = true;
          return [];
        },
      },
    };

    const result = await querySnapshotPeriode(
      "01",
      bulanSekarang,
      tahunSekarang,
      NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
      mockTx,
    );

    assert.equal(batchCalled, true, "buatSnapshotBatch harus dipanggil saat snapshot kosong");
    assert.equal(result.tersedia, true, "Laporan harus berhasil dibuka via self-healing");
    if (result.tersedia) {
      assert.equal(result.rows.length, 1);
      assert.equal(result.rows[0]?.nama_snapshot, "Bayi Sehat");
    }
  });

  await t.test("3. Immutabilitas periode lampau: query periode lampau tanpa snapshot tidak memicu self-healing", async () => {
    const mockTxLampau: any = {
      snapshot_sasaran_bulanan: {
        count: async () => 0,
        findMany: async () => [],
      },
      master_warga: {
        findMany: async () => {
          assert.fail("buatSnapshotBatch tidak boleh dipanggil untuk periode masa lampau");
        },
      },
    };

    const result = await querySnapshotPeriode(
      "01",
      pastMonth,
      pastYear,
      NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
      mockTxLampau,
    );

    assert.equal(result.tersedia, false, "Snapshot masa lampau tidak boleh di-generate otomatis");
    assert.match(result.alasan, /belum tersedia/);
  });

  await t.test("4. Integrasi Laporan Kluster 2 (buildLaporanPeriode) pada database riil", async () => {
    // Pastikan snapshot bulan berjalan ada (jika belum, self-healing memulihkannya)
    const resK2 = await buildLaporanPeriode({
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
      rw: "SEMUA",
      bulan: bulanSekarang,
      tahun: tahunSekarang,
    });

    assert.equal(resK2.snapshot_tersedia, true, "Laporan K2 bulan berjalan harus tersedia");
    assert.ok(resK2.agregasi !== undefined, "Hasil agregasi harus terbentuk");
  });

  await t.test("5. Integrasi Laporan Kluster 3 (buildLaporanPeriode) pada database riil", async () => {
    const resK3 = await buildLaporanPeriode({
      kategori: "K3",
      output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
      rw: "SEMUA",
      bulan: bulanSekarang,
      tahun: tahunSekarang,
    });

    assert.equal(resK3.snapshot_tersedia, true, "Laporan K3 bulan berjalan harus tersedia");
    assert.ok(resK3.agregasi !== undefined, "Hasil agregasi K3 harus terbentuk");
  });

  await t.test("6. Integrasi Data Register (buildDataRegister) pada database riil", async () => {
    const regK2 = await buildDataRegister({
      kategori: "K2",
      output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
      rw: "SEMUA",
      bulan: bulanSekarang,
      tahun: tahunSekarang,
    });

    assert.ok(regK2 !== null, "Data Register K2 bulan berjalan tidak boleh null");
    assert.equal(regK2.tipe, "Bayi/Balita/Apras");

    const regK3 = await buildDataRegister({
      kategori: "K3",
      output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
      rw: "SEMUA",
      tahun: tahunSekarang,
    });

    assert.ok(regK3 !== null, "Data Register K3 tahunan tidak boleh null");
    assert.equal(regK3.tipe, "Dewasa/Lansia");
  });

  await t.test("7. End-to-End Ekspor Excel via API Route Handler", async () => {
    const { GET: getExport } = await import("../src/app/api/v1/laporan/export/route");

    // Simulasi request Ekspor Kluster 2
    const reqK2 = new Request(
      `http://localhost:3000/api/v1/laporan/export?jenis_file=Tabel_Rekapitulasi&kategori=K2&output=${encodeURIComponent(NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS)}&rw=SEMUA&tahun=${tahunSekarang}&bulan=${bulanSekarang}`,
    );
    const respK2 = await getExport(reqK2 as any);
    assert.equal(respK2.status, 200, "Ekspor Excel K2 harus mengembalikan status 200");
    assert.ok(
      respK2.headers.get("Content-Type")?.includes("spreadsheetml"),
      "Header Content-Type harus spreadsheetml",
    );

    // Simulasi request Ekspor Kluster 3
    const reqK3 = new Request(
      `http://localhost:3000/api/v1/laporan/export?jenis_file=Tabel_Rekapitulasi&kategori=K3&output=${encodeURIComponent(NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA)}&rw=SEMUA&tahun=${tahunSekarang}&bulan=${bulanSekarang}`,
    );
    const respK3 = await getExport(reqK3 as any);
    assert.equal(respK3.status, 200, "Ekspor Excel K3 harus mengembalikan status 200");

    // Simulasi request Data Register di Halaman Master Warga
    const reqReg = new Request(
      `http://localhost:3000/api/v1/laporan/export?jenis_file=Data_Register&kategori=K2&output=${encodeURIComponent(NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI)}&rw=SEMUA&tahun=${tahunSekarang}`,
    );
    const respReg = await getExport(reqReg as any);
    assert.equal(respReg.status, 200, "Ekspor Data Register harus mengembalikan status 200");
  });

  await t.test("8. Backfill Snapshot Periode Lampau: buatSnapshotBatch menerima bulan dan tahun target tertentu", async () => {
    let capturedBulanTahun: any = null;
    const targetBulan = 5;
    const targetTahun = 2024;

    const mockTx: any = {
      master_warga: {
        findMany: async () => [
          {
            id: 99,
            nama: "Warga Historis",
            jenis_kelamin: "LAKI_LAKI",
            tanggal_lahir: new Date("1990-01-01"),
            no_kk: "3201010101019999",
            nama_pasangan: null,
            nama_ayah: "Ayah",
            nama_ibu: "Ibu",
            rt_rw: "01/01",
            status_medis: null,
            status_keaktifan_warga: "AKTIF",
            tanggal_meninggal: null,
          },
        ],
      },
      snapshot_sasaran_bulanan: {
        createMany: async (args: any) => {
          if (args.data && args.data.length > 0) {
            capturedBulanTahun = args.data[0].bulan_tahun;
          }
          return { count: args.data.length };
        },
      },
    };

    // Panggil dengan positional argument (tx, bulan, tahun)
    const count = await buatSnapshotBatch(mockTx, targetBulan, targetTahun);
    assert.equal(count, 1, "Snapshot harus berhasil dibentuk untuk 1 warga");
    assert.ok(capturedBulanTahun !== null, "bulan_tahun harus terisi");
    assert.equal(
      capturedBulanTahun.toISOString(),
      new Date(Date.UTC(targetTahun, targetBulan - 1, 1)).toISOString(),
      "bulan_tahun harus tepat pada tanggal 1 bulan dan tahun target",
    );

    // Panggil dengan options object
    let capturedOptionsDate: any = null;
    const mockTxOptions: any = {
      master_warga: {
        findMany: async () => [
          {
            id: 100,
            nama: "Warga Historis 2",
            jenis_kelamin: "PEREMPUAN",
            tanggal_lahir: new Date("1995-05-05"),
            no_kk: "3201010101018888",
            nama_pasangan: null,
            nama_ayah: "Ayah",
            nama_ibu: "Ibu",
            rt_rw: "02/02",
            status_medis: null,
            status_keaktifan_warga: "AKTIF",
            tanggal_meninggal: null,
          },
        ],
      },
      snapshot_sasaran_bulanan: {
        createMany: async (args: any) => {
          if (args.data && args.data.length > 0) {
            capturedOptionsDate = args.data[0].bulan_tahun;
          }
          return { count: args.data.length };
        },
      },
    };

    const countOptions = await buatSnapshotBatch({
      tx: mockTxOptions,
      bulan: 11,
      tahun: 2023,
    });
    assert.equal(countOptions, 1);
    assert.equal(
      capturedOptionsDate.toISOString(),
      new Date(Date.UTC(2023, 10, 1)).toISOString(),
    );
  });

  await t.test("9. Route Handler /api/v1/laporan/snapshot: GET status dan POST pembuatan snapshot periode", async () => {
    const { GET: getSnapshotStatus, POST: postSnapshot } = await import(
      "../src/app/api/v1/laporan/snapshot/route"
    );

    // Test GET status snapshot
    const reqStatus = new Request(
      "http://localhost:3000/api/v1/laporan/snapshot?bulan=10&tahun=2026&rw=01",
    );
    const resStatus = await getSnapshotStatus(reqStatus as any);
    assert.equal(resStatus.status, 200);
    const dataStatus = await resStatus.json();
    assert.ok(typeof dataStatus.tersedia === "boolean");
    assert.equal(dataStatus.bulan, 10);
    assert.equal(dataStatus.tahun, 2026);

    // Test POST create snapshot dengan validasi
    const reqInvalid = new Request("http://localhost:3000/api/v1/laporan/snapshot", {
      method: "POST",
      body: JSON.stringify({ bulan: 99, tahun: 2026 }),
      headers: { "Content-Type": "application/json" },
    });
    const resInvalid = await postSnapshot(reqInvalid as any);
    assert.equal(resInvalid.status, 400);

    // Test POST create snapshot sukses
    const reqValid = new Request("http://localhost:3000/api/v1/laporan/snapshot", {
      method: "POST",
      body: JSON.stringify({ bulan: bulanSekarang, tahun: tahunSekarang }),
      headers: { "Content-Type": "application/json" },
    });
    const resValid = await postSnapshot(reqValid as any);
    assert.equal(resValid.status, 200);
    const dataValid = await resValid.json();
    assert.equal(dataValid.success, true);
    assert.ok(typeof dataValid.count === "number");
  });

  await t.test("10. Proteksi Ekspor Laporan Bulanan tanpa Snapshot: mengembalikan status 400 dengan pesan yang jelas", async () => {
    const { GET: getExport } = await import("../src/app/api/v1/laporan/export/route");

    // Simulasi request ekspor untuk bulan lampau yang belum memiliki snapshot sama sekali
    const targetPastMonth = 2;
    const targetPastYear = 2020;

    const reqMissing = new Request(
      `http://localhost:3000/api/v1/laporan/export?jenis_file=Tabel_Rekapitulasi&kategori=K2&output=${encodeURIComponent(NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS)}&rw=SEMUA&tahun=${targetPastYear}&bulan=${targetPastMonth}`,
    );
    const respMissing = await getExport(reqMissing as any);
    assert.equal(respMissing.status, 400, "Harus mengembalikan status 400 saat snapshot belum tersedia");
    const jsonMissing = await respMissing.json();
    assert.equal(jsonMissing.snapshot_tersedia, false);
    assert.match(jsonMissing.error, /belum tersedia/);
  });
});
