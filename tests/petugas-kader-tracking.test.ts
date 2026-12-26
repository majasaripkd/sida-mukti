/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { verifyDatabaseSafety } from "./safety-sensor";
import {
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  formatTerakhirDiubah,
  formatWaktuWibRingkas,
  getTodayWibDateString,
} from "../src/lib/petugas-format";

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
});
