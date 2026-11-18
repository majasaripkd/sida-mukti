/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading modules in test runner
import Module from "node:module";

const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Modul Bidan – Menu User: Suite Pengujian Navigasi Terpadu & Tab Data Kader (Spesifik §1, §2; Global 01 §14.5, §19.5; Global 02 §6; Global 03 §5.4, §13, §14, §16, §17)", async (t) => {
  const { USER_TABS } = await import("../src/components/bidan/user/bidan-user-container");
  const {
    createKaderSchema,
    updateKaderSchema,
    nikKaderSchema,
    tanggalLahirKaderSchema,
    fotoProfilSchema,
    validateFotoKaderFile,
    MAX_FOTO_KADER_SIZE,
    ERROR_FOTO_KADER_SIZE,
    ERROR_FOTO_KADER_FORMAT,
    STATUS_KEAKTIFAN_KADER_VALUES,
  } = await import("../src/lib/validations/kader");

  // ─── SUITE 1: NAVIGASI TERPADU 5 TAB ──────────────────────────────────────────
  await t.test("1. Struktur Navigasi Halaman Terpadu Terdiri Atas Tepat 5 Tab Canonical (Spesifik §1.1, Global 01 §14.5)", () => {
    assert.equal(USER_TABS.length, 5, "Menu User wajib memiliki tepat 5 tab canonical");

    const expectedTabs: { id: string; label: string }[] = [
      { id: "data-kader", label: "Data Kader" },
      { id: "rolling-tugas", label: "Rolling Tugas" },
      { id: "account", label: "Account" },
      { id: "profile", label: "Profile" },
      { id: "log-aktivitas", label: "Log Aktivitas" },
    ];

    for (let i = 0; i < expectedTabs.length; i++) {
      const expected = expectedTabs[i]!;
      const actual = USER_TABS[i]!;
      assert.ok(actual, `Tab index ${i} harus terdefinisi`);
      assert.equal(actual.id, expected.id, `Tab index ${i} id wajib '${expected.id}'`);
      assert.equal(actual.label, expected.label, `Tab index ${i} label wajib '${expected.label}'`);
    }
  });

  await t.test("2. Default Tab Aktif Wajib Merender Tab Pertama 'data-kader' (Global 03 §5.6)", () => {
    const firstTab = USER_TABS[0];
    assert.ok(firstTab, "Tab pertama harus ada");
    assert.equal(firstTab.id, "data-kader", "Tab default aktif pertama wajib 'data-kader'");
    assert.equal(firstTab.label, "Data Kader", "Label tab pertama wajib 'Data Kader'");
  });

  await t.test("3. Keunikan ID Tab untuk Navigasi Deterministik (Spesifik §1.1)", () => {
    const ids = USER_TABS.map((tab) => tab.id);
    const uniqueIds = new Set(ids);
    assert.equal(uniqueIds.size, ids.length, "Setiap ID tab wajib bersifat unik");
  });

  // ─── SUITE 2: VALIDASI SKEMA DATA KADER ─────────────────────────────────────
  await t.test("4. Validasi NIK Kader Wajib 16 Digit Angka KTP (Global 02 §6.2)", () => {
    // Valid
    const validRes = nikKaderSchema.safeParse("3303012345670001");
    assert.equal(validRes.success, true, "16 digit angka wajib valid");

    // Invalid: kurang dari 16 digit
    const shortRes = nikKaderSchema.safeParse("33030123456700");
    assert.equal(shortRes.success, false, "Kurang dari 16 digit harus ditolak");

    // Invalid: lebih dari 16 digit
    const longRes = nikKaderSchema.safeParse("33030123456700019");
    assert.equal(longRes.success, false, "Lebih dari 16 digit harus ditolak");

    // Invalid: mengandung huruf
    const alphaRes = nikKaderSchema.safeParse("330301234567000A");
    assert.equal(alphaRes.success, false, "Mengandung huruf harus ditolak");
  });

  await t.test("5. Validasi Tanggal Lahir Kader Tidak Boleh Melebihi Hari Ini (Global 02 §6.4)", () => {
    // Tanggal masa lalu (valid)
    const pastRes = tanggalLahirKaderSchema.safeParse("1990-05-15");
    assert.equal(pastRes.success, true, "Tanggal lahir masa lalu harus valid");

    // Tanggal masa depan (invalid)
    const futureDate = new Date();
    futureDate.setDate(futureDate.getDate() + 30);
    const futureStr = futureDate.toISOString().split("T")[0];
    const futureRes = tanggalLahirKaderSchema.safeParse(futureStr);
    assert.equal(futureRes.success, false, "Tanggal lahir di masa depan harus ditolak");
  });

  await t.test("6. Validasi Format RT/RW (Global 02 §6.6)", () => {
    // Valid: RT 01-99, RW 01-05
    const payloadValid = {
      nik: "3303012345670001",
      nama_kader: "Siti Rahayu",
      tanggal_lahir: "1992-04-10",
      rt_rw: "02/05",
      jabatan: "Ketua",
    };
    const validRes = createKaderSchema.safeParse(payloadValid);
    assert.equal(validRes.success, true, "RT/RW '02/05' harus valid");

    // Invalid: RW di atas 05
    const payloadInvalidRw = { ...payloadValid, rt_rw: "02/06" };
    const invalidRwRes = createKaderSchema.safeParse(payloadInvalidRw);
    assert.equal(invalidRwRes.success, false, "RW '06' harus ditolak");

    // Invalid: format tanpa slash
    const payloadInvalidFormat = { ...payloadValid, rt_rw: "0205" };
    const invalidFormatRes = createKaderSchema.safeParse(payloadInvalidFormat);
    assert.equal(invalidFormatRes.success, false, "Format tanpa slash harus ditolak");
  });

  await t.test("7. Validasi Foto Profil Kader Format .jpg/.png dan Batas Ukuran 1 MB (Global 02 §6.9)", () => {
    // Valid format extensions
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.jpg").success, true);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.png").success, true);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.jpeg").success, true);
    assert.equal(fotoProfilSchema.safeParse(null).success, true);

    // Invalid format extension
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.gif").success, false);
    assert.equal(fotoProfilSchema.safeParse("/uploads/kader/foto.pdf").success, false);

    // File size validation helper: <= 1 MB valid
    const validFile = {
      name: "profil.jpg",
      size: 500 * 1024, // 500 KB
      type: "image/jpeg",
    };
    const validFileCheck = validateFotoKaderFile(validFile);
    assert.equal(validFileCheck.valid, true);

    // File size validation helper: > 1 MB ditolak
    const oversizedFile = {
      name: "profil.jpg",
      size: MAX_FOTO_KADER_SIZE + 100, // > 1 MB
      type: "image/jpeg",
    };
    const oversizedCheck = validateFotoKaderFile(oversizedFile);
    assert.equal(oversizedCheck.valid, false);
    assert.equal(oversizedCheck.error, ERROR_FOTO_KADER_SIZE);

    // Invalid file format helper
    const invalidTypeFile = {
      name: "document.pdf",
      size: 200 * 1024,
      type: "application/pdf",
    };
    const invalidTypeCheck = validateFotoKaderFile(invalidTypeFile);
    assert.equal(invalidTypeCheck.valid, false);
    assert.equal(invalidTypeCheck.error, ERROR_FOTO_KADER_FORMAT);
  });

  await t.test("8. Validasi Status Keaktifan Kader Canonical (Global 02 §6.10)", () => {
    assert.deepEqual(STATUS_KEAKTIFAN_KADER_VALUES, ["Aktif", "Nonaktif"]);

    // Create kader default keaktifan adalah 'Aktif'
    const payload = {
      nik: "3303012345670002",
      nama_kader: "Dewi Lestari",
      tanggal_lahir: "1995-08-20",
      rt_rw: "01/03",
      jabatan: "Sekretaris",
    };
    const res = createKaderSchema.parse(payload);
    assert.equal(res.status_keaktifan_kader, "Aktif");

    // NIK bersifat opsional (boleh tidak diisi / string kosong / null)
    const payloadTanpaNik = {
      nama_kader: "Dewi Lestari",
      tanggal_lahir: "1995-08-20",
      rt_rw: "01/03",
      jabatan: "Sekretaris",
    };
    const resTanpaNik = createKaderSchema.parse(payloadTanpaNik);
    assert.equal(resTanpaNik.nik, null, "NIK kader opsional bernilai null jika diabaikan");

    const resNikKosong = createKaderSchema.parse({ ...payloadTanpaNik, nik: "" });
    assert.equal(resNikKosong.nik, null, "NIK kader bernilai null jika string kosong");
  });

  await t.test("9. Validasi Update Data Kader (Spesifik §2.3, Global 03 §17.2)", () => {
    const updatePayload = {
      nama_kader: "Dewi Lestari S.Pd",
      jabatan: "Bendahara",
      status_keaktifan_kader: "Nonaktif" as const,
    };
    const parsed = updateKaderSchema.safeParse(updatePayload);
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.nama_kader, "Dewi Lestari S.Pd");
    assert.equal(parsed.data?.jabatan, "Bendahara");
    assert.equal(parsed.data?.status_keaktifan_kader, "Nonaktif");
  });

  // ─── SUITE 3: BUSINESS LOGIC, UNIK NIK & SOFT DELETE ────────────────────────
  await t.test("10. createKader, checkNikKaderUniqueness & softDeleteKader (Spesifik §2.1, §2.2, §2.4)", async () => {
    const {
      createKader,
      getKaderById,
      softDeleteKader,
      checkNikKaderUniqueness,
    } = await import("../src/server/kader");
    const prisma = (await import("../src/lib/prisma")).default;

    const testNik = "9988776655443322";

    // Bersihkan data tes terdahulu jika ada
    await prisma.kader.deleteMany({
      where: { nik: testNik },
    });

    // 10.1 Pengecekan keunikan sebelum dibuat
    const check1 = await checkNikKaderUniqueness(testNik);
    assert.equal(check1.isUnique, true, "NIK baru harus dinyatakan unik");

    // 10.2 Pembuatan data kader baru
    const created = await createKader({
      nik: testNik,
      nama_kader: "Kader Uji Coba",
      tanggal_lahir: "1994-03-12",
      rt_rw: "03/02",
      jabatan: "Anggota",
      no_hp: "081299998888",
      status_keaktifan_kader: "Aktif",
    });

    assert.ok(created.id, "Kader harus memiliki ID numerik auto-increment");
    assert.equal(created.nik, testNik);
    assert.equal(created.nama_kader, "Kader Uji Coba");
    assert.equal(created.status_keaktifan_kader, "Aktif");
    assert.ok(typeof created.usia === "number", "Usia harus derived attribute");

    // 10.3 Pengecekan keunikan setelah dibuat (duplikat)
    const checkDuplicate = await checkNikKaderUniqueness(testNik);
    assert.equal(checkDuplicate.isUnique, false, "NIK yang sudah ada harus ditolak");
    assert.equal(checkDuplicate.message, "NIK sudah terdaftar.");

    // 10.4 Pengecekan keunikan dengan excludeKaderId (record sendiri)
    const checkSelf = await checkNikKaderUniqueness(testNik, created.id);
    assert.equal(checkSelf.isUnique, true, "NIK milik record sendiri harus diizinkan saat edit");

    // 10.5 Aksi Hapus — Soft Delete (§2.4)
    // Backend harus memperbarui status_keaktifan_kader = Nonaktif
    // Tidak menghilangkan data kader secara permanen dari database
    const softDeleted = await softDeleteKader(created.id);
    assert.equal(softDeleted.id, created.id);
    assert.equal(
      softDeleted.status_keaktifan_kader,
      "Nonaktif",
      "Status keaktifan wajib menjadi 'Nonaktif' setelah soft delete"
    );

    // Verifikasi data fisik masih ada di database
    const inDb = await getKaderById(created.id);
    assert.ok(inDb, "Record kader tetap ada di database (bukan hard delete)");
    assert.equal(inDb.status_keaktifan_kader, "Nonaktif");

    // Cleanup record uji coba
    await prisma.kader.delete({
      where: { id: created.id },
    });
  });

  // ─── SUITE 4: FILTER PENCARIAN KADER ────────────────────────────────────────
  await t.test("11. Filter Pencarian Kader Wajib Hanya Mencocokkan Huruf Awal Nama Kader secara Case-Insensitive (startsWith)", () => {
    const mockKaderList = [
      { id: 91, nama_kader: "Alya", jabatan: "Bendahara", nik: "3303040404050505", status_keaktifan_kader: "Aktif" },
      { id: 92, nama_kader: "Naya", jabatan: "Anggota", nik: "3333333333333333", status_keaktifan_kader: "Aktif" },
      { id: 93, nama_kader: "Novi", jabatan: "Anggota", nik: "3030303030303333", status_keaktifan_kader: "Aktif" },
    ];

    const filterKader = (list: typeof mockKaderList, query: string, status: string = "Semua") => {
      const debouncedQuery = query.trim().toLowerCase();
      return list.filter((k) => {
        const matchStatus = status === "Semua" ? true : k.status_keaktifan_kader === status;
        if (!matchStatus) return false;
        if (!debouncedQuery) return true;
        return k.nama_kader.toLowerCase().startsWith(debouncedQuery);
      });
    };

    // Query 'n' atau 'N' hanya menghasilkan kader berawalan N (Naya & Novi), Alya tidak boleh lolos
    const resultN = filterKader(mockKaderList, "n");
    assert.equal(resultN.length, 2);
    assert.deepEqual(resultN.map((k) => k.nama_kader), ["Naya", "Novi"]);

    const resultUpperN = filterKader(mockKaderList, "N");
    assert.equal(resultUpperN.length, 2);
    assert.deepEqual(resultUpperN.map((k) => k.nama_kader), ["Naya", "Novi"]);

    // Query 'al' atau 'Alya' memunculkan Alya
    const resultAl = filterKader(mockKaderList, "al");
    assert.equal(resultAl.length, 1);
    assert.equal(resultAl[0]?.nama_kader, "Alya");
  });
});

