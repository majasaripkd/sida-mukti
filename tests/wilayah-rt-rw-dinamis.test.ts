/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import assert from "node:assert/strict";
import test from "node:test";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
  matchesRtFilter,
  matchesRtRwFilter,
  matchesRwFilter,
  normalizeKodeWilayah,
  parseRtRwParts,
  sortKodeWilayah,
  type WilayahOptionsPayload,
} from "../src/lib/wilayah-config";
import {
  createWilayahSchema,
  deleteWilayahSchema,
} from "../src/lib/validations/wilayah";
import {
  formatCanonicalPdfFilename,
  formatFilenameWargaBelumSkrining,
  isCanonicalPdfFilename,
} from "../src/lib/pdf";
import { verifyDatabaseSafety } from "./safety-sensor";

test("Wilayah RT/RW Dinamis & Filter RT Berjenjang (sida_mukti_test)", async (t) => {
  verifyDatabaseSafety();

  const { default: prisma } = await import("../src/lib/prisma");
  const { buildRwSnapshotFilter } = await import("../src/server/laporan");
  const { formatNamaFileExcel } = await import("../src/server/excel");
  const {
    WilayahValidationError,
    assertRtRwSelectable,
    createWilayahItem,
    deleteWilayahItem,
    getWilayahOptions,
    invalidateWilayahCache,
    previewWilayahImpact,
    updateWilayahItem,
  } = await import("../src/server/wilayah");
  const { listWarga } = await import("../src/server/warga");

  await t.test("1. Helper murni: parsing presisi & pencegahan salah cocok RT vs RW", () => {
    assert.deepEqual(parseRtRwParts("01/05"), { rt: "01", rw: "05" });
    assert.deepEqual(parseRtRwParts("2/6"), { rt: "02", rw: "06" });
    assert.deepEqual(parseRtRwParts("RW 06"), { rt: null, rw: "06" });
    assert.equal(normalizeKodeWilayah("6"), "06");
    assert.equal(normalizeKodeWilayah("00"), null);
    assert.equal(normalizeKodeWilayah("100"), null);
    assert.deepEqual(sortKodeWilayah(["10", "02", "06", "01"]), [
      "01",
      "02",
      "06",
      "10",
    ]);

    // RT 01 TIDAK BOLEH salah cocok dengan RW 01 (02/01)
    assert.equal(matchesRtFilter("01/05", "01"), true);
    assert.equal(matchesRtFilter("02/01", "01"), false);
    assert.equal(matchesRtFilter("01", "01"), false);
    assert.equal(matchesRwFilter("02/01", "01"), true);
    assert.equal(matchesRtRwFilter("01/06", "06", "01"), true);
    assert.equal(matchesRtRwFilter("02/06", "06", "01"), false);
  });

  await t.test("2. Helper cascading dropdown RT berdasarkan RW terpilih", () => {
    const samplePayload: WilayahOptionsPayload = {
      rw_list: [
        {
          kode_rw: "01",
          label: "RW 01",
          urutan: 1,
          is_active: true,
          daftar_rt: [
            { kode_rt: "01", kode_rw: "01", rt_rw: "01/01", is_active: true },
            { kode_rt: "02", kode_rw: "01", rt_rw: "02/01", is_active: true },
          ],
        },
        {
          kode_rw: "06",
          label: "RW 06",
          urutan: 6,
          is_active: true,
          daftar_rt: [
            { kode_rt: "02", kode_rw: "06", rt_rw: "02/06", is_active: true },
            { kode_rt: "03", kode_rw: "06", rt_rw: "03/06", is_active: true },
          ],
        },
        {
          kode_rw: "07",
          label: "RW 07",
          urutan: 7,
          is_active: false,
          is_historical_only: true,
          daftar_rt: [
            {
              kode_rt: "04",
              kode_rw: "07",
              rt_rw: "04/07",
              is_active: false,
              is_historical_only: true,
            },
          ],
        },
      ],
      active_rw_codes: ["01", "06"],
      all_rw_codes: ["01", "06", "07"],
      all_rt_codes: ["01", "02", "03", "04"],
      rt_by_rw: { "01": ["01", "02"], "06": ["02", "03"], "07": ["04"] },
      active_rt_by_rw: { "01": ["01", "02"], "06": ["02", "03"], "07": [] },
      include_historical: true,
      timestamp: new Date().toISOString(),
    };

    const rwActiveOpts = buildRwFilterOptions(samplePayload);
    assert.ok(rwActiveOpts.some((o) => o.value === "06"));

    // Semua RW -> gabungan RT unik (01, 02, 03, 04 historis)
    const allRtOpts = buildRtFilterOptions(samplePayload, "");
    assert.deepEqual(
      allRtOpts.map((o) => o.value),
      ["", "01", "02", "03", "04"],
    );

    // RW 06 spesifik -> hanya RT 02 & RT 03
    const rw06RtOpts = buildRtFilterOptions(samplePayload, "06");
    assert.deepEqual(
      rw06RtOpts.map((o) => o.value),
      ["", "02", "03"],
    );
  });

  await t.test("3. Validasi Zod, PDF dinamis, Excel opsional RT, dan filter snapshot", () => {
    const parsedRw = createWilayahSchema.parse({
      tipe: "RW",
      kode_rw: "6",
      rt_awal: ["1", "2"],
    });
    assert.equal(parsedRw.kode_rw, "06");
    if (parsedRw.tipe === "RW") {
      assert.deepEqual(parsedRw.rt_awal, ["01", "02"]);
    }

    assert.equal(
      createWilayahSchema.safeParse({ tipe: "RW", kode_rw: "00" }).success,
      false,
    );
    assert.equal(
      deleteWilayahSchema.safeParse({
        tipe: "RW",
        kode_rw: "06",
        reassign_ke_rt_rw: "01/06",
      }).success,
      false,
    );

    assert.equal(formatCanonicalPdfFilename("06"), "Posyandu_Sida_Mukti_RW_06.pdf");
    assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_06.pdf"), true);
    assert.ok(
      formatFilenameWargaBelumSkrining("06", 2026).startsWith(
        "Daftar_Warga_Belum_Melakukan_Skrining_RW_06_2026.pdf",
      ),
    );

    // Excel kompatibel lama saat tanpa rt, dan menambahkan _RT_XX saat rt dikirim
    assert.equal(
      formatNamaFileExcel({
        jenis_file: "Tabel_Rekapitulasi",
        sasaran: "Dewasa-Lansia",
        rw: "06",
        bulan: "Agustus",
        tahun: 2026,
      }),
      "Tabel_Rekapitulasi_Dewasa-Lansia_RW_06_Agustus_2026.xlsx",
    );
    assert.equal(
      formatNamaFileExcel({
        jenis_file: "Tabel_Rekapitulasi",
        sasaran: "Dewasa-Lansia",
        rw: "06",
        rt: "02",
        bulan: "Agustus",
        tahun: 2026,
      }),
      "Tabel_Rekapitulasi_Dewasa-Lansia_RW_06_RT_02_Agustus_2026.xlsx",
    );

    // buildRwSnapshotFilter("SEMUA") tidak lagi hardcode 01–05
    assert.deepEqual(buildRwSnapshotFilter("SEMUA"), {
      rt_rw_snapshot: { not: "" },
    });
    assert.deepEqual(buildRwSnapshotFilter("SEMUA", "01"), {
      OR: [
        { rt_rw_snapshot: { startsWith: "01/" } },
        { rt_rw_snapshot: { startsWith: "1/" } },
      ],
    });
    assert.deepEqual(buildRwSnapshotFilter("06", "02"), {
      rt_rw_snapshot: { in: ["02/06", "2/06", "02/6", "2/6"] },
    });
  });

  await t.test("4. Integrasi DB aman (sida_mukti_test): tambah RW/RT, filter presisi, soft vs hard delete, reassign, audit & cleanup", async () => {
    const testRw = "98";
    const testNik = "3398010190009988";
    const testKk = "3398010190000001";
    let createdWargaId: number | null = null;
    const beforeAudit = await prisma.riwayat_perubahan_wilayah.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });
    const beforeLog = await prisma.log_aktivitas.findFirst({
      orderBy: { id: "desc" },
      select: { id: true },
    });

    try {
      // Pastikan test RW bersih terlebih dahulu jika ada sisa run sebelumnya
      await prisma.master_warga.deleteMany({ where: { nik: testNik } });
      const oldRw = await prisma.wilayah_rw.findUnique({ where: { kode_rw: testRw } });
      if (oldRw) {
        await prisma.wilayah_rt.deleteMany({ where: { rw_id: oldRw.id } });
        await prisma.wilayah_rw.delete({ where: { id: oldRw.id } });
      }
      invalidateWilayahCache();

      // 4.1 Tambah RW 98 beserta RT 01 & 02
      const created = await createWilayahItem(
        { tipe: "RW", kode_rw: testRw, label: "RW 98 Uji", rt_awal: ["01", "02"] },
        { actorModule: "Bidan", namaAktorSnapshot: "Tester Otomatis" },
      );
      assert.equal(created.mode, "CREATED");

      const opts = await getWilayahOptions({ bypassCache: true });
      assert.ok(opts.active_rw_codes.includes(testRw));
      assert.deepEqual(opts.active_rt_by_rw[testRw], ["01", "02"]);

      // 4.2 Buat 1 warga uji di 01/98
      const warga = await prisma.master_warga.create({
        data: {
          nik: testNik,
          nama: "Warga Uji Wilayah 98",
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date("1995-01-15"),
          no_kk: testKk,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "01/98",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaId = warga.id;

      // 4.3 Filter presisi: rt="01", rw="98" cocok; rt="98" TIDAK boleh cocok dengan RW 98
      const matched = await listWarga({ rw: testRw, rt: "01", query: "Warga Uji Wilayah 98" });
      assert.equal(matched.length, 1);
      assert.equal(matched[0]!.nik, testNik);

      const wrongRtMatch = await listWarga({ rt: testRw, query: "Warga Uji Wilayah 98" });
      assert.equal(wrongRtMatch.length, 0);

      // 4.4 Preview & Hapus Aman RT 01/98 (ada referensi -> wajib SOFT_DELETE)
      const prevUsed = await previewWilayahImpact({
        tipe: "RT",
        kode_rw: testRw,
        kode_rt: "01",
        aksi: "HAPUS",
        hanya_warga_aktif: true,
      });
      assert.equal(prevUsed.can_hard_delete, false);
      assert.equal(prevUsed.mode_eksekusi, "SOFT_DELETE");
      assert.ok(prevUsed.referensi.master_warga_aktif >= 1);

      const delUsed = await deleteWilayahItem(
        { tipe: "RT", kode_rw: testRw, kode_rt: "01", hanya_warga_aktif: true },
        { actorModule: "Bidan", namaAktorSnapshot: "Tester Otomatis" },
      );
      assert.equal(delUsed.mode, "SOFT_DELETE");

      const rt01Row = await prisma.wilayah_rt.findUnique({
        where: { kode_rw_kode_rt: { kode_rw: testRw, kode_rt: "01" } },
      });
      assert.ok(rt01Row, "RT dengan referensi tidak boleh terhapus permanen");
      assert.equal(rt01Row!.is_active, false);

      // 4.5 assertRtRwSelectable wajib menolak RT nonaktif
      await assert.rejects(
        () => assertRtRwSelectable("01/98"),
        WilayahValidationError,
      );

      // 4.6 Preview & Hapus Aman RT 02/98 (0 referensi -> wajib HARD_DELETE)
      const prevEmpty = await previewWilayahImpact({
        tipe: "RT",
        kode_rw: testRw,
        kode_rt: "02",
        aksi: "HAPUS",
        hanya_warga_aktif: true,
      });
      assert.equal(prevEmpty.can_hard_delete, true);
      assert.equal(prevEmpty.mode_eksekusi, "HARD_DELETE");

      const delEmpty = await deleteWilayahItem(
        { tipe: "RT", kode_rw: testRw, kode_rt: "02", hanya_warga_aktif: true },
        { actorModule: "Bidan", namaAktorSnapshot: "Tester Otomatis" },
      );
      assert.equal(delEmpty.mode, "HARD_DELETE");

      const rt02Row = await prisma.wilayah_rt.findUnique({
        where: { kode_rw_kode_rt: { kode_rw: testRw, kode_rt: "02" } },
      });
      assert.equal(rt02Row, null, "RT tanpa referensi harus terhapus permanen");

      // 4.7 Pindah massal (reassign) warga aktif dari 01/98 ke 01/05
      const reassignRes = await updateWilayahItem(
        {
          aksi: "REASSIGN_WARGA",
          dari_rt_rw: "01/98",
          ke_rt_rw: "01/05",
          hanya_warga_aktif: true,
          nonaktifkan_asal: false,
        },
        { actorModule: "Bidan", namaAktorSnapshot: "Tester Otomatis" },
      );
      assert.equal(reassignRes.jumlah_warga_dipindah, 1);

      const movedWarga = await prisma.master_warga.findUnique({
        where: { id: warga.id },
        select: { rt_rw: true },
      });
      assert.equal(movedWarga?.rt_rw, "01/05");

      // 4.8 Verifikasi audit log tercatat
      const auditCount = await prisma.riwayat_perubahan_wilayah.count({
        where: beforeAudit ? { id: { gt: beforeAudit.id } } : {},
      });
      assert.ok(auditCount >= 4, "Seluruh mutasi wilayah wajib tercatat di audit log");
    } finally {
      // Pembersihan tuntas seluruh data uji
      if (createdWargaId !== null) {
        await prisma.snapshot_sasaran_bulanan.deleteMany({
          where: { warga_id: createdWargaId },
        });
        await prisma.master_warga.deleteMany({ where: { id: createdWargaId } });
      }
      await prisma.master_warga.deleteMany({ where: { nik: testNik } });

      const rwCleanup = await prisma.wilayah_rw.findUnique({
        where: { kode_rw: testRw },
      });
      if (rwCleanup) {
        await prisma.wilayah_rt.deleteMany({ where: { rw_id: rwCleanup.id } });
        await prisma.wilayah_rw.delete({ where: { id: rwCleanup.id } });
      }

      if (beforeAudit) {
        await prisma.riwayat_perubahan_wilayah.deleteMany({
          where: { id: { gt: beforeAudit.id } },
        });
      } else {
        await prisma.riwayat_perubahan_wilayah.deleteMany({});
      }

      if (beforeLog) {
        await prisma.log_aktivitas.deleteMany({
          where: { id: { gt: beforeLog.id } },
        });
      } else {
        await prisma.log_aktivitas.deleteMany({
          where: { nama_aktor_snapshot: "Tester Otomatis" },
        });
      }
      invalidateWilayahCache();
    }
  });
});
