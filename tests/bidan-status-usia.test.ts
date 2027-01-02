/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  domisili,
  jenis_kelamin,
  kategori_pelayanan_skrining,
  status_antrean,
  status_keaktifan_warga,
  status_keluarga,
  status_medis,
  status_pernikahan,
} from "@prisma/client";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function getJakartaToday(): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)!.value, 10);
  return { year: get("year"), month: get("month"), day: get("day") };
}

function makeMonthsAgoDate(monthsAgo: number): Date {
  const today = getJakartaToday();
  const d = new Date(Date.UTC(today.year, today.month - 1 - monthsAgo, 1));
  return d;
}

function makeYearsAgoDate(yearsAgo: number): Date {
  const today = getJakartaToday();
  return new Date(Date.UTC(today.year - yearsAgo, 0, 15));
}

test("Bidan Status Usia Tahap 1 — Unit & Integration Suite (sida_mukti_test)", async (t) => {
  const {
    applyBatasAtasDraft,
    buildSasaranFilterOptions,
    buildStatusUsiaLabels,
    cloneDefaultAturanStatusUsia,
    formatRentangUsia,
    validateAturanStatusUsiaTahap1,
  } = await import("../src/lib/status-usia-config");
  const { updateStatusUsiaSchema } = await import("../src/lib/validations/status-usia");
  const {
    hitungDerivedWarga,
    hitungSasaranIndividu,
    hitungStatusUsia,
  } = await import("../src/lib/usia");
  const {
    ambilLeafColumns,
    getTreeRekapitulasiAnakRemaja,
    getTreeRekapitulasiBayiBalitaApras,
  } = await import("../src/server/excel");
  const {
    hitungRekapitulasiBayiBalitaApras,
    resolveNilaiNumerik,
  } = await import("../src/server/laporan");

  // ── 1. Pure Config, Chained Edit & Validator ──
  await t.test("1. Default canonical, edit berantai intra-form, dan validator Tahap 1", () => {
    const def = cloneDefaultAturanStatusUsia();
    assert.equal(def.length, 7);
    assert.equal(validateAturanStatusUsiaTahap1(def).valid, true);

    // Chained edit: Bayi 11 -> 5 => Balita otomatis 6–59
    const shiftedBayi = applyBatasAtasDraft(def, "Bayi", 5);
    assert.equal(shiftedBayi[0]?.batas_bawah, 0);
    assert.equal(shiftedBayi[0]?.batas_atas, 5);
    assert.equal(shiftedBayi[1]?.batas_bawah, 6);
    assert.equal(shiftedBayi[1]?.batas_atas, 59);
    assert.equal(shiftedBayi[2]?.batas_bawah, 60);
    assert.equal(shiftedBayi[2]?.batas_atas, 71);
    assert.equal(validateAturanStatusUsiaTahap1(shiftedBayi).valid, true);

    // Chained edit: Balita 59 -> 47 => Apras otomatis 48–71
    const shiftedBalita = applyBatasAtasDraft(shiftedBayi, "Balita", 47);
    assert.equal(shiftedBalita[1]?.batas_atas, 47);
    assert.equal(shiftedBalita[2]?.batas_bawah, 48);
    assert.equal(shiftedBalita[2]?.batas_atas, 71);
    assert.equal(validateAturanStatusUsiaTahap1(shiftedBalita).valid, true);

    // Chained edit: Anak 9 -> 11 => Remaja otomatis 12–17
    const shiftedAnak = applyBatasAtasDraft(shiftedBalita, "Anak", 11);
    assert.equal(shiftedAnak[3]?.batas_bawah, 6);
    assert.equal(shiftedAnak[3]?.batas_atas, 11);
    assert.equal(shiftedAnak[4]?.batas_bawah, 12);
    assert.equal(shiftedAnak[4]?.batas_atas, 17);
    assert.equal(validateAturanStatusUsiaTahap1(shiftedAnak).valid, true);

    // Reject gap
    const gapped = cloneDefaultAturanStatusUsia();
    gapped[0]!.batas_atas = 5;
    // Balita masih mulai di 12 -> gap!
    assert.equal(validateAturanStatusUsiaTahap1(gapped).valid, false);

    // Reject overlap
    const overlapped = cloneDefaultAturanStatusUsia();
    overlapped[0]!.batas_atas = 14;
    // Balita masih mulai di 12 -> overlap!
    assert.equal(validateAturanStatusUsiaTahap1(overlapped).valid, false);

    // Reject modifying locked Tahap 1 cross-form boundaries (Apras max 71, Anak min 6, Remaja max 17, Dewasa, Lansia)
    const tamperedApras = cloneDefaultAturanStatusUsia();
    tamperedApras[2]!.batas_atas = 72;
    assert.equal(validateAturanStatusUsiaTahap1(tamperedApras).valid, false);

    const tamperedAnak = cloneDefaultAturanStatusUsia();
    tamperedAnak[3]!.batas_bawah = 5;
    assert.equal(validateAturanStatusUsiaTahap1(tamperedAnak).valid, false);

    const tamperedRemaja = cloneDefaultAturanStatusUsia();
    tamperedRemaja[4]!.batas_atas = 18;
    assert.equal(validateAturanStatusUsiaTahap1(tamperedRemaja).valid, false);

    const tamperedDewasa = cloneDefaultAturanStatusUsia();
    tamperedDewasa[5]!.batas_atas = 64;
    assert.equal(validateAturanStatusUsiaTahap1(tamperedDewasa).valid, false);

    const tamperedLansia = cloneDefaultAturanStatusUsia();
    tamperedLansia[6]!.batas_bawah = 65;
    assert.equal(validateAturanStatusUsiaTahap1(tamperedLansia).valid, false);

    // Zod schema validation
    const zodOk = updateStatusUsiaSchema.safeParse({
      aturan: shiftedAnak.map((r) => ({
        kode: r.kode,
        batas_bawah: r.batas_bawah,
        batas_atas: r.batas_atas,
      })),
    });
    assert.equal(zodOk.success, true);

    const zodFail = updateStatusUsiaSchema.safeParse({
      aturan: tamperedLansia.map((r) => ({
        kode: r.kode,
        batas_bawah: r.batas_bawah,
        batas_atas: r.batas_atas,
      })),
    });
    assert.equal(zodFail.success, false);
  });

  // ── 2. usia.ts Dynamic Rules + Status Medis & Freeze Date ──
  await t.test("2. Perhitungan usia/status usia dinamis & proteksi Status Medis / freeze date", () => {
    const custom = applyBatasAtasDraft(
      applyBatasAtasDraft(cloneDefaultAturanStatusUsia(), "Bayi", 5),
      "Anak",
      11,
    );

    // Default: 8 bulan -> Bayi; Custom (Bayi 0–5): 8 bulan -> Balita
    assert.equal(hitungStatusUsia(8, 0), "Bayi");
    assert.equal(hitungStatusUsia(8, 0, custom), "Balita");
    assert.equal(hitungStatusUsia(5, 0, custom), "Bayi");
    assert.equal(hitungStatusUsia(6, 0, custom), "Balita");

    // Default: 10 thn -> Remaja; Custom (Anak 6–11): 10 thn -> Anak
    assert.equal(hitungStatusUsia(120, 10), "Remaja");
    assert.equal(hitungStatusUsia(120, 10, custom), "Anak");
    assert.equal(hitungStatusUsia(144, 12, custom), "Remaja");

    // Status Medis override tetap berlaku dan tidak tersentuh aturan usia
    assert.equal(hitungSasaranIndividu(300, 25, "Ibu Hamil", "Perempuan", custom), "Ibu Hamil");
    assert.equal(hitungSasaranIndividu(720, 60, "Ibu Hamil", "Perempuan", custom), "Lansia");

    // Freeze date tanggal_meninggal tetap membekukan usia
    const frozen = hitungDerivedWarga(
      new Date("2020-01-01T00:00:00.000Z"),
      new Date("2020-04-15T00:00:00.000Z"),
      null,
      "Laki-laki",
      custom,
    );
    assert.equal(frozen.usia_bulan, 3);
    assert.equal(frozen.sasaran_individu, "Bayi");
  });

  // ── 3. Dynamic Labels & Excel Headers ──
  await t.test("3. Formatter label dinamis & header Excel dinamis", () => {
    const def = cloneDefaultAturanStatusUsia();
    const defLabels = buildStatusUsiaLabels(def);
    assert.equal(defLabels.bayiLong, "0–11 bulan");
    assert.equal(defLabels.balitaAprasAscii, "12-71 bulan");
    assert.equal(formatRentangUsia(def[6]!, "long"), "≥ 60 tahun");
    assert.equal(buildSasaranFilterOptions(def).length, 11);

    const custom = applyBatasAtasDraft(
      applyBatasAtasDraft(def, "Bayi", 5),
      "Anak",
      11,
    );
    const bayiLeaves = ambilLeafColumns(getTreeRekapitulasiBayiBalitaApras(custom)).map((c) => c.header);
    assert.ok(bayiLeaves.includes("Bayi (0-5 bulan)"));
    assert.ok(bayiLeaves.includes("Balita & Apras (6-71 bulan)"));

    const anakLeaves = ambilLeafColumns(getTreeRekapitulasiAnakRemaja(custom)).map((c) => c.header);
    assert.ok(anakLeaves.includes("Anak (6 - 11 Tahun)"));
    assert.ok(anakLeaves.includes("Remaja (12 - 17 Tahun)"));
  });

  // ── 4. Laporan Immutability (Past Month vs Current Month) ──
  await t.test("4. Rekapitulasi laporan bulan berjalan dinamis & bulan lampau immutable", () => {
    const today = getJakartaToday();
    const custom = applyBatasAtasDraft(cloneDefaultAturanStatusUsia(), "Bayi", 5);
    // Warga lahir 8 bulan lalu: pada default masuk Bayi (<=11), pada custom masuk Balita (6–71)
    const lahir8Bln = new Date(Date.UTC(today.year, today.month - 1 - 8, 1));
    const snapRows = [
      {
        warga_id: 9991,
        bulan_tahun: new Date(Date.UTC(today.year, today.month - 1, 1)),
        status_keaktifan_snapshot: "AKTIF",
        sasaran_individu_snapshot: "Bayi",
        status_medis_snapshot: null,
        rt_rw_snapshot: "01/01",
        nama_snapshot: "Bayi Uji 8 Bln",
        jenis_kelamin_snapshot: "LAKI_LAKI",
        tanggal_lahir_snapshot: lahir8Bln,
        no_kk_snapshot: "3303999100000001",
        nama_pasangan_snapshot: null,
        nama_ayah_snapshot: null,
        nama_ibu_snapshot: null,
      },
    ];

    const rekapCurrentCustom = hitungRekapitulasiBayiBalitaApras(
      snapRows,
      new Map(),
      [],
      today.month,
      today.year,
      custom,
    );
    assert.equal(resolveNilaiNumerik(rekapCurrentCustom.jumlah_sasaran.bayi_0_5_bulan), 0);
    assert.equal(resolveNilaiNumerik(rekapCurrentCustom.jumlah_sasaran.balita_apras_6_71_bulan), 1);

    // Bulan lampau tanpa aturan override -> wajib membaca sasaran_individu_snapshot ("Bayi")
    const pastDate = new Date(Date.UTC(today.year, today.month - 2, 1));
    const pastSnapRows = [
      {
        ...snapRows[0]!,
        bulan_tahun: pastDate,
        sasaran_individu_snapshot: "Bayi",
      },
    ];
    const rekapPastImmutable = hitungRekapitulasiBayiBalitaApras(
      pastSnapRows,
      new Map(),
      [],
      pastDate.getUTCMonth() + 1,
      pastDate.getUTCFullYear(),
      null,
    );
    assert.equal(resolveNilaiNumerik(rekapPastImmutable.jumlah_sasaran.bayi_0_5_bulan), 1);
    assert.equal(resolveNilaiNumerik(rekapPastImmutable.jumlah_sasaran.balita_apras_6_71_bulan), 0);
  });

  // ── 5. Real DB Integration Tests on sida_mukti_test ──
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    AturanStatusUsiaLockedError,
    getAturanStatusUsiaAktif,
    getOperationalDateJakarta,
    getRiwayatAturanStatusUsia,
    getStatusKunciAntreanAktif,
    invalidateAturanStatusUsiaCache,
    previewDampakAturanStatusUsia,
    simpanAturanStatusUsia,
  } = await import("../src/server/status-usia");
  const { getJumlahSasaranIndividu } = await import("../src/server/warga");

  const runToken = String(Date.now()).slice(-8);
  const testPrefix = `SUUJI_${runToken}`;
  const testNoKk = `33030808${runToken}`.slice(0, 16);
  const operationalDate = getOperationalDateJakarta();
  const today = getJakartaToday();
  const currentMonthStart = new Date(Date.UTC(today.year, today.month - 1, 1));
  const pastMonthStart = new Date(Date.UTC(today.year, today.month - 2, 1));
  const testStartedAt = new Date();

  const createdWargaIds: number[] = [];
  const createdRiwayatPendaftaranIds: number[] = [];
  const createdAntreanIds: string[] = [];
  const createdRiwayatAturanIds: number[] = [];
  let savedOriginalAturan = cloneDefaultAturanStatusUsia();

  await t.test("5. Integrasi database sida_mukti_test (kunci antrean, preview, simpan atomik, snapshot, riwayat, cleanup)", async () => {
    try {
      // Pastikan kedua tabel aditif tersedia di sida_mukti_test
      const tableChecks = await prisma.$queryRaw<Array<{ table_name: string }>>`
        SELECT table_name
        FROM information_schema.tables
        WHERE table_schema = 'public'
          AND table_name IN ('aturan_status_usia', 'riwayat_aturan_status_usia')
      `;
      const existingTables = new Set(tableChecks.map((r) => r.table_name));
      assert.ok(
        existingTables.has("aturan_status_usia"),
        "Tabel aturan_status_usia wajib sudah ada di sida_mukti_test",
      );
      assert.ok(
        existingTables.has("riwayat_aturan_status_usia"),
        "Tabel riwayat_aturan_status_usia wajib sudah ada di sida_mukti_test",
      );

      savedOriginalAturan = await getAturanStatusUsiaAktif({ bypassCache: true });

      // Pastikan baseline aturan dimulai dari default canonical untuk skenario tes deterministik
      const existingActiveQueueCount = (await getStatusKunciAntreanAktif()).jumlah_antrean_aktif;
      assert.equal(
        existingActiveQueueCount,
        0,
        "Database testing sida_mukti_test idealnya tidak memiliki antrean aktif tersisa sebelum uji kunci antrean",
      );

      // Helper buat warga uji
      const createWargaUji = async (args: {
        suffix: string;
        nama: string;
        jk: jenis_kelamin;
        tglLahir: Date;
        rtRw: string;
        dom: domisili;
        sm?: status_medis | null;
      }) => {
        const row = await prisma.master_warga.create({
          data: {
            nik: `3388${runToken}${args.suffix}`.slice(0, 16),
            nama: `${testPrefix} ${args.nama}`,
            jenis_kelamin: args.jk,
            tanggal_lahir: args.tglLahir,
            no_kk: testNoKk,
            status_keluarga: status_keluarga.ANAK,
            status_pernikahan: status_pernikahan.BELUM_KAWIN,
            rt_rw: args.rtRw,
            domisili: args.dom,
            status_medis: args.sm ?? null,
            status_keaktifan_warga: status_keaktifan_warga.AKTIF,
          },
        });
        createdWargaIds.push(row.id);
        return row;
      };

      // Warga 8 bulan (akan berpindah Bayi -> Balita jika Bayi 0–5)
      const wBayi8Bln = await createWargaUji({
        suffix: "0001",
        nama: "Bayi 8 Bulan",
        jk: jenis_kelamin.LAKI_LAKI,
        tglLahir: makeMonthsAgoDate(8),
        rtRw: "01/01",
        dom: domisili.WARGA_ASLI,
      });

      // Warga 10 tahun (akan berpindah Remaja -> Anak jika Anak 6–11)
      const wAnak10Thn = await createWargaUji({
        suffix: "0002",
        nama: "Usia 10 Tahun",
        jk: jenis_kelamin.PEREMPUAN,
        tglLahir: makeYearsAgoDate(10),
        rtRw: "01/02",
        dom: domisili.WARGA_LUAR,
      });

      // Warga Perempuan 25 tahun dengan status medis Ibu Hamil (wajib dikecualikan)
      await createWargaUji({
        suffix: "0003",
        nama: "Ibu Hamil Uji",
        jk: jenis_kelamin.PEREMPUAN,
        tglLahir: makeYearsAgoDate(25),
        rtRw: "01/01",
        dom: domisili.WARGA_ASLI,
        sm: status_medis.IBU_HAMIL,
      });

      // Snapshot bulan berjalan & bulan lampau untuk warga 8 bulan
      await prisma.snapshot_sasaran_bulanan.createMany({
        data: [
          {
            warga_id: wBayi8Bln.id,
            bulan_tahun: currentMonthStart,
            status_keaktifan_snapshot: status_keaktifan_warga.AKTIF,
            sasaran_individu_snapshot: "Bayi",
            status_medis_snapshot: null,
            rt_rw_snapshot: "01/01",
            nama_snapshot: wBayi8Bln.nama,
            jenis_kelamin_snapshot: wBayi8Bln.jenis_kelamin,
            tanggal_lahir_snapshot: wBayi8Bln.tanggal_lahir,
            no_kk_snapshot: testNoKk,
          },
          {
            warga_id: wBayi8Bln.id,
            bulan_tahun: pastMonthStart,
            status_keaktifan_snapshot: status_keaktifan_warga.AKTIF,
            sasaran_individu_snapshot: "Bayi",
            status_medis_snapshot: null,
            rt_rw_snapshot: "01/01",
            nama_snapshot: wBayi8Bln.nama,
            jenis_kelamin_snapshot: wBayi8Bln.jenis_kelamin,
            tanggal_lahir_snapshot: wBayi8Bln.tanggal_lahir,
            no_kk_snapshot: testNoKk,
          },
        ],
      });

      // 5.1 Test Preview dampak global & filter RW/Domisili
      const draftCustom = applyBatasAtasDraft(
        applyBatasAtasDraft(cloneDefaultAturanStatusUsia(), "Bayi", 5),
        "Anak",
        11,
      );

      const previewRw01 = await previewDampakAturanStatusUsia(draftCustom, {
        rw: "01",
        domisili: "Warga Asli",
      });
      assert.equal(previewRw01.status_kunci.terkunci, false);
      assert.ok(previewRw01.total_warga_berubah >= 1);
      assert.ok(previewRw01.total_status_medis_dikecualikan >= 1);
      assert.ok(
        previewRw01.perpindahan.some((p) => p.dari === "Bayi" && p.ke === "Balita"),
        "Pratinjau RW 01 Warga Asli harus mendeteksi perpindahan Bayi -> Balita",
      );

      // 5.2 Test Kunci Antrean Aktif (MENUNGGU, DIPANGGIL, SEDANG_DIPERIKSA, DILEWATI)
      const rp = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wAnak10Thn.id,
          rt_rw_saat_daftar: "01/02",
          nomor_antrean: `A-9${runToken.slice(-3)}`,
          sasaran_saat_daftar: "Remaja",
          status_antrean: status_antrean.MENUNGGU,
          tanggal_pendaftaran: operationalDate,
        },
      });
      createdRiwayatPendaftaranIds.push(rp.id);

      const maxNumAgg = await prisma.antrean.aggregate({
        where: {
          tanggal_operasional: operationalDate,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
        },
        _max: { nomor_antrean: true },
      });
      const testNomorAntrean = (maxNumAgg._max.nomor_antrean ?? 900) + 1;

      const queueRow = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: rp.id,
          nomor_antrean: testNomorAntrean,
          kategori: kategori_pelayanan_skrining.KLUSTER_2,
          status: status_antrean.MENUNGGU,
          tanggal_operasional: operationalDate,
        },
      });
      createdAntreanIds.push(queueRow.id);

      for (const blockingStatus of [
        status_antrean.MENUNGGU,
        status_antrean.DIPANGGIL,
        status_antrean.SEDANG_DIPERIKSA,
        status_antrean.DILEWATI,
      ]) {
        await prisma.antrean.update({
          where: { id: queueRow.id },
          data: { status: blockingStatus },
        });

        const lockState = await getStatusKunciAntreanAktif();
        assert.equal(lockState.terkunci, true);
        assert.ok(lockState.jumlah_antrean_aktif >= 1);

        await assert.rejects(
          () => simpanAturanStatusUsia(draftCustom, { actorModule: "Bidan", namaAktorSnapshot: `${testPrefix} Bidan` }),
          (err: unknown) => err instanceof AturanStatusUsiaLockedError,
          `Status antrean ${blockingStatus} wajib mengunci penyimpanan Status Usia`,
        );
      }

      // Setelah antrean menjadi SELESAI, kunci terbuka
      await prisma.antrean.update({
        where: { id: queueRow.id },
        data: { status: status_antrean.SELESAI },
      });
      assert.equal((await getStatusKunciAntreanAktif()).terkunci, false);

      // 5.3 Test Simpan Atomik + Sinkronisasi Bulan Berjalan + Immutable Bulan Lampau + Cache Invalidation + Audit Log
      const beforeCounts = await getJumlahSasaranIndividu({ status_keaktifan_warga: "Aktif" });
      const saveResult = await simpanAturanStatusUsia(draftCustom, {
        actorModule: "Bidan",
        namaAktorSnapshot: `${testPrefix} Bidan`,
      });
      assert.equal(saveResult.changed, true);
      assert.ok(saveResult.riwayat_entry !== null);
      createdRiwayatAturanIds.push(saveResult.riwayat_entry!.id);
      assert.ok(saveResult.jumlah_warga_dampak >= 2);
      assert.ok(saveResult.jumlah_snapshot_disinkronkan >= 1);

      // Pastikan sasaranCountCache langsung ter-invalidasi
      const afterCounts = await getJumlahSasaranIndividu({ status_keaktifan_warga: "Aktif" });
      assert.ok(
        afterCounts.counts.Bayi < beforeCounts.counts.Bayi,
        "Jumlah Bayi harus langsung berkurang setelah aturan disimpan (cache ter-invalidasi)",
      );
      assert.ok(
        afterCounts.counts.Balita > beforeCounts.counts.Balita,
        "Jumlah Balita harus langsung bertambah setelah aturan disimpan",
      );

      // Pastikan snapshot bulan berjalan berubah menjadi Balita, sedangkan bulan lampau TETAP Bayi
      const snapCurrent = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wBayi8Bln.id,
            bulan_tahun: currentMonthStart,
          },
        },
      });
      assert.equal(snapCurrent.sasaran_individu_snapshot, "Balita");

      const snapPast = await prisma.snapshot_sasaran_bulanan.findUniqueOrThrow({
        where: {
          warga_id_bulan_tahun: {
            warga_id: wBayi8Bln.id,
            bulan_tahun: pastMonthStart,
          },
        },
      });
      assert.equal(
        snapPast.sasaran_individu_snapshot,
        "Bayi",
        "Arsip snapshot bulan lampau wajib tetap immutable",
      );

      // Pastikan riwayat perubahan tersimpan
      const riwayatList = await getRiwayatAturanStatusUsia(10);
      assert.ok(
        riwayatList.some((r) => r.id === saveResult.riwayat_entry!.id),
        "Riwayat perubahan aturan wajib tersimpan dan terbaca",
      );
    } finally {
      // ── Cleanup total data testing (zero residue) ──
      // 1. Kembalikan aturan_status_usia ke nilai semula (default canonical Posyandu ILP)
      try {
        for (const rule of savedOriginalAturan) {
          await prisma.aturan_status_usia.upsert({
            where: { kode: rule.kode },
            update: {
              urutan: rule.urutan,
              nama: rule.nama,
              satuan: rule.satuan,
              batas_bawah: rule.batas_bawah,
              batas_atas: rule.batas_atas,
              kelompok_form: rule.kelompok_form,
              kluster: rule.kluster,
              updated_by: "Sistem (Default ILP)",
            },
            create: {
              kode: rule.kode,
              urutan: rule.urutan,
              nama: rule.nama,
              satuan: rule.satuan,
              batas_bawah: rule.batas_bawah,
              batas_atas: rule.batas_atas,
              kelompok_form: rule.kelompok_form,
              kluster: rule.kluster,
              updated_by: "Sistem (Default ILP)",
            },
          });
        }
        invalidateAturanStatusUsiaCache();
      } catch {
        // ignore if table didn't exist during failed check
      }

      if (createdRiwayatAturanIds.length > 0) {
        await prisma.riwayat_aturan_status_usia.deleteMany({
          where: { id: { in: createdRiwayatAturanIds } },
        });
      }
      if (createdAntreanIds.length > 0) {
        await prisma.antrean.deleteMany({
          where: { id: { in: createdAntreanIds } },
        });
      }
      if (createdRiwayatPendaftaranIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: createdRiwayatPendaftaranIds } },
        });
      }
      if (createdWargaIds.length > 0) {
        await prisma.snapshot_sasaran_bulanan.deleteMany({
          where: { warga_id: { in: createdWargaIds } },
        });
        await prisma.master_warga.deleteMany({
          where: { id: { in: createdWargaIds } },
        });
      }
      await prisma.log_aktivitas.deleteMany({
        where: {
          nama_aktor_snapshot: { startsWith: testPrefix },
          waktu_aktivitas: { gte: testStartedAt },
        },
      });
    }
  });

  // ── 6. Verifikasi Statis Keamanan, Navigasi & Label ──
  await t.test("6. Verifikasi statis keamanan API, sidebar, schema, dan dinamisasi label", () => {
    const routeMain = readRepoFile("src/app/api/bidan/master-warga/status-usia/route.ts");
    const routePreview = readRepoFile("src/app/api/bidan/master-warga/status-usia/preview/route.ts");
    const routeRiwayat = readRepoFile("src/app/api/bidan/master-warga/status-usia/riwayat/route.ts");
    for (const [name, content] of [
      ["route", routeMain],
      ["preview", routePreview],
      ["riwayat", routeRiwayat],
    ] as const) {
      assert.ok(content.includes("requireBidanModule"), `${name} wajib dilindungi requireBidanModule`);
      assert.ok(content.includes("no-store"), `${name} wajib menggunakan Cache-Control no-store`);
    }

    const layout = readRepoFile("src/app/bidan/layout.tsx");
    const idxDataWarga = layout.indexOf('label: "Data Warga"');
    const idxStatusIbu = layout.indexOf('label: "Status Ibu"');
    const idxWilayah = layout.indexOf('label: "Wilayah RT/RW"');
    const idxStatusUsia = layout.indexOf('label: "Aturan Status Usia"');
    assert.ok(
      idxDataWarga > 0 &&
        idxStatusIbu > idxDataWarga &&
        idxWilayah > idxStatusIbu &&
        idxStatusUsia > idxWilayah,
    );
    assert.ok(layout.includes('href: "/bidan/master-warga/status-usia"'));

    const schema = readRepoFile("prisma/schema.prisma");
    const masterWargaModel = schema.slice(
      schema.indexOf("model master_warga {"),
      schema.indexOf("@@map(\"master_warga\")"),
    );
    assert.ok(!/\busia\s+Int/.test(masterWargaModel), "master_warga tidak boleh memiliki kolom fisik usia");
    assert.ok(!/\busia_bulan\s+Int/.test(masterWargaModel), "master_warga tidak boleh memiliki kolom fisik usia_bulan");
    assert.ok(!/\bsasaran_individu\s+String/.test(masterWargaModel), "master_warga tidak boleh memiliki kolom fisik sasaran_individu");

    const laporanContainer = readRepoFile("src/components/bidan/master-warga/laporan-container.tsx");
    assert.ok(!laporanContainer.includes("Bayi (0–5 bln)"), "Teks lama Bayi (0–5 bln) wajib sudah diganti dinamis");
    assert.ok(!laporanContainer.includes("Balita/Apras (6–71 bln)"), "Teks lama Balita/Apras (6–71 bln) wajib sudah diganti dinamis");

    const statusUsiaContainer = readRepoFile("src/components/bidan/master-warga/status-usia-container.tsx");
    assert.ok(statusUsiaContainer.includes("useRegisterHeaderSync"));
    assert.ok(statusUsiaContainer.includes("Bulan — K2 (Bayi, Balita, Apras)"));
    assert.ok(statusUsiaContainer.includes("Tahun — K2 (Anak, Remaja)"));
    assert.ok(statusUsiaContainer.includes("Tahun — K3 (Dewasa, Lansia)"));
    assert.ok(statusUsiaContainer.includes("Kembalikan ke Default Posyandu ILP"));
  });
});
