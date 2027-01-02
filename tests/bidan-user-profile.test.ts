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

test("Modul Bidan – Menu User: Suite Pengujian TAB PROFILE (Spesifik §5.1–§5.5, Global 01 §14.5, §19.5, §20.1, §20.2; Global 02 §8, §9, §16.2, §16.6; Global 03 §14.2, §15.1, §16.1, §17.2, §18)", async (t) => {
  const { USER_TABS } = await import("../src/components/bidan/user/bidan-user-container");
  const {
    MAX_FOTO_BIDAN_SIZE,
    ALLOWED_FOTO_BIDAN_EXTENSIONS,
    ERROR_FOTO_BIDAN_SIZE,
    ERROR_FOTO_BIDAN_FORMAT,
    validateFotoBidanFile,
    updateBidanSchema,
  } = await import("../src/lib/validations/bidan");
  const { getBidanProfile, updateBidanProfile } = await import("../src/server/bidan-profile");
  const { getBidanKontak } = await import("../src/server/landing");
  const prisma = (await import("../src/lib/prisma")).default;

  // ─── SUITE 1: NAVIGASI & INTEGRASI TAB PROFILE (§1.1, Global 01 §14.5) ──────
  await t.test("1. Tab Profile Merupakan Tab Keempat Canonical pada Menu User (§1.1, Global 01 §14.5)", () => {
    const profileTab = USER_TABS.find((tab) => tab.id === "profile");
    assert.ok(profileTab, "Tab 'profile' wajib terdaftar pada USER_TABS");
    assert.equal(profileTab.label, "Profile", "Label tab wajib 'Profile'");
    assert.equal(USER_TABS[3]?.id, "profile", "Tab 'profile' wajib berada pada urutan keempat (index 3)");
  });

  // ─── SUITE 2: SUMBER DATA KANONIKAL & DERIVED ATTRIBUTE USIA (§5.1, Global 02 §8) ───
  await t.test("2. getBidanProfile Mengembalikan Record Canonical Bidan dengan Derived Usia (§5.1, Global 02 §8.5, §8.12)", async () => {
    const profile = await getBidanProfile();
    assert.ok(profile, "Record Bidan canonical wajib ditemukan");
    assert.ok(profile.id > 0, "ID Bidan harus berupa integer positif");
    assert.equal(profile.nik.length, 16, "NIK Bidan harus tepat 16 digit angka (§8.2)");
    assert.ok(profile.nama_bidan.length > 0, "Nama Bidan wajib terisi");
    assert.ok(profile.tanggal_lahir instanceof Date, "Tanggal lahir wajib berupa Date instance");
    assert.ok(typeof profile.usia === "number", "Usia wajib berupa number derived attribute (§8.5)");
    assert.ok(profile.usia >= 17 && profile.usia <= 100, `Usia terhitung (${profile.usia}) harus realistis`);
    assert.ok(profile.alamat.length > 0, "Alamat domisili wajib terisi");
    assert.match(profile.rt_rw, /^(0[1-9]|[1-9]\d)\/(0[1-5])$/, "Format RT/RW wajib DD/RW (contoh 01/05)");
    assert.ok(profile.no_hp.length >= 10, "No. HP wajib terisi nomor yang sah");
    assert.ok(profile.email.includes("@"), "Email Bidan wajib valid");
  });

  // ─── SUITE 3: VALIDASI FORMAT DAN BATAS UKURAN FOTO PROFIL (§5.3, Global 02 §8.10) ─
  await t.test("3. Validasi Foto Profil: Maks 1 MB dan Format .jpg / .png Wajib Dipatuhi (§5.3, Global 02 §8.10, §16.6)", () => {
    assert.equal(MAX_FOTO_BIDAN_SIZE, 1024 * 1024, "Batas maksimum file foto adalah tepat 1 MB");
    assert.ok(ALLOWED_FOTO_BIDAN_EXTENSIONS.includes(".jpg"));
    assert.ok(ALLOWED_FOTO_BIDAN_EXTENSIONS.includes(".png"));

    // 1. File melebihi 1 MB -> Ditolak
    const oversizedFile = {
      name: "foto-bidan.jpg",
      size: 1024 * 1024 + 100, // 1 MB + 100 bytes
      type: "image/jpeg",
    };
    const resOversized = validateFotoBidanFile(oversizedFile);
    assert.equal(resOversized.valid, false);
    assert.equal(resOversized.error, ERROR_FOTO_BIDAN_SIZE);

    // 2. Format ekstensi tidak valid (.pdf) -> Ditolak
    const invalidExtFile = {
      name: "dokumen.pdf",
      size: 500 * 1024,
      type: "application/pdf",
    };
    const resInvalidExt = validateFotoBidanFile(invalidExtFile);
    assert.equal(resInvalidExt.valid, false);
    assert.equal(resInvalidExt.error, ERROR_FOTO_BIDAN_FORMAT);

    // 3. Format valid (.png, 500 KB) -> Diterima
    const validFilePng = {
      name: "profil.png",
      size: 500 * 1024,
      type: "image/png",
    };
    const resValid = validateFotoBidanFile(validFilePng);
    assert.equal(resValid.valid, true);
    assert.equal(resValid.error, undefined);
  });

  // ─── SUITE 4: VALIDASI SKEMA ZOD UPDATE PROFIL (§19.5, Global 02 §8) ────────
  await t.test("4. updateBidanSchema Memvalidasi Format Input Profil secara Deterministik", () => {
    // Valid input
    const validData = {
      nama_bidan: "Bidan Sri Wahyuni, S.Tr.Keb",
      tanggal_lahir: "1988-07-20",
      alamat: "Jl. Anggrek No. 12, Majasari",
      rt_rw: "02/03",
      no_hp: "081298765432",
      email: "bidan.sri@sehat.id",
    };
    const parseRes = updateBidanSchema.safeParse(validData);
    assert.equal(parseRes.success, true);

    // Format RT/RW salah -> Ditolak
    const invalidRtRw = {
      ...validData,
      rt_rw: "999/99",
    };
    const parseInvalidRtRw = updateBidanSchema.safeParse(invalidRtRw);
    assert.equal(parseInvalidRtRw.success, false);

    // Format Email salah -> Ditolak
    const invalidEmail = {
      ...validData,
      email: "bukan-email-valid",
    };
    const parseInvalidEmail = updateBidanSchema.safeParse(invalidEmail);
    assert.equal(parseInvalidEmail.success, false);
  });

  // ─── SUITE 5: SINKRONISASI DUA ARAH EMAIL & DATA KONTAK LANDING PAGE (§5.4, §5.5) ─
  await t.test("5. Validasi Benturan Email Akun Modul Lain Ditolak (§5.5, Global 02 §9.3)", async () => {
    // Ambil email dari salah satu akun modul selain Bidan
    const accountPendaftaran = await prisma.akun_modul.findUnique({
      where: { nama_modul: "Meja Pendaftaran" },
    });
    assert.ok(accountPendaftaran, "Akun Meja Pendaftaran harus ada di DB");

    // Coba update email Bidan dengan email milik Meja Pendaftaran -> Wajib ditolak
    await assert.rejects(
      async () => {
        await updateBidanProfile({
          email: accountPendaftaran.email_modul,
        });
      },
      /Email sudah digunakan oleh akun modul lain/i,
      "Update email bidan menggunakan email modul lain wajib ditolak",
    );
  });

  await t.test("6. Pembaruan Profil Bidan Berhasil Tersimpan Atomik & Sinkronisasi Dua Arah ke akun_modul dan Landing Page (§5.4, §5.5, Global 02 §9.3, §16.2)", async () => {
    const initialProfile = await getBidanProfile();
    assert.ok(initialProfile);

    const originalNama = initialProfile.nama_bidan;
    const originalHp = initialProfile.no_hp;
    const originalEmail = initialProfile.email;

    const testNama = "Bidan Desa Majasari, S.Tr.Keb";
    const testHp = "081299887766";
    const testEmail = "bidan.sync.test@sehat.id";

    try {
      // Eksekusi mutasi profil
      const updated = await updateBidanProfile({
        nama_bidan: testNama,
        no_hp: testHp,
        email: testEmail,
      });

      // 1. Verifikasi hasil balikan mutasi
      assert.equal(updated.nama_bidan, testNama);
      assert.equal(updated.no_hp, testHp);
      assert.equal(updated.email, testEmail);
      assert.ok(updated.usia >= 17);

      // 2. Verifikasi di DB tabel bidan
      const refreshedBidan = await prisma.bidan.findFirst({
        where: { id: initialProfile.id },
      });
      assert.ok(refreshedBidan);
      assert.equal(refreshedBidan.nama_bidan, testNama);
      assert.equal(refreshedBidan.no_hp, testHp);
      assert.equal(refreshedBidan.email, testEmail);

      // 3. Verifikasi Sinkronisasi Dua Arah ke akun_modul (nama_modul = 'Bidan') (§5.5, Global 02 §9.3)
      const refreshedAkunBidan = await prisma.akun_modul.findUnique({
        where: { nama_modul: "Bidan" },
      });
      assert.ok(refreshedAkunBidan);
      assert.equal(
        refreshedAkunBidan.email_modul,
        testEmail,
        "email_modul pada akun_modul Bidan wajib otomatis sama dengan bidan.email",
      );

      // 4. Verifikasi Sinkronisasi Kontak Landing Page (§5.4)
      const kontakLanding = await getBidanKontak();
      assert.equal(kontakLanding.noHp, testHp, "No HP kontak Landing Page wajib terbarui");
      assert.equal(kontakLanding.email, testEmail, "Email kontak Landing Page wajib terbarui");
    } finally {
      // 5. RESTORE / CLEANUP FIXTURE agar database tetap berada dalam kondisi awal yang konsisten
      await prisma.$transaction(async (tx) => {
        await tx.bidan.update({
          where: { id: initialProfile.id },
          data: {
            nama_bidan: originalNama,
            no_hp: originalHp,
            email: originalEmail,
          },
        });
        await tx.akun_modul.updateMany({
          where: { nama_modul: "Bidan" },
          data: {
            email_modul: originalEmail,
          },
        });
      });

      // Pastikan telah ter-restore dengan benar
      const restored = await getBidanProfile();
      assert.equal(restored?.email, originalEmail, "Email fixture awal berhasil dipulihkan");
      assert.equal(restored?.no_hp, originalHp, "No HP fixture awal berhasil dipulihkan");
    }
  });

  await t.test("7. Pembaruan NIK Bidan pada updateBidanProfile Berhasil Mengubah NIK dan Menjaga Keunikan NIK (§8.2)", async () => {
    const initialProfile = await getBidanProfile();
    assert.ok(initialProfile);

    const originalNik = initialProfile.nik;
    const testNik = "3303010101990002";

    try {
      // 1. Update NIK profil bidan
      const updated = await updateBidanProfile({
        nik: testNik,
      });

      assert.equal(updated.nik, testNik, "NIK pada return value wajib terbarui");

      // 2. Verifikasi di DB tabel bidan
      const refreshedBidan = await prisma.bidan.findFirst({
        where: { id: initialProfile.id },
      });
      assert.ok(refreshedBidan);
      assert.equal(refreshedBidan.nik, testNik, "NIK di tabel bidan DB wajib terbarui");
    } finally {
      // 3. Restore NIK awal
      await prisma.bidan.update({
        where: { id: initialProfile.id },
        data: { nik: originalNik },
      });

      const restored = await getBidanProfile();
      assert.equal(restored?.nik, originalNik, "NIK fixture awal berhasil dipulihkan");
    }
  });
});
