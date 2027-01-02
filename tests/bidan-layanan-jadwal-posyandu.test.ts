// Mock server-only before loading server modules
import Module from "node:module";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import {
  createJadwalPosyanduSchema,
  updateJadwalPosyanduSchema,
  RW_SASARAN_VALUES,
  getTodayJakartaDateString,
  getCurrentJakartaTimeMinutes,
} from "../src/lib/validations/schema";

test("Tab Jadwal Posyandu: Validasi, Ekstraksi Hari, dan Logika Bisnis Suite (_Spesifik/Bidan_Layanan.md §3, §5.2, _Global/02.md §12)", async (t) => {
  const { extractHariFromTanggal } = await import("../src/server/jadwal");

  const today = getTodayJakartaDateString();
  const [y, m, d] = today.split("-").map(Number);
  const tomorrowDate = new Date(Date.UTC(y!, m! - 1, d! + 1, 12, 0, 0));
  const tomorrow = tomorrowDate.toISOString().split("T")[0]!;

  const yesterdayDate = new Date(Date.UTC(y!, m! - 1, d! - 1, 12, 0, 0));
  const yesterday = yesterdayDate.toISOString().split("T")[0]!;

  await t.test("1. Validasi Tanggal: Menolak Tanggal Lampau / Past Dates (§3.4.1, §3.9, _Global/02.md §12.3)", () => {
    // Tanggal lampau (kemarin) -> Wajib Ditolak
    const resPast = createJadwalPosyanduSchema.safeParse({
      tanggal: yesterday,
      jam_buka: "08:00",
      jam_tutup: "11:00",
      rw: "01",
    });
    assert.equal(resPast.success, false, "Past date wajib ditolak");
    if (!resPast.success) {
      const err = resPast.error.flatten().fieldErrors.tanggal?.[0];
      assert.match(err ?? "", /tidak boleh.*berlalu|past date/i);
    }

    // Tanggal masa depan (besok) -> Diterima
    const resFuture = createJadwalPosyanduSchema.safeParse({
      tanggal: tomorrow,
      jam_buka: "08:00",
      jam_tutup: "11:00",
      rw: "01",
    });
    assert.equal(resFuture.success, true, "Tanggal masa depan wajib diterima");
  });

  await t.test("2. Ekstraksi Hari: Otomatis Menghasilkan Hari Operasional Bahasa Indonesia (§3.4.2, _Global/02.md §12.2)", () => {
    // 2026-09-10 adalah Kamis
    const hari1 = extractHariFromTanggal("2026-09-10");
    assert.equal(hari1, "Kamis", "2026-09-10 harus diekstrak sebagai Kamis");

    // 2026-09-11 adalah Jumat
    const hari2 = extractHariFromTanggal("2026-09-11");
    assert.equal(hari2, "Jumat", "2026-09-11 harus diekstrak sebagai Jumat");

    // 2026-09-12 adalah Sabtu
    const hari3 = extractHariFromTanggal("2026-09-12");
    assert.equal(hari3, "Sabtu", "2026-09-12 harus diekstrak sebagai Sabtu");

    // 2026-09-13 adalah Minggu
    const hari4 = extractHariFromTanggal("2026-09-13");
    assert.equal(hari4, "Minggu", "2026-09-13 harus diekstrak sebagai Minggu");

    // 2026-09-14 adalah Senin
    const hari5 = extractHariFromTanggal("2026-09-14");
    assert.equal(hari5, "Senin", "2026-09-14 harus diekstrak sebagai Senin");
  });

  await t.test("3. Validasi Jam Operasional: Jam Tutup Wajib Lebih Besar dari Jam Buka (§3.4.3, §3.9, _Global/02.md §12.5)", () => {
    // Jam Tutup lebih kecil dari Jam Buka -> Wajib Ditolak
    const resKecil = createJadwalPosyanduSchema.safeParse({
      tanggal: tomorrow,
      jam_buka: "11:00",
      jam_tutup: "08:00",
      rw: "01",
    });
    assert.equal(resKecil.success, false, "Jam tutup < jam buka wajib ditolak");
    if (!resKecil.success) {
      const err = resKecil.error.flatten().fieldErrors.jam_tutup?.[0];
      assert.match(err ?? "", /lebih besar daripada Jam Buka/i);
    }

    // Jam Tutup sama dengan Jam Buka -> Wajib Ditolak
    const resSama = createJadwalPosyanduSchema.safeParse({
      tanggal: tomorrow,
      jam_buka: "09:00",
      jam_tutup: "09:00",
      rw: "01",
    });
    assert.equal(resSama.success, false, "Jam tutup == jam buka wajib ditolak");

    // Jam Tutup lebih besar dari Jam Buka -> Diterima
    const resValid = createJadwalPosyanduSchema.safeParse({
      tanggal: tomorrow,
      jam_buka: "08:00",
      jam_tutup: "11:30",
      rw: "01",
    });
    assert.equal(resValid.success, true, "Jam tutup > jam buka wajib diterima");
  });

  await t.test("4. Validasi Jadwal Hari Ini: Jam Buka Harus Berada Pada Waktu yang Belum Terlewati (§3.9)", () => {
    const currentMin = getCurrentJakartaTimeMinutes();
    const pastHour = Math.max(0, Math.floor((currentMin - 60) / 60));
    const pastMin = (currentMin - 60) % 60;
    const pastTimeStr = `${String(pastHour).padStart(2, "0")}:${String(Math.max(0, pastMin)).padStart(2, "0")}`;

    if (currentMin > 60) {
      const resTodayPast = createJadwalPosyanduSchema.safeParse({
        tanggal: today,
        jam_buka: pastTimeStr,
        jam_tutup: "23:59",
        rw: "01",
      });
      assert.equal(resTodayPast.success, false, "Jam buka hari ini yang sudah lewat wajib ditolak");
    }
  });

  await t.test("5. Validasi Wilayah Sasaran RW Dinamis: 2 digit 01–99 (§3.4.4)", () => {
    // Menerima seluruh RW default 01 s.d. 05 maupun RW baru dinamis (mis. 06)
    for (const rwVal of [...RW_SASARAN_VALUES, "06", "12"]) {
      const res = createJadwalPosyanduSchema.safeParse({
        tanggal: tomorrow,
        jam_buka: "08:00",
        jam_tutup: "11:00",
        rw: rwVal,
      });
      assert.equal(res.success, true, `RW ${rwVal} wajib valid`);
    }

    // Menolak RW di luar format 2 digit 01–99
    for (const badRw of ["00", "100", "6"]) {
      const resInvalidRw = createJadwalPosyanduSchema.safeParse({
        tanggal: tomorrow,
        jam_buka: "08:00",
        jam_tutup: "11:00",
        rw: badRw,
      });
      assert.equal(resInvalidRw.success, false, `RW ${badRw} wajib ditolak`);
    }

    const resNonDigitRw = createJadwalPosyanduSchema.safeParse({
      tanggal: tomorrow,
      jam_buka: "08:00",
      jam_tutup: "11:00",
      rw: "RW 01",
    });
    assert.equal(resNonDigitRw.success, false, "Format bukan dua digit wajib ditolak");
  });

  await t.test("6. Validasi Update Schema: Wajib Menyertakan ID Positif", () => {
    const resUpdateValid = updateJadwalPosyanduSchema.safeParse({
      id: 5,
      tanggal: tomorrow,
      jam_buka: "08:30",
      jam_tutup: "11:00",
      rw: "03",
    });
    assert.equal(resUpdateValid.success, true, "Update data valid wajib diterima");

    const resUpdateNoId = updateJadwalPosyanduSchema.safeParse({
      id: 0,
      tanggal: tomorrow,
      jam_buka: "08:30",
      jam_tutup: "11:00",
      rw: "03",
    });
    assert.equal(resUpdateNoId.success, false, "Update data dengan ID 0 wajib ditolak");
  });
});
