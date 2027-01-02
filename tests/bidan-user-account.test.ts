/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading modules in test runner
import Module from "node:module";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";

test("Modul Bidan – Menu User: Suite Pengujian TAB ACCOUNT (Spesifik §4.1–§4.6, Global 01 §5.1–§5.5, §19.5, §20.1; Global 02 §9; Global 03 §16, §17, §18)", async (t) => {
  const { USER_TABS } = await import("../src/components/bidan/user/bidan-user-container");
  const {
    PASSWORD_MIN_LENGTH,
    PASSWORD_MAX_LENGTH,
    PASSWORD_COMPLEXITY_CRITERIA,
    evaluatePasswordComplexity,
    sandiBaruSchema,
    ubahSandiSchema,
  } = await import("../src/lib/validations/account");
  const { listAkunModul, ubahSandi } = await import("../src/server/account");
  const prisma = (await import("../src/lib/prisma")).default;

  // ─── SUITE 1: NAVIGASI & INTEGRASI TAB ACCOUNT ─────────────────────────────
  await t.test("1. Tab Account Merupakan Tab Canonical pada Menu User (§1.1, Global 01 §14.5)", () => {
    const accountTab = USER_TABS.find((tab) => tab.id === "account");
    assert.ok(accountTab, "Tab 'account' wajib terdaftar pada USER_TABS");
    assert.equal(accountTab.label, "Account", "Label tab wajib 'Account'");
    const accountIndex = USER_TABS.findIndex((tab) => tab.id === "account");
    assert.ok(accountIndex >= 0, "Tab 'account' wajib terdaftar");
  });

  // ─── SUITE 2: SUMBER DATA DAN TAMPILAN KARTU DEPAN (§4.1, Global 02 §9) ─────
  await t.test("2. listAkunModul Mengambil Tepat 4 Akun Modul Canonical Tanpa Mengekspos Password (§4.1, Global 02 §9.4, §9.6)", async () => {
    const accounts = await listAkunModul();

    assert.equal(accounts.length, 4, "Tabel akun_modul wajib memiliki tepat 4 akun canonical");

    const moduleNames = accounts.map((a) => a.nama_modul);
    const expectedModules = [
      "Bidan",
      "Meja Pendaftaran",
      "Meja Kluster 2",
      "Meja Kluster 3",
    ];

    for (const expected of expectedModules) {
      assert.ok(
        moduleNames.includes(expected),
        `Akun modul canonical '${expected}' wajib tersedia`,
      );
    }

    // Pastikan seluruh akun memiliki field yang sah dan TIDAK mengekspos password (§4.1)
    for (const acc of accounts) {
      assert.ok(acc.id > 0, "ID akun harus integer positif");
      assert.ok(acc.email_modul.includes("@"), "Email modul harus valid");
      assert.equal(
        (acc as any).password,
        undefined,
        "Field password DILARANG diekspos pada kartu depan / query client (§4.1, Global 02 §9.4)",
      );
    }
  });

  // ─── SUITE 3: VALIDASI KOMPLEKSITAS SANDI BARU CANONICAL (§4.5) ─────────────
  await t.test("3. Kriteria Kompleksitas Sandi Baru Canonical Terdefinisi & Deterministik (§4.5)", () => {
    assert.equal(PASSWORD_MIN_LENGTH, 8, "Panjang minimal sandi canonical adalah 8 karakter");
    assert.equal(PASSWORD_MAX_LENGTH, 100, "Panjang maksimal sandi canonical adalah 100 karakter");
    assert.equal(
      PASSWORD_COMPLEXITY_CRITERIA.length,
      5,
      "Wajib memiliki tepat 5 kriteria kompleksitas sandi canonical",
    );

    // 1. Kurang dari 8 karakter -> Ditolak
    const resShort = sandiBaruSchema.safeParse("Ab1@xyz");
    assert.equal(resShort.success, false, "Sandi < 8 karakter wajib ditolak");

    // 2. Tanpa huruf besar -> Ditolak
    const resNoUpper = sandiBaruSchema.safeParse("bidan123_@");
    assert.equal(resNoUpper.success, false, "Sandi tanpa huruf besar wajib ditolak");

    // 3. Tanpa huruf kecil -> Ditolak
    const resNoLower = sandiBaruSchema.safeParse("BIDAN123_@");
    assert.equal(resNoLower.success, false, "Sandi tanpa huruf kecil wajib ditolak");

    // 4. Tanpa angka -> Ditolak
    const resNoNumber = sandiBaruSchema.safeParse("BidanSehat_@");
    assert.equal(resNoNumber.success, false, "Sandi tanpa angka wajib ditolak");

    // 5. Tanpa simbol -> Ditolak
    const resNoSymbol = sandiBaruSchema.safeParse("BidanSehat123");
    assert.equal(resNoSymbol.success, false, "Sandi tanpa simbol khusus wajib ditolak");

    // 6. Memenuhi seluruh 5 kriteria -> Diterima
    const resValid = sandiBaruSchema.safeParse("@BidanBaru2026_");
    assert.equal(resValid.success, true, "Sandi yang memenuhi 5 kriteria wajib diterima");

    // Uji helper evaluasi interaktif
    const evalRes = evaluatePasswordComplexity("@BidanBaru2026_");
    assert.equal(evalRes.isValid, true);
    assert.equal(evalRes.criteriaResults.every((c) => c.met), true);
  });

  // ─── SUITE 4: VALIDASI FORM UBAH SANDI & KONFIRMASI (§4.3, §4.5) ─────────────
  await t.test("4. Validasi Kesamaan Konfirmasi Sandi Baru (§4.5)", () => {
    // Kasus mismatch
    const resMismatch = ubahSandiSchema.safeParse({
      akunId: 1,
      sandiLama: "OldPassword123@",
      sandiBaru: "@BidanBaru2026_",
      konfirmasiSandiBaru: "@BidanBaruBeda99_",
    });
    assert.equal(resMismatch.success, false);
    if (!resMismatch.success) {
      assert.match(
        resMismatch.error.issues[0]?.message ?? "",
        /Konfirmasi sandi baru harus sama persis dengan sandi baru/i,
      );
    }

    // Kasus match
    const resMatch = ubahSandiSchema.safeParse({
      akunId: 1,
      sandiLama: "OldPassword123@",
      sandiBaru: "@BidanBaru2026_",
      konfirmasiSandiBaru: "@BidanBaru2026_",
    });
    assert.equal(resMatch.success, true, "Form dengan konfirmasi cocok wajib valid");
  });

  // ─── SUITE 5: VALIDASI SANDI LAMA & PENYIMPANAN MUTASI (§4.4, §4.6) ───────────
  await t.test("5. Validasi Sandi Lama Gagal Menolak Perubahan dengan Pesan 'Sandi lama salah' (§4.4)", async () => {
    const accounts = await listAkunModul();
    const targetAccount = accounts[0]!;

    const result = await ubahSandi({
      akunId: targetAccount.id,
      sandiLama: "SandiLamaSalahYangPastiGagal123#",
      sandiBaru: "@SandiBaruGanti2026_",
      konfirmasiSandiBaru: "@SandiBaruGanti2026_",
    });

    assert.equal(result.success, false, "Mutasi dengan sandi lama salah wajib gagal");
    assert.equal(result.error, "Sandi lama salah", "Pesan kesalahan wajib tepat 'Sandi lama salah' (§4.4)");
    assert.equal(
      result.fieldErrors?.sandiLama,
      "Sandi lama salah",
      "Field error sandiLama wajib 'Sandi lama salah' untuk tooltip (§4.4)",
    );
  });

  await t.test("6. Penyimpanan Perubahan Sandi Berhasil Memperbarui Hash dan akun_modul.updated_at (§4.6, Global 02 §9.4, §9.5)", async () => {
    // Ambil akun Meja Kluster 2 untuk pengujian mutasi
    const accountK2 = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Meja Kluster 2" },
    });
    assert.ok(accountK2, "Akun Meja Kluster 2 harus ada");

    const originalHash = accountK2.password;
    const testOldPassword = "_17KaderK2KIA@"; // password awal dari .env
    const testNewPassword = "@NewK2Pass2026_";

    // Pastikan password awal cocok dengan hash saat ini
    const isOldMatch = await bcrypt.compare(testOldPassword, originalHash);
    assert.equal(isOldMatch, true, "Password fixture awal harus cocok");

    // Lakukan perubahan sandi
    const updateRes = await ubahSandi({
      akunId: accountK2.id,
      sandiLama: testOldPassword,
      sandiBaru: testNewPassword,
      konfirmasiSandiBaru: testNewPassword,
    });

    assert.equal(updateRes.success, true, "Penyimpanan perubahan sandi wajib berhasil");
    assert.ok(updateRes.data, "Response wajib menyertakan data akun yang diperbarui");
    assert.ok(updateRes.data.updated_at, "Field updated_at wajib terisi timestamp terkini (§4.6)");

    // Verifikasi di database: hash baru tersimpan dan updated_at terbarui
    const refreshedAccount = await prisma.akun_modul.findUnique({
      where: { id: accountK2.id },
    });
    assert.ok(refreshedAccount, "Akun harus tetap ada di DB");
    assert.notEqual(refreshedAccount.password, originalHash, "Hash password di DB wajib telah berubah");

    // Verifikasi hash baru bekerja dengan password baru
    const isNewMatch = await bcrypt.compare(testNewPassword, refreshedAccount.password);
    assert.equal(isNewMatch, true, "Password baru wajib cocok dengan hash tersimpan di DB");

    // Verifikasi password lama sudah TIDAK bekerja lagi
    const isOldStillValid = await bcrypt.compare(testOldPassword, refreshedAccount.password);
    assert.equal(isOldStillValid, false, "Password lama dilarang dapat digunakan setelah diubah");

    // CLEANUP / RESTORE: kembalikan ke password fixture awal agar database tetap konsisten
    await prisma.akun_modul.update({
      where: { id: accountK2.id },
      data: {
        password: originalHash,
      },
    });

    const restoredAccount = await prisma.akun_modul.findUnique({
      where: { id: accountK2.id },
    });
    const isRestored = await bcrypt.compare(testOldPassword, restoredAccount!.password);
    assert.equal(isRestored, true, "Password fixture berhasil dikembalikan setelah pengujian");
  });
});
