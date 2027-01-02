/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { verifyDatabaseSafety } from "./safety-sensor";
import {
  compareRekapPetugas,
  compareRwLabels,
  compareTimestampSafe,
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  formatTerakhirDiubah,
  formatWaktuWibLengkap,
  formatWaktuWibRingkas,
  getPreviousMonthRangeWib,
  getTodayWibDateString,
  normalizeNumericRwLabel,
  parseTimeOrZero,
  shiftDateYmd,
} from "../src/lib/petugas-format";
import { JENIS_FORM_SKRINING_VALUES } from "../src/lib/skrining";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function getRowValues(ws: ExcelJS.Worksheet, rowNum: number): string[] {
  const row = ws.getRow(rowNum);
  const out: string[] = [];
  for (let c = 1; c <= row.cellCount; c++) {
    out.push(String(row.getCell(c).value ?? ""));
  }
  return out;
}

test("Petugas Kader per Shift — Keamanan Cookie, DB, Excel, & Riwayat Petugas", async (t) => {
  verifyDatabaseSafety();
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    signPetugasCookieValue,
    verifyPetugasCookieValue,
  } = await import("../src/server/petugas-aktif");
  const {
    getRegistrationQueues,
  } = await import("../src/server/queue");
  const {
    getRiwayatKunjunganPerForm,
    simpanHasilSkriningK2,
    updateHasilSkriningK2,
  } = await import("../src/server/skrining");
  const {
    buildHasilSkriningExcelWorkbook,
    buildIndividualHasilSkriningExcelWorkbook,
    listHasilSkrining,
  } = await import("../src/server/hasil-skrining");
  const { getRiwayatPetugas } = await import("../src/server/riwayat-petugas");

  await t.test("1. Cookie HMAC-SHA256: validasi tanda tangan, modul, dan tanggal WIB", () => {
    const testSecret = "test-secret-for-petugas-hmac-verification-123456";
    const now = new Date("2026-12-26T03:00:00.000Z"); // 2026-12-26 10:00 WIB
    const todayWib = getTodayWibDateString(now);
    assert.equal(todayWib, "2026-12-26");

    const validPayload = {
      module: "Meja Kluster 2" as const,
      kaderId: 12,
      namaSnapshot: "Siti Aminah",
      tanggalWib: todayWib,
      dipilihPada: now.toISOString(),
    };

    const cookieVal = signPetugasCookieValue(validPayload, testSecret);
    const verified = verifyPetugasCookieValue(cookieVal, "Meja Kluster 2", now, testSecret);
    assert.ok(verified, "Cookie valid wajib lolos verifikasi");
    assert.equal(verified.kaderId, 12);
    assert.equal(verified.namaSnapshot, "Siti Aminah");

    // Cookie K2 tidak boleh dipakai di K3 atau Meja Pendaftaran
    assert.equal(
      verifyPetugasCookieValue(cookieVal, "Meja Kluster 3", now, testSecret),
      null,
      "Cookie K2 wajib ditolak di Meja Kluster 3",
    );
    assert.equal(
      verifyPetugasCookieValue(cookieVal, "Meja Pendaftaran", now, testSecret),
      null,
      "Cookie K2 wajib ditolak di Meja Pendaftaran",
    );

    // Cookie beda hari WIB wajib ditolak
    const tomorrow = new Date("2026-12-26T17:05:00.000Z"); // 2026-12-27 00:05 WIB
    assert.equal(
      verifyPetugasCookieValue(cookieVal, "Meja Kluster 2", tomorrow, testSecret),
      null,
      "Cookie hari sebelumnya wajib ditolak",
    );

    // Cookie dimanipulasi payload-nya wajib ditolak
    const [b64Payload, sig] = cookieVal.split(".");
    const tamperedPayload = Buffer.from(
      JSON.stringify({ ...validPayload, kaderId: 99, namaSnapshot: "Palsu" }),
      "utf8",
    ).toString("base64url");
    assert.equal(
      verifyPetugasCookieValue(`${tamperedPayload}.${sig}`, "Meja Kluster 2", now, testSecret),
      null,
      "Cookie dengan payload dimanipulasi wajib ditolak",
    );

    // Cookie dengan tanda tangan palsu / secret berbeda wajib ditolak
    assert.equal(
      verifyPetugasCookieValue(`${b64Payload}.${sig}x`, "Meja Kluster 2", now, testSecret),
      null,
    );
    assert.equal(
      verifyPetugasCookieValue(cookieVal, "Meja Kluster 2", now, "different-secret"),
      null,
    );
    assert.equal(verifyPetugasCookieValue("invalid", "Meja Kluster 2", now, testSecret), null);
    assert.equal(verifyPetugasCookieValue(null, "Meja Kluster 2", now, testSecret), null);
  });

  await t.test("2. Helper pemformatan badge & label Terakhir Diubah", () => {
    assert.equal(formatRwBadgeLabel("01/03"), "RW 03");
    assert.equal(formatRwBadgeLabel("02/12"), "RW 12");
    assert.equal(formatRwBadgeLabel(null), "-");
    assert.equal(formatKategoriKaderBadge("Kader K2"), "K2");
    assert.equal(formatKategoriKaderBadge("Kader K3"), "K3");
    assert.equal(formatWaktuWibRingkas("2026-12-26T03:15:00.000Z"), "26/12/2026 10:15 WIB");
    assert.equal(
      formatTerakhirDiubah("Ani Lestari", "Meja Kluster 2", "2026-12-26T03:15:00.000Z"),
      "Ani Lestari (Meja Kluster 2) • 26/12/2026 10:15 WIB",
    );
    assert.equal(formatTerakhirDiubah(null, null, null), null);
  });

  await t.test("3. Guard keamanan route handler, action logout, dan struktur UI", () => {
    const petugasApi = readRepoFile("src/app/api/petugas-aktif/route.ts");
    assert.ok(petugasApi.includes("requireAuthenticatedModule()"));
    assert.ok(petugasApi.includes("isPetugasDeskModule"));
    assert.ok(petugasApi.includes("httpOnly: true") || readRepoFile("src/server/petugas-aktif.ts").includes("httpOnly: true"));

    const riwayatApi = readRepoFile("src/app/api/bidan/user/riwayat-petugas/route.ts");
    assert.ok(riwayatApi.includes("requireBidanModule()"));

    const confirmRoute = readRepoFile("src/app/api/queue/registration/[allocationId]/confirm/route.ts");
    assert.ok(confirmRoute.includes('requirePetugasAktifForWrite("Meja Pendaftaran")'));

    const saveRoute = readRepoFile("src/app/api/queue/[queueId]/save/route.ts");
    assert.ok(saveRoute.includes("requirePetugasAktifForWrite(deskModule)"));

    const k2Patch = readRepoFile("src/app/api/skrining/kluster-2/riwayat/route.ts");
    assert.ok(k2Patch.includes('requirePetugasAktifForWrite("Meja Kluster 2")'));

    const k3Patch = readRepoFile("src/app/api/skrining/kluster-3/riwayat/route.ts");
    assert.ok(k3Patch.includes('requirePetugasAktifForWrite("Meja Kluster 3")'));

    const bidanPatch = readRepoFile("src/app/api/bidan/master-warga/skrining/route.ts");
    assert.ok(bidanPatch.includes("resolveNamaBidanAktif"));

    const actionsFile = readRepoFile("src/server/actions.ts");
    assert.ok(actionsFile.includes("clearPetugasAktifCookie()"));
    assert.ok(actionsFile.includes('requirePetugasAktifForWrite("Meja Pendaftaran")'));

    const bidanLayout = readRepoFile("src/app/bidan/layout.tsx");
    const idxRolling = bidanLayout.indexOf('label: "Rolling Tugas"');
    const idxRiwayatPetugas = bidanLayout.indexOf('label: "Riwayat Petugas"');
    assert.ok(idxRolling > 0 && idxRiwayatPetugas > idxRolling);

    const topHeader = readRepoFile("src/components/top-header.tsx");
    assert.ok(topHeader.includes('id="header-ganti-petugas-btn"'));

    const gate = readRepoFile("src/components/forms/queue-screening-gate.tsx");
    assert.ok(gate.includes("Dicatat oleh:"));
    assert.ok(gate.includes("[Ganti]"));

    const riwayatDaftar = readRepoFile("src/components/pendaftaran/riwayat-pendaftaran-container.tsx");
    assert.ok(riwayatDaftar.includes("Petugas Pendaftaran"));
  });

  await t.test("4. Integrasi penuh DB, Excel, Riwayat Petugas, dan onDelete: SetNull di sida_mukti_test", async () => {
    const suffix = String(Date.now()).slice(-6);
    const todayWib = getTodayWibDateString();
    const todayDateUtc = new Date(`${todayWib}T00:00:00.000Z`);
    const createdKaderIds: number[] = [];
    const createdWargaIds: number[] = [];
    const createdRegIds: number[] = [];
    const createdSkriningIds: number[] = [];
    const createdAntreanIds: string[] = [];
    const createdLogIds: bigint[] = [];

    const testKaderDaftarName = `ZZ_KADER_DAFTAR_${suffix}`;
    const testKaderCatatName = `ZZ_KADER_CATAT_${suffix}`;
    const testKaderEditName = `ZZ_KADER_EDIT_${suffix}`;
    const testWargaName = `ZZ_WARGA_PETUGAS_${suffix}`;
    const testBidanName = `ZZ_BIDAN_TEST_${suffix}`;

    try {
      // 1. Seed 3 test kader
      const kaderDaftar = await prisma.kader.create({
        data: {
          nama_kader: testKaderDaftarName,
          rt_rw: "01/02",
          jabatan: "Anggota",
          kategori_kader: "Kader K2",
          urutan_tampil: 991,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderDaftar.id);

      const kaderCatat = await prisma.kader.create({
        data: {
          nama_kader: testKaderCatatName,
          rt_rw: "02/03",
          jabatan: "Anggota",
          kategori_kader: "Kader K2",
          urutan_tampil: 992,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderCatat.id);

      const kaderEdit = await prisma.kader.create({
        data: {
          nama_kader: testKaderEditName,
          rt_rw: "03/04",
          jabatan: "Anggota",
          kategori_kader: "Kader K3",
          urutan_tampil: 993,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderEdit.id);

      // 2. Seed test warga (Balita usia ~2 thn -> Form Bayi/Balita/Apras)
      const warga = await prisma.master_warga.create({
        data: {
          nik: `3303997701${suffix}`,
          nama: testWargaName,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(2024, 5, 10)),
          no_kk: `3303887701${suffix}`,
          status_keluarga: "ANAK",
          status_pernikahan: "BELUM_KAWIN",
          rt_rw: "01/02",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(warga.id);

      // 3. Buat riwayat pendaftaran + antrean hari ini dengan petugas pendaftaran
      const reg = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga.id,
          rt_rw_saat_daftar: "01/02",
          nomor_antrean: `A-9${suffix.slice(-2)}`,
          sasaran_saat_daftar: "Balita",
          status_antrean: "SEDANG_DIPERIKSA",
          tanggal_pendaftaran: todayDateUtc,
          petugas_kader_id: kaderDaftar.id,
          petugas_nama_snapshot: kaderDaftar.nama_kader,
        },
      });
      createdRegIds.push(reg.id);

      const queueNum = 900 + (parseInt(suffix.slice(-2), 10) % 90);
      const antrean = await prisma.antrean.create({
        data: {
          riwayat_pendaftaran_id: reg.id,
          nomor_antrean: queueNum,
          kategori: "KLUSTER_2",
          status: "SEDANG_DIPERIKSA",
          tanggal_operasional: todayDateUtc,
        },
      });
      createdAntreanIds.push(antrean.id);

      // Cek getRegistrationQueues memuat petugasNamaSnapshot
      const todayQueues = await getRegistrationQueues();
      const foundQueue = todayQueues.find((q) => q.registrationId === reg.id);
      assert.ok(foundQueue, "Antrean pendaftaran uji wajib ditemukan");
      assert.equal(foundQueue.petugasNamaSnapshot, testKaderDaftarName);

      // 4. Simpan hasil skrining K2 awal (simulasi pencatat)
      const logCountBeforeSubmit = await prisma.log_aktivitas.count({
        where: { deskripsi_aktivitas: { contains: testWargaName } },
      });

      const saveResult = await simpanHasilSkriningK2(
        {
          payload_utama: {
            riwayat_pendaftaran_id: reg.id,
            warga_id: warga.id,
            tanggal_kunjungan: todayWib,
            kategori_form_skrining: "Form Bayi/Balita/Apras",
            payload_jawaban: {
              berat_badan: 12,
              tinggi_badan: 85,
              edukasi: "Ya",
              deskripsi_edukasi: "Gizi seimbang",
              rujuk: "Tidak",
            },
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
          usia_frontend: 2,
          sudah_terisi_kj_tahun_ini: false,
          payload_kesehatan_jiwa: null,
        } as any,
        {
          queueId: antrean.id,
          pencatatKaderId: kaderCatat.id,
          pencatatNamaSnapshot: kaderCatat.nama_kader,
        },
      );
      assert.equal(saveResult.baris_disimpan, 1);

      const skriningCreated = await prisma.hasil_skrining.findFirstOrThrow({
        where: { warga_id: warga.id, riwayat_pendaftaran_id: reg.id },
      });
      createdSkriningIds.push(skriningCreated.id);

      assert.equal(skriningCreated.pencatat_kader_id, kaderCatat.id);
      assert.equal(skriningCreated.pencatat_nama_snapshot, testKaderCatatName);
      assert.equal(skriningCreated.pengedit_kader_id, null);
      assert.equal(skriningCreated.pengedit_nama_snapshot, null);
      assert.equal(skriningCreated.pengedit_modul, null);
      assert.equal(skriningCreated.diperbarui_pada, null);

      // Pastikan submit awal skrining TIDAK menulis ke log_aktivitas
      const logCountAfterSubmit = await prisma.log_aktivitas.count({
        where: { deskripsi_aktivitas: { contains: testWargaName } },
      });
      assert.equal(
        logCountAfterSubmit,
        logCountBeforeSubmit,
        "Submit awal skrining tidak boleh menulis ke log_aktivitas",
      );

      // 5. Edit oleh kader (simulasi K2) -> pencatat awal TIDAK boleh tertimpa!
      await updateHasilSkriningK2(
        skriningCreated.id,
        { berat_badan: 12.5 },
        kaderEdit.nama_kader,
        "Meja Kluster 2",
        { pengeditKaderId: kaderEdit.id },
      );

      const afterKaderEdit = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: skriningCreated.id },
      });
      assert.equal(afterKaderEdit.pencatat_kader_id, kaderCatat.id, "Pencatat awal wajib tetap utuh");
      assert.equal(afterKaderEdit.pencatat_nama_snapshot, testKaderCatatName);
      assert.equal(afterKaderEdit.pengedit_kader_id, kaderEdit.id);
      assert.equal(afterKaderEdit.pengedit_nama_snapshot, testKaderEditName);
      assert.equal(afterKaderEdit.pengedit_modul, "Meja Kluster 2");
      assert.ok(afterKaderEdit.diperbarui_pada instanceof Date);

      // Pastikan log_aktivitas merekam nama kader asli
      const editLogs = await prisma.log_aktivitas.findMany({
        where: {
          deskripsi_aktivitas: { contains: testWargaName },
          nama_aktor_snapshot: testKaderEditName,
        },
      });
      assert.ok(editLogs.length >= 1, "log_aktivitas wajib merekam nama individu kader pengedit");
      for (const l of editLogs) createdLogIds.push(l.id);

      // 6. Cek getRiwayatKunjunganPerForm & listHasilSkrining
      const historyItems = await getRiwayatKunjunganPerForm(warga.id, "Form Bayi/Balita/Apras");
      assert.equal(historyItems.length, 1);
      assert.equal(historyItems[0]!.petugasPendaftaranNama, testKaderDaftarName);
      assert.equal(historyItems[0]!.pencatatNamaSnapshot, testKaderCatatName);
      assert.equal(historyItems[0]!.pengeditNamaSnapshot, testKaderEditName);
      assert.equal(historyItems[0]!.pengeditModul, "Meja Kluster 2");
      assert.ok(historyItems[0]!.diperbaruiPada);

      const hsList = await listHasilSkrining({
        kategoriForm: "Form Bayi/Balita/Apras",
        tahun: "ALL",
        q: testWargaName,
      });
      assert.equal(hsList.items.length, 1);
      assert.equal(hsList.items[0]!.petugasPendaftaranNama, testKaderDaftarName);
      assert.equal(hsList.items[0]!.pencatatNamaSnapshot, testKaderCatatName);
      assert.equal(hsList.items[0]!.pengeditNamaSnapshot, testKaderEditName);

      // 7. Cek ekspor Excel massal & individu memuat 3 kolom petugas
      const massExport = await buildHasilSkriningExcelWorkbook({
        kategoriForm: "Form Bayi/Balita/Apras",
        tahun: "ALL",
        q: testWargaName,
      });
      const massWs = massExport.workbook.worksheets[0]!;
      const massHeaders = getRowValues(massWs, 7);
      const massData = getRowValues(massWs, 8);
      assert.ok(massHeaders.includes("Petugas Pendaftaran"));
      assert.ok(massHeaders.includes("Kader Pencatat"));
      assert.ok(massHeaders.includes("Terakhir Diubah Oleh"));
      assert.equal(massData[massHeaders.indexOf("Petugas Pendaftaran")], testKaderDaftarName);
      assert.equal(massData[massHeaders.indexOf("Kader Pencatat")], testKaderCatatName);
      assert.ok(massData[massHeaders.indexOf("Terakhir Diubah Oleh")]?.includes(testKaderEditName));

      const indExport = await buildIndividualHasilSkriningExcelWorkbook({
        wargaId: warga.id,
        kategoriForm: "Form Bayi/Balita/Apras",
      });
      const indWs = indExport.workbook.worksheets[0]!;
      const indHeaders = getRowValues(indWs, 15);
      assert.ok(indHeaders.includes("Petugas Pendaftaran"));
      assert.ok(indHeaders.includes("Kader Pencatat"));
      assert.ok(indHeaders.includes("Terakhir Diubah Oleh"));
      // Cari baris yang berisi kunjungan testWarga
      const idxPetugas = indHeaders.indexOf("Petugas Pendaftaran");
      const idxPencatat = indHeaders.indexOf("Kader Pencatat");
      const idxPengedit = indHeaders.indexOf("Terakhir Diubah Oleh");
      let foundIndVisitRow = false;
      for (let r = 16; r <= indWs.rowCount; r++) {
        const vals = getRowValues(indWs, r);
        if (vals[idxPetugas] === testKaderDaftarName) {
          foundIndVisitRow = true;
          assert.equal(vals[idxPencatat], testKaderCatatName);
          assert.ok(vals[idxPengedit]?.includes(testKaderEditName));
        }
      }
      assert.ok(foundIndVisitRow, "Ekspor individu wajib menampilkan baris kunjungan dengan metadata petugas");

      // 8. Edit oleh Bidan -> pengedit_kader_id = null, pencatat tetap utuh
      await updateHasilSkriningK2(
        skriningCreated.id,
        { berat_badan: 12.8 },
        testBidanName,
        "Bidan",
        { pengeditKaderId: null },
      );

      const bidanLogs = await prisma.log_aktivitas.findMany({
        where: {
          deskripsi_aktivitas: { contains: testWargaName },
          nama_aktor_snapshot: testBidanName,
        },
      });
      for (const l of bidanLogs) createdLogIds.push(l.id);

      const afterBidanEdit = await prisma.hasil_skrining.findUniqueOrThrow({
        where: { id: skriningCreated.id },
      });
      assert.equal(afterBidanEdit.pengedit_kader_id, null);
      assert.equal(afterBidanEdit.pengedit_nama_snapshot, testBidanName);
      assert.equal(afterBidanEdit.pengedit_modul, "Bidan");
      assert.equal(afterBidanEdit.pencatat_nama_snapshot, testKaderCatatName);

      // 9. Cek getRiwayatPetugas lintas meja & filter peran
      const rpAll = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: testWargaName,
      });
      assert.equal(rpAll.summary.totalPendaftaran, 1);
      assert.equal(rpAll.summary.totalPencatatan, 1);
      assert.equal(rpAll.summary.totalKoreksi, 1);
      assert.equal(rpAll.summary.totalKaderAktif, 2); // kaderDaftar + kaderCatat (Bidan tidak dihitung kader)

      const rpDaftar = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        peran: "MEJA_PENDAFTARAN",
        q: testWargaName,
      });
      assert.equal(rpDaftar.aktivitas.total, 1);
      assert.equal(rpDaftar.aktivitas.items[0]!.aksi, "Pendaftaran");

      const rpBidan = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        peran: "BIDAN_EDIT",
        q: testWargaName,
      });
      assert.equal(rpBidan.aktivitas.total, 1);
      assert.equal(rpBidan.aktivitas.items[0]!.namaPetugas, testBidanName);
      assert.equal(rpBidan.aktivitas.items[0]!.isBidan, true);

      // 10. Cek onDelete: SetNull — hapus kaderDaftar & pastikan snapshot nama tetap aman!
      await prisma.kader.delete({ where: { id: kaderDaftar.id } });
      const idxDeleted = createdKaderIds.indexOf(kaderDaftar.id);
      if (idxDeleted >= 0) createdKaderIds.splice(idxDeleted, 1);

      const regAfterDelete = await prisma.riwayat_pendaftaran.findUniqueOrThrow({
        where: { id: reg.id },
      });
      assert.equal(regAfterDelete.petugas_kader_id, null, "FK wajib menjadi NULL saat kader dihapus");
      assert.equal(
        regAfterDelete.petugas_nama_snapshot,
        testKaderDaftarName,
        "Snapshot nama petugas wajib tetap tersimpan permanen",
      );
    } finally {
      // Cleanup seluruh data pengujian di sida_mukti_test
      if (createdLogIds.length > 0) {
        await prisma.log_aktivitas.deleteMany({
          where: { id: { in: createdLogIds } },
        });
      }
      await prisma.log_aktivitas.deleteMany({
        where: {
          OR: [
            { deskripsi_aktivitas: { contains: testWargaName } },
            { nama_aktor_snapshot: { in: [testKaderDaftarName, testKaderCatatName, testKaderEditName, testBidanName] } },
          ],
        },
      });
      if (createdSkriningIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({
          where: { id: { in: createdSkriningIds } },
        });
      }
      if (createdAntreanIds.length > 0) {
        await prisma.event_sinkronisasi_antrean.deleteMany({
          where: { antrean_id: { in: createdAntreanIds } },
        });
        await prisma.antrean.deleteMany({
          where: { id: { in: createdAntreanIds } },
        });
      }
      if (createdRegIds.length > 0) {
        await prisma.alokasi_nomor_antrean.deleteMany({
          where: { riwayat_pendaftaran_id: { in: createdRegIds } },
        });
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: createdRegIds } },
        });
      }
      if (createdWargaIds.length > 0) {
        await prisma.master_warga.deleteMany({
          where: { id: { in: createdWargaIds } },
        });
      }
      if (createdKaderIds.length > 0) {
        await prisma.kader.deleteMany({
          where: { id: { in: createdKaderIds } },
        });
      }
    }
  });

  await t.test("5. Log Autentikasi nama asli Bidan, Opsi 1 shift kader, & tampilan nama utuh tanpa truncate", async () => {
    const { resolveNamaBidanAktif } = await import("../src/server/petugas-aktif");
    const { recordLogAktivitas, getLogAktivitasPaginated } = await import(
      "../src/server/log-aktivitas"
    );

    // 5.1 loginAction memakai resolveNamaBidanAktif("Bidan Desa") khusus modul Bidan
    const actionsFile = readRepoFile("src/server/actions.ts");
    assert.ok(actionsFile.includes("resolveNamaBidanAktif"));
    const loginFnMatch = actionsFile.match(/export async function loginAction[\s\S]*?export async function logoutAction/);
    assert.ok(loginFnMatch, "Fungsi loginAction harus ditemukan");
    const loginFnSource = loginFnMatch[0];
    assert.ok(
      loginFnSource.includes('account.nama_modul === "Bidan"') &&
        loginFnSource.includes('resolveNamaBidanAktif("Bidan Desa")'),
      "loginAction wajib memakai resolveNamaBidanAktif('Bidan Desa') untuk modul Bidan",
    );
    assert.ok(
      loginFnSource.includes("`Akun ${account.nama_modul}`"),
      "loginAction wajib tetap mencatat akun meja bersama untuk login awal meja kader",
    );
    assert.ok(
      !/nama_aktor_snapshot:\s*account\.nama_modul\s*===\s*"Bidan"\s*\?\s*"Bidan Desa"/.test(
        loginFnSource,
      ),
      "loginAction tidak boleh lagi menuliskan 'Bidan Desa' secara hardcoded tanpa resolveNamaBidanAktif",
    );

    // 5.2 POST /api/petugas-aktif menerapkan Opsi 1 (mulai bertugas, ganti petugas, anti-duplikat)
    const petugasApi = readRepoFile("src/app/api/petugas-aktif/route.ts");
    const postIdx = petugasApi.indexOf("export async function POST");
    const deleteIdx = petugasApi.indexOf("export async function DELETE");
    assert.ok(postIdx > 0 && deleteIdx > postIdx);
    const postSource = petugasApi.slice(postIdx, deleteIdx);

    const prevReadIdx = postSource.indexOf("verifyAndResolvePetugasAktif(authorization.module)");
    const setCookieIdx = postSource.indexOf("await setPetugasAktifCookie(payload)");
    assert.ok(
      prevReadIdx > 0 && setCookieIdx > prevReadIdx,
      "Petugas aktif sebelumnya wajib dibaca sebelum cookie petugas baru disimpan",
    );
    assert.ok(
      postSource.includes("recordLogAktivitas(") &&
        postSource.includes('kategori_aktivitas: "Autentikasi"') &&
        postSource.includes('jenis_ikon_status: "Info"') &&
        postSource.includes(
          "Mulai bertugas (konfirmasi petugas shift) di modul ${authorization.module}",
        ) &&
        postSource.includes(
          "Ganti petugas shift di modul ${authorization.module} (dari ${previous.namaSnapshot} ke ${namaKader})",
        ) &&
        postSource.includes("else if (previous.kaderId !== kader.id)"),
      "POST /api/petugas-aktif wajib mencatat Mulai bertugas, Ganti petugas shift, dan mencegah duplikat bila kader sama",
    );

    // 5.3 LogAktivitasTab merender nama aktor utuh tanpa truncate / text-ellipsis / overflow-hidden / line-clamp-
    const logTabSource = readRepoFile("src/components/bidan/user/log-aktivitas-tab.tsx");
    const actorBlockMatch = logTabSource.match(
      /\{\/\* Snapshot Identitas Aktor[\s\S]*?\{log\.nama_aktor_snapshot\}[\s\S]*?<\/span>\s*<\/span>/,
    );
    assert.ok(actorBlockMatch, "Blok render log.nama_aktor_snapshot wajib ditemukan");
    const actorBlock = actorBlockMatch[0];
    const outerSpanMatch = actorBlock.match(/<span className="([^"]+)">/);
    assert.ok(outerSpanMatch, "Wrapper nama aktor wajib ditemukan");
    const outerSpanClasses = outerSpanMatch[1]!;
    assert.ok(!outerSpanClasses.includes("shrink-0"), "Wrapper nama aktor tidak boleh memakai shrink-0");
    assert.ok(
      outerSpanClasses.includes("min-w-0") &&
        outerSpanClasses.includes("max-w-full") &&
        outerSpanClasses.includes("items-start") &&
        outerSpanClasses.includes("sm:items-center"),
      "Wrapper nama aktor wajib memakai min-w-0 max-w-full items-start sm:items-center",
    );
    for (const forbidden of ["truncate", "text-ellipsis", "overflow-hidden", "line-clamp-"]) {
      assert.ok(
        !actorBlock.includes(forbidden),
        `Blok nama aktor tidak boleh mengandung '${forbidden}'`,
      );
    }
    assert.ok(
      actorBlock.includes("break-words") &&
        actorBlock.includes("whitespace-normal") &&
        actorBlock.includes("leading-snug"),
      "Teks nama aktor wajib memakai break-words whitespace-normal leading-snug",
    );

    // 5.4 BidanAccountMenu memakai namaBidan (fallback 'Bidan Desa') secara utuh tanpa truncate
    const accountMenu = readRepoFile("src/components/bidan/bidan-account-menu.tsx");
    assert.ok(
      accountMenu.includes("const displayNamaBidan = trimmedNamaBidan || 'Bidan Desa';") ||
        accountMenu.includes("namaBidan?.trim() || 'Bidan Desa'"),
      "BidanAccountMenu wajib memiliki fallback displayNamaBidan 'Bidan Desa'",
    );
    assert.ok(
      !accountMenu.includes("Admin · Bidan Desa"),
      "Tooltip collapsed tidak boleh lagi memakai teks statis 'Admin · Bidan Desa'",
    );
    assert.ok(
      !accountMenu.includes("Menu akun Admin Bidan Desa"),
      "aria-label tombol menu akun tidak boleh lagi memakai teks statis 'Admin Bidan Desa'",
    );
    assert.equal(
      (accountMenu.match(/aria-label=\{`Menu akun \$\{displayNamaBidan\}/g) ?? []).length,
      2,
      "aria-label desktop dan mobile wajib memakai displayNamaBidan",
    );

    // Cek tombol footer desktop
    const desktopBtnMatch = accountMenu.match(
      /id="bidan-avatar-menu-btn"[\s\S]*?<ChevronsUpDown/,
    );
    assert.ok(desktopBtnMatch, "Blok tombol footer desktop #bidan-avatar-menu-btn wajib ditemukan");
    assert.ok(desktopBtnMatch[0].includes("{displayNamaBidan}"));
    assert.ok(!desktopBtnMatch[0].includes("truncate"));
    assert.ok(
      desktopBtnMatch[0].includes("break-words") &&
        desktopBtnMatch[0].includes("whitespace-normal") &&
        desktopBtnMatch[0].includes("leading-snug"),
      "Nama Bidan pada footer sidebar wajib memakai break-words whitespace-normal leading-snug",
    );
    assert.ok(
      desktopBtnMatch[0].includes("showBidanRoleLabel") &&
        desktopBtnMatch[0].includes("Bidan Desa"),
      "Sublabel 'Bidan Desa' hanya boleh muncul saat nama asli Bidan terisi",
    );

    // Cek tooltip mode collapsed
    const tooltipMatch = accountMenu.match(/role="tooltip"[\s\S]*?<\/div>/);
    assert.ok(tooltipMatch, "Tooltip collapsed wajib ditemukan");
    assert.ok(tooltipMatch[0].includes("{displayNamaBidan}"));
    assert.ok(!tooltipMatch[0].includes("truncate"));

    // Cek header popover desktop & bottom-sheet mobile
    const headerMatch = accountMenu.match(
      /\{\/\* Header ringkas identitas Bidan \*\/\}[\s\S]*?<div className="my-1\.5 border-t/,
    );
    assert.ok(headerMatch, "Header ringkas identitas Bidan pada menu akun wajib ditemukan");
    assert.ok(headerMatch[0].includes("{displayNamaBidan}"));
    assert.ok(!headerMatch[0].includes("truncate"));
    assert.ok(
      headerMatch[0].includes("break-words") &&
        headerMatch[0].includes("whitespace-normal") &&
        headerMatch[0].includes("leading-snug"),
      "Header popover/bottom-sheet wajib menampilkan nama Bidan utuh tanpa truncate",
    );
    assert.ok(
      headerMatch[0].includes("showBidanRoleLabel") &&
        headerMatch[0].includes("Bidan Desa"),
      "Sublabel 'Bidan Desa' pada header popover/bottom-sheet tidak boleh dobel saat fallback",
    );

    // 5.5 Pengujian pencatatan log Autentikasi ke DB laboratorium sida_mukti_test & pembersihan
    const suffix = String(Date.now()).slice(-6);
    const createdLogIds: bigint[] = [];
    const marker = `ZZ_SHIFT_LOG_${suffix}`;
    const longKaderA = `ZZ_KADER_A_${suffix}_NAMA_SANGAT_PANJANG_UNTUK_UJI_TAMPILAN_UTUH_POSYANDU_SIDA_MUKTI_MAJASARI_RW01`.slice(
      0,
      100,
    );
    const longKaderB = `ZZ_KADER_B_${suffix}_PENGGANTI_SHIFT_NAMA_PANJANG_UNTUK_UJI_LOG_AUTENTIKASI_MEJA_K2_MAJASARI`.slice(
      0,
      100,
    );

    try {
      // Pastikan resolveNamaBidanAktif konsisten dengan record tabel bidan di sida_mukti_test
      const bidanRow = await prisma.bidan.findFirst({
        select: { nama_bidan: true },
        orderBy: { id: "asc" },
      });
      const resolvedBidan = await resolveNamaBidanAktif("Bidan Desa");
      const expectedBidan = bidanRow?.nama_bidan?.trim().slice(0, 100) || "Bidan Desa";
      assert.equal(resolvedBidan, expectedBidan);

      // Kasus A: Konfirmasi petugas shift pertama kali
      const logA = await recordLogAktivitas({
        kategori_aktivitas: "Autentikasi",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: longKaderA,
        jabatan_aktor_snapshot: "Meja Kluster 2",
        deskripsi_aktivitas: `Mulai bertugas (konfirmasi petugas shift) di modul Meja Kluster 2 [${marker}]`,
      });
      assert.ok(logA, "Log Kasus A (mulai bertugas) wajib tersimpan di sida_mukti_test");
      createdLogIds.push(BigInt(logA.id));
      assert.equal(logA.nama_aktor_snapshot, longKaderA);
      assert.equal(logA.kategori_aktivitas, "Autentikasi");
      assert.equal(logA.jenis_ikon_status, "Info");

      // Kasus B: Ganti petugas shift (kader berbeda)
      const logB = await recordLogAktivitas({
        kategori_aktivitas: "Autentikasi",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: longKaderB,
        jabatan_aktor_snapshot: "Meja Kluster 2",
        deskripsi_aktivitas: `Ganti petugas shift di modul Meja Kluster 2 (dari ${longKaderA} ke ${longKaderB}) [${marker}]`,
      });
      assert.ok(logB, "Log Kasus B (ganti petugas) wajib tersimpan di sida_mukti_test");
      createdLogIds.push(BigInt(logB.id));
      assert.equal(logB.nama_aktor_snapshot, longKaderB);
      assert.ok(logB.deskripsi_aktivitas.includes(longKaderA));
      assert.ok(logB.deskripsi_aktivitas.includes(longKaderB));

      // Verifikasi pembacaan ulang lewat getLogAktivitasPaginated (filter Autentikasi & nama panjang utuh)
      const fetched = await getLogAktivitasPaginated({
        kategori: "Autentikasi",
        search: marker,
        limit: 10,
      });
      assert.equal(fetched.totalCount, 2);
      assert.ok(fetched.items.some((item) => item.nama_aktor_snapshot === longKaderA));
      assert.ok(fetched.items.some((item) => item.nama_aktor_snapshot === longKaderB));
    } finally {
      if (createdLogIds.length > 0) {
        await prisma.log_aktivitas.deleteMany({
          where: { id: { in: createdLogIds } },
        });
      }
      await prisma.log_aktivitas.deleteMany({
        where: { deskripsi_aktivitas: { contains: marker } },
      });
      const remaining = await prisma.log_aktivitas.count({
        where: { deskripsi_aktivitas: { contains: marker } },
      });
      assert.equal(remaining, 0, "Data pengujian log Autentikasi di sida_mukti_test wajib bersih");
    }
  });

  await t.test("6. Helper murni waktu lengkap, timestamp aman, shortcut periode, RW, sorting tie-breaker & guard struktur", () => {
    // 6.1 formatWaktuWibLengkap (termasuk tengah malam hourCycle h23)
    assert.equal(
      formatWaktuWibLengkap("2026-12-26T03:15:42.000Z"),
      "26/12/2026 10:15:42 WIB",
    );
    assert.equal(
      formatWaktuWibLengkap("2026-12-25T17:00:05.000Z"),
      "26/12/2026 00:00:05 WIB",
    );
    assert.equal(formatWaktuWibLengkap("bukan-tanggal"), null);
    assert.equal(formatWaktuWibLengkap(null), null);

    // 6.2 parseTimeOrZero & compareTimestampSafe (invalid selalu paling bawah)
    assert.equal(parseTimeOrZero("invalid"), 0);
    assert.equal(parseTimeOrZero(null), 0);
    assert.equal(parseTimeOrZero("2026-12-26T03:00:00.000Z"), Date.parse("2026-12-26T03:00:00.000Z"));
    assert.equal(compareTimestampSafe("invalid", "2026-12-26T03:00:00.000Z", "desc"), 1);
    assert.equal(compareTimestampSafe("invalid", "2026-12-26T03:00:00.000Z", "asc"), 1);
    assert.equal(compareTimestampSafe("2026-12-26T03:00:00.000Z", "invalid", "asc"), -1);
    assert.equal(compareTimestampSafe("invalid-a", "invalid-b", "desc"), 0);

    // 6.3 shiftDateYmd & getPreviousMonthRangeWib (lintas tahun & tahun kabisat)
    assert.equal(shiftDateYmd("2026-12-27", -6), "2026-12-21");
    assert.equal(shiftDateYmd("2026-12-27", -29), "2026-11-28");
    assert.equal(shiftDateYmd("2026-01-03", -5), "2025-12-29");
    assert.deepEqual(getPreviousMonthRangeWib("2026-12-27"), {
      startDate: "2026-11-01",
      endDate: "2026-11-30",
    });
    assert.deepEqual(getPreviousMonthRangeWib("2026-01-15"), {
      startDate: "2025-12-01",
      endDate: "2025-12-31",
    });
    assert.deepEqual(getPreviousMonthRangeWib("2024-03-10"), {
      startDate: "2024-02-01",
      endDate: "2024-02-29",
    });

    // 6.4 Normalisasi & pengurutan RW numerik
    assert.equal(normalizeNumericRwLabel("3"), "RW 03");
    assert.equal(normalizeNumericRwLabel("rw 2"), "RW 02");
    assert.equal(normalizeNumericRwLabel("RW 12"), "RW 12");
    assert.equal(normalizeNumericRwLabel("<script>"), null);
    assert.deepEqual(
      ["RW 10", "RW 02", "RW 1", "RW 03"].sort(compareRwLabels),
      ["RW 1", "RW 02", "RW 03", "RW 10"],
    );

    // 6.5 Tie-breaker deterministik compareRekapPetugas & invalid timestamp selalu bawah
    const sample = [
      {
        nama: "Budi",
        jumlahPendaftaran: 2,
        jumlahSkriningDicatat: 1,
        jumlahEdit: 0,
        totalAksi: 3,
        terakhirBertugas: "2026-12-26T10:00:00.000Z",
      },
      {
        nama: "Ani",
        jumlahPendaftaran: 2,
        jumlahSkriningDicatat: 1,
        jumlahEdit: 0,
        totalAksi: 3,
        terakhirBertugas: "2026-12-26T10:00:00.000Z",
      },
      {
        nama: "Citra",
        jumlahPendaftaran: 0,
        jumlahSkriningDicatat: 1,
        jumlahEdit: 0,
        totalAksi: 1,
        terakhirBertugas: "2026-12-26T12:00:00.000Z",
      },
      {
        nama: "Dedi",
        jumlahPendaftaran: 5,
        jumlahSkriningDicatat: 0,
        jumlahEdit: 0,
        totalAksi: 5,
        terakhirBertugas: "invalid-date",
      },
    ];

    const byTerakhirDesc = [...sample].sort((a, b) =>
      compareRekapPetugas(a, b, "terakhirBertugas", "desc"),
    );
    assert.deepEqual(
      byTerakhirDesc.map((r) => r.nama),
      ["Citra", "Ani", "Budi", "Dedi"],
    );

    const byTerakhirAsc = [...sample].sort((a, b) =>
      compareRekapPetugas(a, b, "terakhirBertugas", "asc"),
    );
    assert.deepEqual(
      byTerakhirAsc.map((r) => r.nama),
      ["Ani", "Budi", "Citra", "Dedi"],
    );

    const byTotalDesc = [...sample].sort((a, b) =>
      compareRekapPetugas(a, b, "totalAksi", "desc"),
    );
    assert.deepEqual(
      byTotalDesc.map((r) => r.nama),
      ["Dedi", "Ani", "Budi", "Citra"],
    );

    const byNamaAsc = [...sample].sort((a, b) =>
      compareRekapPetugas(a, b, "nama", "asc"),
    );
    assert.deepEqual(
      byNamaAsc.map((r) => r.nama),
      ["Ani", "Budi", "Citra", "Dedi"],
    );

    // 6.6 Guard struktur API, SSR page, dan UI Riwayat Petugas
    const apiSource = readRepoFile("src/app/api/bidan/user/riwayat-petugas/route.ts");
    assert.ok(apiSource.includes("requireBidanModule()"));
    assert.ok(apiSource.includes("Cache-Control"));
    assert.ok(apiSource.includes("no-store, max-age=0"));
    for (const qKey of ["jenisAksi", "kategori", "rw", "form", "statusKader", "includeBidan", "petugas", "sort", "dir"]) {
      assert.ok(apiSource.includes(`searchParams.get("${qKey}")`), `API harus meneruskan param '${qKey}'`);
    }

    const pageSource = readRepoFile("src/app/bidan/user/riwayat-petugas/page.tsx");
    assert.ok(pageSource.includes("await searchParams"));
    assert.ok(pageSource.includes("Array.isArray"));

    const tabSource = readRepoFile("src/components/bidan/user/riwayat-petugas-tab.tsx");
    assert.ok(tabSource.includes("JENIS_FORM_SKRINING_VALUES"));
    assert.ok(tabSource.includes("formatWaktuWibLengkap"));
    assert.ok(tabSource.includes("window.history.replaceState"));
    assert.ok(tabSource.includes("max={todayWib}"));
    assert.ok(tabSource.includes("aria-sort="));
    assert.ok(tabSource.includes('id="riwayat-petugas-peran"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-jenis-aksi"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-kategori"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-rw"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-form"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-status-kader"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-include-bidan"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-sort"'));
    assert.ok(tabSource.includes('id="riwayat-petugas-search"'));
    assert.ok(!tabSource.includes("btn-toggle-filter-lanjutan"));
    assert.ok(tabSource.includes('placeholder="Nama kader atau warga"'));
    assert.ok(!tabSource.includes('placeholder="Nama kader atau warga..."'));
    assert.ok(tabSource.includes('id="btn-riwayat-petugas-reset-filter"'));
    assert.ok(tabSource.includes('id="chip-filter-petugas-aktif"'));
    assert.ok(tabSource.includes("new Map<string, RiwayatPetugasAktivitasItem>()"));
    assert.ok(tabSource.includes("totalBidanAktif"));
    assert.ok(tabSource.includes("Terhapus"));
    assert.ok(tabSource.includes("Nonaktif"));
    assert.ok(tabSource.includes("pengedit terakhir"));
  });

  await t.test("7. Pengurutan default, filter lanjutan, petugasKey, rename/hapus kader, includeBidan, & edge case di sida_mukti_test", async () => {
    const suffix = `E${String(Date.now()).slice(-6)}`;
    const todayWib = getTodayWibDateString();
    const todayDateUtc = new Date(`${todayWib}T00:00:00.000Z`);
    const createdKaderIds: number[] = [];
    const createdWargaIds: number[] = [];
    const createdRegIds: number[] = [];
    const createdSkriningIds: number[] = [];

    const marker = `ZZ_EDGE_${suffix}`;
    const namaKaderA = `ZZ_K_ALPHA_${suffix}`;
    const namaKaderBRenameOld = `ZZ_K_BETA_LAMA_${suffix}`;
    const namaKaderBRenameNew = `ZZ_K_BETA_BARU_${suffix}`;
    const namaKaderCNonaktif = `ZZ_K_GAMMA_NONAKTIF_${suffix}`;
    const namaKaderDDeleted = `ZZ_K_DELTA_HAPUS_${suffix}`;
    const namaKaderEMirip = `ZZ_K_ALPHA_${suffix}_DUA`;
    const namaBidan = `ZZ_BIDAN_EDGE_${suffix}`;
    const namaWarga1 = `ZZ_WARGA_E1_${suffix}`;
    const namaWarga2 = `ZZ_WARGA_E2_${suffix}`;
    const namaWargaMirip = `${namaKaderA} WARGA`;

    // Timestamp eksplisit dalam rentang todayWib (WIB = UTC+7)
    const t0900 = new Date(`${todayWib}T09:00:10+07:00`);
    const t0930 = new Date(`${todayWib}T09:30:20+07:00`);
    const t1000 = new Date(`${todayWib}T10:00:30+07:00`);
    const t1000Tie = new Date(`${todayWib}T10:00:30+07:00`);
    const t1100 = new Date(`${todayWib}T11:00:40+07:00`);
    const t1200 = new Date(`${todayWib}T12:00:50+07:00`);
    const t1300 = new Date(`${todayWib}T13:00:55+07:00`);

    try {
      const kaderA = await prisma.kader.create({
        data: {
          nama_kader: namaKaderA,
          rt_rw: "01/02",
          jabatan: "Anggota",
          kategori_kader: "Kader K2",
          urutan_tampil: 980,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderA.id);

      const kaderB = await prisma.kader.create({
        data: {
          nama_kader: namaKaderBRenameOld,
          rt_rw: "02/10",
          jabatan: "Anggota",
          kategori_kader: "Kader K3",
          urutan_tampil: 981,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderB.id);

      const kaderC = await prisma.kader.create({
        data: {
          nama_kader: namaKaderCNonaktif,
          rt_rw: "03/02",
          jabatan: "Anggota",
          kategori_kader: "Kader K2",
          urutan_tampil: 982,
          status_keaktifan_kader: "NONAKTIF",
        },
      });
      createdKaderIds.push(kaderC.id);

      const kaderD = await prisma.kader.create({
        data: {
          nama_kader: namaKaderDDeleted,
          rt_rw: "04/05",
          jabatan: "Anggota",
          kategori_kader: "Kader K2",
          urutan_tampil: 983,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderD.id);

      const kaderE = await prisma.kader.create({
        data: {
          nama_kader: namaKaderEMirip,
          rt_rw: "01/02",
          jabatan: "Anggota",
          kategori_kader: "Kader K3",
          urutan_tampil: 984,
          status_keaktifan_kader: "AKTIF",
        },
      });
      createdKaderIds.push(kaderE.id);

      const warga1 = await prisma.master_warga.create({
        data: {
          nik: `3303998801${suffix.slice(-6)}`,
          nama: namaWarga1,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(2024, 2, 1)),
          no_kk: `3303888801${suffix.slice(-6)}`,
          status_keluarga: "ANAK",
          status_pernikahan: "BELUM_KAWIN",
          rt_rw: "01/02",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(warga1.id);

      const warga2 = await prisma.master_warga.create({
        data: {
          nik: `3303998802${suffix.slice(-6)}`,
          nama: namaWarga2,
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date(Date.UTC(1990, 4, 15)),
          no_kk: `3303888802${suffix.slice(-6)}`,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "02/10",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(warga2.id);

      const wargaMirip = await prisma.master_warga.create({
        data: {
          nik: `3303998803${suffix.slice(-6)}`,
          nama: namaWargaMirip,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(1985, 1, 1)),
          no_kk: `3303888803${suffix.slice(-6)}`,
          status_keluarga: "KEPALA_KELUARGA",
          status_pernikahan: "KAWIN",
          rt_rw: "01/02",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(wargaMirip.id);

      // Pendaftaran 1: Kader A (total 2 aksi lebih awal: 09:00 & 09:30)
      const reg1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga1.id,
          rt_rw_saat_daftar: "01/02",
          nomor_antrean: `A-8${suffix.slice(-2)}`,
          sasaran_saat_daftar: "Balita",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: todayDateUtc,
          waktu_daftar: t0900,
          petugas_kader_id: kaderA.id,
          petugas_nama_snapshot: namaKaderA,
        },
      });
      createdRegIds.push(reg1.id);

      // Pendaftaran 2: Kader A lagi pada 09:30 (wargaMirip)
      const reg2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaMirip.id,
          rt_rw_saat_daftar: "01/02",
          nomor_antrean: `B-8${suffix.slice(-2)}`,
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: todayDateUtc,
          waktu_daftar: t0930,
          petugas_kader_id: kaderA.id,
          petugas_nama_snapshot: namaKaderA,
        },
      });
      createdRegIds.push(reg2.id);

      // Pendaftaran 3: Kader E mirip nama Kader A pada 10:00 (tie-breaker dgn skrining kader D)
      const reg3 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: warga2.id,
          rt_rw_saat_daftar: "02/10",
          nomor_antrean: `B-7${suffix.slice(-2)}`,
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: todayDateUtc,
          waktu_daftar: t1000,
          petugas_kader_id: kaderE.id,
          petugas_nama_snapshot: namaKaderEMirip,
        },
      });
      createdRegIds.push(reg3.id);

      // Skrining 1: Pencatatan oleh Kader D (nanti dihapus) di Form Bayi/Balita/Apras pada 10:00:30
      // + Koreksi oleh Bidan pada 13:00:55
      const skr1 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: reg1.id,
          warga_id: warga1.id,
          tanggal_kunjungan: todayDateUtc,
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 11 },
          kesimpulan_rujukan: false,
          created_at: t1000Tie,
          pencatat_kader_id: kaderD.id,
          pencatat_nama_snapshot: namaKaderDDeleted,
          pengedit_kader_id: null,
          pengedit_nama_snapshot: namaBidan,
          pengedit_modul: "Bidan",
          diperbarui_pada: t1300,
        },
      });
      createdSkriningIds.push(skr1.id);

      // Skrining 2: Pencatatan oleh Kader B (nanti diubah namanya) di Form Dewasa/Lansia pada 11:00
      // + Koreksi oleh Kader C (Nonaktif) dengan pengedit_modul KOSONG/NULL pada 12:00
      const skr2 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: reg3.id,
          warga_id: warga2.id,
          tanggal_kunjungan: todayDateUtc,
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 60 },
          kesimpulan_rujukan: false,
          created_at: t1100,
          pencatat_kader_id: kaderB.id,
          pencatat_nama_snapshot: namaKaderBRenameOld,
          pengedit_kader_id: kaderC.id,
          pengedit_nama_snapshot: namaKaderCNonaktif,
          pengedit_modul: null,
          diperbarui_pada: t1200,
        },
      });
      createdSkriningIds.push(skr2.id);

      // Rename kader B setelah transaksi tercatat (snapshot lama tetap namaKaderBRenameOld)
      await prisma.kader.update({
        where: { id: kaderB.id },
        data: { nama_kader: namaKaderBRenameNew },
      });

      // Hapus kader D agar FK menjadi NULL (onDelete: SetNull)
      await prisma.kader.delete({ where: { id: kaderD.id } });
      const delIdx = createdKaderIds.indexOf(kaderD.id);
      if (delIdx >= 0) createdKaderIds.splice(delIdx, 1);

      // Query semua data uji dengan q = suffix (unik di seluruh nama petugas uji)
      const baseAll = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
      });

      // 7.1 Default sort = terakhirBertugas terbaru -> terlama (bukan totalAksi!)
      // Bidan (13:00) -> Kader C Nonaktif (12:00) -> Kader B Baru (11:00) -> Kader D Terhapus & Kader E (10:00) -> Kader A (09:30, total 2!)
      assert.equal(baseAll.filters.sort, "terakhirBertugas");
      assert.equal(baseAll.filters.dir, "desc");
      assert.equal(baseAll.summary.totalKaderAktif, 5); // A, B, C, D(snap), E
      assert.equal(baseAll.summary.totalBidanAktif, 1);
      assert.equal(baseAll.summary.totalPendaftaran, 3);
      assert.equal(baseAll.summary.totalPencatatan, 2);
      assert.equal(baseAll.summary.totalKoreksi, 2);

      const defaultOrderNames = baseAll.rekapPerKader.map((r) => r.nama);
      assert.equal(defaultOrderNames[0], namaBidan);
      assert.equal(defaultOrderNames[1], namaKaderCNonaktif);
      assert.equal(defaultOrderNames[2], namaKaderBRenameNew);
      // Pada 10:00:30 keduanya totalAksi=1, tie-breaker nama asc -> ALPHA_..._DUA < DELTA_HAPUS
      assert.equal(defaultOrderNames[3], namaKaderEMirip);
      assert.equal(defaultOrderNames[4], namaKaderDDeleted);
      // Kader A memiliki totalAksi=2 (terbanyak) namun terakhirBertugas 09:30 -> wajib paling bawah!
      assert.equal(defaultOrderNames[5], namaKaderA);

      // 7.2 Status keaktifan & kategori netral untuk kader terhapus
      const rekapD = baseAll.rekapPerKader.find((r) => r.nama === namaKaderDDeleted);
      assert.ok(rekapD);
      assert.equal(rekapD.statusKeaktifan, "TERHAPUS");
      assert.equal(rekapD.kategoriKader, null);
      assert.equal(rekapD.kaderId, null);

      const rekapC = baseAll.rekapPerKader.find((r) => r.nama === namaKaderCNonaktif);
      assert.ok(rekapC);
      assert.equal(rekapC.statusKeaktifan, "NONAKTIF");

      const rekapBidan = baseAll.rekapPerKader.find((r) => r.nama === namaBidan);
      assert.ok(rekapBidan);
      assert.equal(rekapBidan.statusKeaktifan, "BIDAN");

      // 7.3 Fallback pengedit_modul kosong -> "Tidak Diketahui" (BUKAN Meja Kluster 2)
      const editNullModul = baseAll.aktivitas.items.find((i) => i.id === `edt-${skr2.id}`);
      assert.ok(editNullModul);
      assert.equal(editNullModul.meja, "Tidak Diketahui");

      // 7.4 Pengurutan server opsional: totalAksi desc, nama asc, jumlahPendaftaran desc, jumlahEdit desc
      const byTotal = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        sort: "totalAksi",
        dir: "desc",
      });
      assert.equal(byTotal.rekapPerKader[0]!.nama, namaKaderA);

      const byDaftar = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        sort: "jumlahPendaftaran",
        dir: "desc",
      });
      assert.equal(byDaftar.rekapPerKader[0]!.nama, namaKaderA);

      const byNama = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        sort: "nama",
        dir: "asc",
      });
      assert.equal(byNama.rekapPerKader[0]!.nama, namaBidan);

      // 7.5 Filter jenisAksi
      const onlyPendaftaran = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        jenisAksi: "PENDAFTARAN",
      });
      assert.equal(onlyPendaftaran.aktivitas.total, 3);
      assert.ok(onlyPendaftaran.aktivitas.items.every((i) => i.aksi === "Pendaftaran"));

      const onlyKoreksi = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        jenisAksi: "KOREKSI",
      });
      assert.equal(onlyKoreksi.aktivitas.total, 2);
      assert.ok(onlyKoreksi.aktivitas.items.every((i) => i.aksi === "Koreksi Skrining"));

      // 7.6 Filter kategori: kader terhapus (kategoriKader === null) TIDAK BOLEH masuk K2!
      const onlyK2 = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        kategori: "K2",
      });
      assert.ok(onlyK2.rekapPerKader.some((r) => r.nama === namaKaderA));
      assert.ok(onlyK2.rekapPerKader.some((r) => r.nama === namaKaderCNonaktif));
      assert.ok(!onlyK2.rekapPerKader.some((r) => r.nama === namaKaderDDeleted), "Kader terhapus tanpa kategori tidak boleh dianggap K2");
      assert.ok(!onlyK2.rekapPerKader.some((r) => r.nama === namaKaderBRenameNew));
      assert.ok(!onlyK2.rekapPerKader.some((r) => r.isBidan));

      const onlyK3 = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        kategori: "K3",
      });
      assert.equal(onlyK3.rekapPerKader.length, 2);
      assert.ok(onlyK3.rekapPerKader.every((r) => r.nama === namaKaderBRenameNew || r.nama === namaKaderEMirip));

      const onlyBidanKat = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        kategori: "BIDAN",
      });
      assert.equal(onlyBidanKat.rekapPerKader.length, 1);
      assert.equal(onlyBidanKat.rekapPerKader[0]!.isBidan, true);

      // 7.7 Filter RW & urutan numerik availableRw
      assert.ok(baseAll.availableRw.includes("RW 02"));
      assert.ok(baseAll.availableRw.includes("RW 10"));
      assert.ok(
        baseAll.availableRw.indexOf("RW 02") < baseAll.availableRw.indexOf("RW 10"),
        "availableRw wajib terurut secara numerik",
      );

      const onlyRw10 = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        rw: "10", // normalisasi ke "RW 10"
      });
      assert.equal(onlyRw10.filters.rw, "RW 10");
      assert.equal(onlyRw10.rekapPerKader.length, 1);
      assert.equal(onlyRw10.rekapPerKader[0]!.nama, namaKaderBRenameNew);

      // 7.8 Filter form skrining: Pendaftaran tidak ikut!
      assert.ok(JENIS_FORM_SKRINING_VALUES.includes("Form Bayi/Balita/Apras"));
      const onlyBayiForm = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        form: "Form Bayi/Balita/Apras",
      });
      assert.equal(onlyBayiForm.summary.totalPendaftaran, 0);
      assert.equal(onlyBayiForm.summary.totalPencatatan, 1);
      assert.equal(onlyBayiForm.summary.totalKoreksi, 1);
      assert.ok(onlyBayiForm.aktivitas.items.every((i) => i.kategoriForm === "Form Bayi/Balita/Apras"));

      // 7.9 Filter statusKader
      const onlyAktif = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        statusKader: "AKTIF",
      });
      assert.ok(onlyAktif.rekapPerKader.every((r) => r.statusKeaktifan === "AKTIF"));
      assert.equal(onlyAktif.rekapPerKader.length, 3); // A, B, E

      const onlyNonaktif = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        statusKader: "NONAKTIF",
      });
      assert.equal(onlyNonaktif.rekapPerKader.length, 1);
      assert.equal(onlyNonaktif.rekapPerKader[0]!.nama, namaKaderCNonaktif);

      const onlyTerhapus = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        statusKader: "TERHAPUS",
      });
      assert.equal(onlyTerhapus.rekapPerKader.length, 1);
      assert.equal(onlyTerhapus.rekapPerKader[0]!.nama, namaKaderDDeleted);

      // 7.10 Filter includeBidan = false
      const noBidan = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        includeBidan: false,
      });
      assert.equal(noBidan.summary.totalBidanAktif, 0);
      assert.equal(noBidan.summary.totalKoreksi, 1);
      assert.ok(!noBidan.rekapPerKader.some((r) => r.isBidan));
      assert.ok(!noBidan.aktivitas.items.some((i) => i.isBidan));

      // 7.11 Pemisahan petugasKey: hanya menyaring aktivitas, aman utk kader rename & nama mirip!
      const filterByRenamedB = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        petugasKey: `kader:${kaderB.id}`,
      });
      // summary & rekapPerKader wajib TETAP utuh
      assert.equal(filterByRenamedB.rekapPerKader.length, baseAll.rekapPerKader.length);
      assert.equal(filterByRenamedB.summary.totalPendaftaran, baseAll.summary.totalPendaftaran);
      // aktivitas hanya memuat baris milik kaderB meski snapshot lama berbeda nama!
      assert.equal(filterByRenamedB.aktivitas.total, 1);
      assert.equal(filterByRenamedB.aktivitas.items[0]!.namaPetugas, namaKaderBRenameOld);

      // Tidak bentrok antara kaderA, kaderE (nama mirip), dan wargaMirip!
      const filterByA = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        petugasKey: `kader:${kaderA.id}`,
      });
      assert.equal(filterByA.aktivitas.total, 2);
      assert.ok(filterByA.aktivitas.items.every((i) => i.kaderId === kaderA.id));

      // kader-snap untuk kader terhapus
      const filterByDeletedSnap = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        petugasKey: `kader-snap:${namaKaderDDeleted.toLowerCase()}`,
      });
      assert.equal(filterByDeletedSnap.aktivitas.total, 1);
      assert.equal(filterByDeletedSnap.aktivitas.items[0]!.namaPetugas, namaKaderDDeleted);

      // 7.12 Tie-breaker aktivitas pada timestamp sama (t1000 === t1000Tie) & swap tanggal terbalik & allowlist fallback
      const invalidParams = await getRiwayatPetugas({
        startDate: "2026-12-27",
        endDate: "2026-12-01", // sengaja dibalik -> harus di-swap
        peran: "HACKED",
        jenisAksi: "INVALID",
        kategori: "INVALID",
        rw: "<script>alert(1)</script>",
        form: "Form Palsu",
        statusKader: "INVALID",
        petugasKey: "kader:-99",
        sort: "drop table",
        dir: "sideways",
        q: marker,
      });
      assert.equal(invalidParams.filters.startDate, "2026-12-01");
      assert.equal(invalidParams.filters.endDate, "2026-12-27");
      assert.equal(invalidParams.filters.peran, "SEMUA");
      assert.equal(invalidParams.filters.jenisAksi, "SEMUA");
      assert.equal(invalidParams.filters.kategori, "SEMUA");
      assert.equal(invalidParams.filters.rw, "SEMUA");
      assert.equal(invalidParams.filters.form, "SEMUA");
      assert.equal(invalidParams.filters.statusKader, "SEMUA");
      assert.equal(invalidParams.filters.petugasKey, "");
      assert.equal(invalidParams.filters.sort, "terakhirBertugas");
      assert.equal(invalidParams.filters.dir, "desc");

      // Cek tie-breaker ID pada event 10:00:30: scr-* > reg-* secara leksikografis
      const tiedEvents = baseAll.aktivitas.items.filter(
        (i) => i.waktu === t1000.toISOString(),
      );
      assert.equal(tiedEvents.length, 2);
      assert.ok(tiedEvents[0]!.id.localeCompare(tiedEvents[1]!.id) > 0);

      // Cek paginasi deterministik
      const page1 = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        limit: 3,
        offset: 0,
      });
      const page2 = await getRiwayatPetugas({
        startDate: todayWib,
        endDate: todayWib,
        q: suffix,
        limit: 3,
        offset: 3,
      });
      assert.equal(page1.aktivitas.items.length, 3);
      assert.equal(page1.aktivitas.hasMore, true);
      assert.equal(page2.aktivitas.items.length, 3);
      assert.equal(page2.aktivitas.hasMore, true);
      const overlap = page1.aktivitas.items.filter((i1) =>
        page2.aktivitas.items.some((i2) => i2.id === i1.id),
      );
      assert.equal(overlap.length, 0);
    } finally {
      if (createdSkriningIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({
          where: { id: { in: createdSkriningIds } },
        });
      }
      if (createdRegIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({
          where: { id: { in: createdRegIds } },
        });
      }
      if (createdWargaIds.length > 0) {
        await prisma.master_warga.deleteMany({
          where: { id: { in: createdWargaIds } },
        });
      }
      if (createdKaderIds.length > 0) {
        await prisma.kader.deleteMany({
          where: { id: { in: createdKaderIds } },
        });
      }

      const [remSkr, remReg, remWarga, remKader] = await Promise.all([
        prisma.hasil_skrining.count({
          where: {
            OR: [
              { pencatat_nama_snapshot: { contains: suffix } },
              { pengedit_nama_snapshot: { contains: suffix } },
            ],
          },
        }),
        prisma.riwayat_pendaftaran.count({
          where: { petugas_nama_snapshot: { contains: suffix } },
        }),
        prisma.master_warga.count({
          where: { nama: { contains: suffix } },
        }),
        prisma.kader.count({
          where: { nama_kader: { contains: suffix } },
        }),
      ]);
      assert.equal(remSkr, 0, "Sisa hasil_skrining uji harus 0");
      assert.equal(remReg, 0, "Sisa riwayat_pendaftaran uji harus 0");
      assert.equal(remWarga, 0, "Sisa master_warga uji harus 0");
      assert.equal(remKader, 0, "Sisa kader uji harus 0");
    }
  });
});
