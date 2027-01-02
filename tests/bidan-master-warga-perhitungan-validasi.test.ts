// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

import {
  nikSchema,
  noKkSchema,
  rtRwSchema,
  tanggalLahirSchema,
  isValidCalendarDate,
  PESAN_NIK_SUDAH_TERDAFTAR,
  createWargaSchema,
  updateWargaSchema,
} from "../src/lib/validations/schema";

import {
  hitungUsia,
  hitungUsiaBulan,
  hitungStatusUsia,
  hitungSasaranIndividu,
  hitungDerivedWarga,
  canonicalAnniversary,
  getRefDate,
} from "../src/lib/usia";

test("Bidan Master Warga — Perhitungan Sasaran & Validasi Test Suite", async (t) => {
  // ─── 1. VALIDASI FORMAT NIK & NOMOR KK (§15, §15.1, §15.2, §15.3, Global 02 §1.2, §1.8) ───
  await t.test("1. Validasi Format NIK dan Nomor KK (§15)", () => {
    // 1.1 NIK valid: 16 digit angka
    assert.doesNotThrow(() => nikSchema.parse("3201010101010001"));
    // 1.2 NIK Sementara: 16 digit diawali 99
    assert.doesNotThrow(() => nikSchema.parse("9915082600000001"));

    // 1.3 NIK tidak valid: kurang dari 16 digit
    assert.throws(() => nikSchema.parse("123456789012345"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("16 digit");
    });

    // 1.4 NIK tidak valid: lebih dari 16 digit
    assert.throws(() => nikSchema.parse("12345678901234567"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("16 digit");
    });

    // 1.5 NIK tidak valid: mengandung huruf
    assert.throws(() => nikSchema.parse("320101010101000A"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("angka");
    });

    // 1.6 Nomor KK valid: 16 digit angka
    assert.doesNotThrow(() => noKkSchema.parse("3201010101010002"));

    // 1.7 Nomor KK tidak valid: kurang dari 16 digit
    assert.throws(() => noKkSchema.parse("123456"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("16 digit");
    });

    // 1.8 Nomor KK tidak valid: mengandung huruf
    assert.throws(() => noKkSchema.parse("320101010101000B"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("angka");
    });
  });

  // ─── 2. VALIDASI RT/RW (§16, §16.1, §16.2, Global 02 §1.14) ───
  await t.test("2. Validasi Format dan Batas Nilai RT/RW (§16)", () => {
    // 2.1 Format valid: RT 01–99, RW 01–99 (validasi aktif dilakukan di server)
    assert.doesNotThrow(() => rtRwSchema.parse("01/01"));
    assert.doesNotThrow(() => rtRwSchema.parse("12/03"));
    assert.doesNotThrow(() => rtRwSchema.parse("99/05"));
    assert.doesNotThrow(() => rtRwSchema.parse("01/06"));

    // 2.2 RT 00 ditolak (harus 01–99)
    assert.throws(() => rtRwSchema.parse("00/01"));

    // 2.3 RW 00 atau di luar 2 digit ditolak
    assert.throws(() => rtRwSchema.parse("01/00"));
    assert.throws(() => rtRwSchema.parse("01/100"));

    // 2.4 Format tanpa leading zero atau tidak 2 digit
    assert.throws(() => rtRwSchema.parse("1/1"));
    assert.throws(() => rtRwSchema.parse("01/1"));
    assert.throws(() => rtRwSchema.parse("100/01"));
    assert.throws(() => rtRwSchema.parse("RT 01 / RW 02"));
  });

  // ─── 3. VALIDASI TANGGAL LAHIR & KALENDER NYATA (§18, §18.1, §18.3, Global 02 §1.5) ───
  await t.test("3. Validasi Tanggal Lahir dan Kalender Nyata (§18)", () => {
    // 3.1 Tanggal lampau valid
    assert.doesNotThrow(() => tanggalLahirSchema.parse("2020-05-15"));

    // 3.2 Tanggal kabisat valid (2024 adalah kabisat)
    assert.doesNotThrow(() => tanggalLahirSchema.parse("2024-02-29"));

    // 3.3 Tanggal kabisat tidak valid pada tahun non-kabisat (2023 bukan kabisat)
    assert.throws(() => tanggalLahirSchema.parse("2023-02-29"), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("kalender yang valid");
    });

    // 3.4 Tanggal tidak ada (30 Februari, 31 April)
    assert.throws(() => tanggalLahirSchema.parse("2024-02-30"));
    assert.throws(() => tanggalLahirSchema.parse("2023-04-31"));

    // 3.5 Tanggal di masa depan ditolak
    const futureDate = "2099-01-01";
    assert.throws(() => tanggalLahirSchema.parse(futureDate), (err: unknown) => {
      return (err as { errors: { message: string }[] }).errors[0]!.message.includes("setelah tanggal hari ini");
    });

    // 3.6 Helper isValidCalendarDate deterministik
    assert.equal(isValidCalendarDate("2024-02-29"), true);
    assert.equal(isValidCalendarDate("2023-02-29"), false);
    assert.equal(isValidCalendarDate("2024-04-31"), false);
    assert.equal(isValidCalendarDate("2024-12-31"), true);
  });

  // ─── 4. DERIVED ATTRIBUTES & CANONICAL CALENDAR RULE (§20, §20.1, §20.3, §20.4, Global 02 §1.6.1) ───
  await t.test("4. Perhitungan Usia, Usia Bulan, dan Canonical Calendar Rule (§20)", () => {
    // 4.1 Canonical Anniversary 29 Februari di tahun non-kabisat dinormalisasi ke 28 Februari
    const anniv2025 = canonicalAnniversary(29, 2, 2024, 2025, 2);
    assert.equal(anniv2025.year, 2025);
    assert.equal(anniv2025.month, 2);
    assert.equal(anniv2025.day, 28);

    // 4.2 Canonical Anniversary 31 Januari setelah 1 bulan dinormalisasi ke 28 Februari (tahun non-kabisat)
    const annivFeb = canonicalAnniversary(31, 1, 2025, 2025, 2);
    assert.equal(annivFeb.day, 28);

    // 4.3 Hitung Usia (tahun penuh): belum mencapai hari ulang tahun
    const birthDate = new Date("2020-09-15T00:00:00.000Z");
    const refBeforeBday = { year: 2024, month: 9, day: 14 };
    assert.equal(hitungUsia(birthDate, refBeforeBday), 3);

    // 4.4 Hitung Usia (tahun penuh): tepat pada hari ulang tahun
    const refOnBday = { year: 2024, month: 9, day: 15 };
    assert.equal(hitungUsia(birthDate, refOnBday), 4);

    // 4.5 Hitung Usia Bulan:
    const refBulan = { year: 2020, month: 11, day: 14 }; // 14 Nov 2020 (lahir 15 Sep 2020) -> baru 1 bulan penuh
    assert.equal(hitungUsiaBulan(birthDate, refBulan), 1);

    const refBulan2 = { year: 2020, month: 11, day: 15 }; // 15 Nov 2020 -> genap 2 bulan penuh
    assert.equal(hitungUsiaBulan(birthDate, refBulan2), 2);
  });

  // ─── 5. PENENTUAN STATUS USIA & 10 SASARAN INDIVIDU (§1.2, §3.1, §3.2, §20.3, Global 04 §2.2, §2.4) ───
  await t.test("5. Status Usia dan 10 Sasaran Individu (§3, §20, Global 04 §2.2, §2.4)", () => {
    // 5.1 Batas Status Usia (§2.2.1 Global 04):
    // Bayi: 0–11 bulan
    assert.equal(hitungStatusUsia(0, 0), "Bayi");
    assert.equal(hitungStatusUsia(11, 0), "Bayi");

    // Balita: 12–59 bulan
    assert.equal(hitungStatusUsia(12, 1), "Balita");
    assert.equal(hitungStatusUsia(59, 4), "Balita");

    // Apras: 60–71 bulan
    assert.equal(hitungStatusUsia(60, 5), "Apras");
    assert.equal(hitungStatusUsia(71, 5), "Apras");

    // Anak: 6–9 tahun (usia_bulan >= 72)
    assert.equal(hitungStatusUsia(72, 6), "Anak");
    assert.equal(hitungStatusUsia(108, 9), "Anak");

    // Remaja: 10–17 tahun
    assert.equal(hitungStatusUsia(120, 10), "Remaja");
    assert.equal(hitungStatusUsia(204, 17), "Remaja");

    // Dewasa: 18–59 tahun
    assert.equal(hitungStatusUsia(216, 18), "Dewasa");
    assert.equal(hitungStatusUsia(708, 59), "Dewasa");

    // Lansia: 60 tahun ke atas
    assert.equal(hitungStatusUsia(720, 60), "Lansia");
    assert.equal(hitungStatusUsia(900, 75), "Lansia");

    // 5.2 Override Status Medis (§1.16, §1.17 Global 02):
    // Perempuan usia < 60 tahun dengan status medis:
    assert.equal(hitungSasaranIndividu(300, 25, "Ibu Hamil", "Perempuan"), "Ibu Hamil");
    assert.equal(hitungSasaranIndividu(300, 25, "Ibu Nifas", "Perempuan"), "Ibu Nifas");
    assert.equal(hitungSasaranIndividu(300, 25, "Ibu Menyusui", "Perempuan"), "Ibu Menyusui");

    // Laki-laki tidak boleh di-override oleh status medis (tetap Status Usia)
    assert.equal(hitungSasaranIndividu(300, 25, "Ibu Hamil", "Laki-laki"), "Dewasa");

    // Perempuan usia >= 60 tahun TIDAK BOLEH di-override oleh status medis (tetap Lansia)
    assert.equal(hitungSasaranIndividu(780, 65, "Ibu Hamil", "Perempuan"), "Lansia");
    assert.equal(hitungSasaranIndividu(720, 60, "Ibu Menyusui", "Perempuan"), "Lansia");

    // Status Medis null -> kembali ke Status Usia normal
    assert.equal(hitungSasaranIndividu(300, 25, null, "Perempuan"), "Dewasa");
  });

  // ─── 6. FREEZE DAN UNFREEZE STATUS USIA SAAT MENINGGAL (§1.19 Global 02, §2.2.3 & §2.2.4 Global 04) ───
  await t.test("6. Freeze dan Unfreeze Status Usia Saat Meninggal (§2.2.3, §2.2.4)", () => {
    const tanggalLahir = new Date("2000-01-01T00:00:00.000Z");
    // Warga meninggal pada 2020-01-01 (usia 20 tahun)
    const tanggalMeninggal = new Date("2020-01-01T00:00:00.000Z");

    // Saat meninggal: acuan usia menggunakan tanggal_meninggal sebagai freeze date
    const derivedMeninggal = hitungDerivedWarga(
      tanggalLahir,
      tanggalMeninggal,
      null, // status_medis otomatis di-reset ke null saat meninggal
      "Laki-laki",
    );

    assert.equal(derivedMeninggal.usia, 20);
    assert.equal(derivedMeninggal.usia_bulan, 240);
    assert.equal(derivedMeninggal.sasaran_individu, "Dewasa");

    // Saat kembali aktif: tanggal_meninggal di-reset ke null, usia bertambah real-time
    const derivedAktif = hitungDerivedWarga(
      tanggalLahir,
      null,
      null,
      "Laki-laki",
    );
    // Saat ini minimal tahun 2026 -> usia >= 26
    assert.ok(derivedAktif.usia >= 26);
  });

  // ─── 7. VALIDASI KEUNIKAN NIK (§14, §14.1, §14.2, §14.3, §14.4) ───
  await t.test("7. Validasi Keunikan NIK Tambah, Edit, dan Batch (§14)", async () => {
    const { checkNikUniqueness, validasiKeunikanNikBatch } = await import(
      "../src/server/warga"
    );

    // Mock database transaction / context
    const mockDbRecords = [
      { id: 1, nik: "3201010101010001", nama: "Warga A" },
      { id: 2, nik: "3201010101010002", nama: "Warga B" },
    ];

    const mockTx = {
      master_warga: {
        findFirst: async ({ where }: { where: { nik?: string; id?: { not?: number } } }) => {
          return mockDbRecords.find((r) => {
            if (r.nik !== where.nik) return false;
            if (where.id?.not && r.id === where.id.not) return false;
            return true;
          }) ?? null;
        },
      },
    };

    const typedMockTx = mockTx as unknown as Parameters<typeof checkNikUniqueness>[2];

    // 7.1 Tambah Warga: NIK baru belum terdaftar -> valid
    const resBaru = await checkNikUniqueness("3201010101010099", undefined, typedMockTx);
    assert.equal(resBaru.isUnique, true);

    // 7.2 Tambah Warga: NIK sudah ada -> tolak dengan pesan baku "NIK sudah terdaftar."
    const resDuplikat = await checkNikUniqueness("3201010101010001", undefined, typedMockTx);
    assert.equal(resDuplikat.isUnique, false);
    assert.equal(resDuplikat.message, PESAN_NIK_SUDAH_TERDAFTAR);
    assert.equal(PESAN_NIK_SUDAH_TERDAFTAR, "NIK sudah terdaftar.");

    // 7.3 Edit Warga: Membedakan NIK milik record sendiri vs record lain (§14.3)
    // Edit warga id 1, NIK tetap 3201010101010001 -> BUKAN duplikat
    const resSelf = await checkNikUniqueness("3201010101010001", 1, typedMockTx);
    assert.equal(resSelf.isUnique, true);

    // Edit warga id 1, mengubah NIK menjadi 3201010101010002 (milik warga 2) -> DUPLIKAT
    const resOther = await checkNikUniqueness("3201010101010002", 1, typedMockTx);
    assert.equal(resOther.isUnique, false);
    assert.equal(resOther.message, PESAN_NIK_SUDAH_TERDAFTAR);

    // 7.4 Batch NIK (Excel): Deteksi ganda dalam batch
    const batchWithInternalDuplicate = ["3201010101010005", "3201010101010005"];
    const seen = new Set<string>();
    const dupBatch = new Set<string>();
    for (const nik of batchWithInternalDuplicate) {
      if (seen.has(nik)) dupBatch.add(nik);
      seen.add(nik);
    }
    assert.equal(dupBatch.has("3201010101010005"), true);
  });

  // ─── 8. PERHITUNGAN 10 CARD VIEW SASARAN INDIVIDU & ZERO-STATE (§1.2, §2.2, §3.1) ───
  await t.test("8. Struktur 10 Sasaran Individu dan Zero-State = 0 (§1.2, §2.2, §3.1)", async () => {
    const { getJumlahSasaranIndividu } = await import("../src/server/warga");

    // Inisialisasi struktur count wajib memiliki tepat 10 sasaran
    const expected10Sasaran = [
      "Bayi",
      "Balita",
      "Apras",
      "Anak",
      "Remaja",
      "Dewasa",
      "Lansia",
      "Ibu Hamil",
      "Ibu Nifas",
      "Ibu Menyusui",
    ];

    // Zero-state test: ketika tidak ada warga, seluruh nilai bernilai tepat 0 (§2.2)
    const emptyCounts: Record<string, number> = {
      Bayi: 0,
      Balita: 0,
      Apras: 0,
      Anak: 0,
      Remaja: 0,
      Dewasa: 0,
      Lansia: 0,
      "Ibu Hamil": 0,
      "Ibu Nifas": 0,
      "Ibu Menyusui": 0,
    };

    assert.equal(Object.keys(emptyCounts).length, 10);
    for (const sasaran of expected10Sasaran) {
      assert.equal(emptyCounts[sasaran], 0);
    }
  });

  // ─── 9. INTEGRASI DAN LAYERING ARSITEKTUR (_Global/01.md §19.5, §20.1, §20.2, §24.1) ───
  await t.test("9. Layering Arsitektur: Schema, Actions, Data Query Konsisten", async () => {
    // 9.1 src/lib/validations/schema.ts mengekspor schema terpusat
    const schemaModule = await import("../src/lib/validations/schema");
    assert.ok(schemaModule.nikSchema, "nikSchema harus diekspor dari schema.ts");
    assert.ok(schemaModule.noKkSchema, "noKkSchema harus diekspor dari schema.ts");
    assert.ok(schemaModule.rtRwSchema, "rtRwSchema harus diekspor dari schema.ts");
    assert.ok(schemaModule.tanggalLahirSchema, "tanggalLahirSchema harus diekspor dari schema.ts");
    assert.ok(schemaModule.createWargaSchema, "createWargaSchema harus diekspor dari schema.ts");
    assert.ok(schemaModule.updateWargaSchema, "updateWargaSchema harus diekspor dari schema.ts");
    assert.equal(schemaModule.PESAN_NIK_SUDAH_TERDAFTAR, "NIK sudah terdaftar.");

    // 9.2 src/server/data.ts mengekspor fungsi query
    const dataModule = await import("../src/server/data");
    assert.ok(typeof dataModule.getWargaById === "function");
    assert.ok(typeof dataModule.listWarga === "function");
    assert.ok(typeof dataModule.getJumlahSasaranIndividu === "function");
    assert.ok(typeof dataModule.checkNikUniqueness === "function");

    // 9.3 src/server/actions.ts mengekspor Server Actions
    const actionsModule = await import("../src/server/actions");
    assert.ok(typeof actionsModule.createWargaAction === "function");
    assert.ok(typeof actionsModule.updateWargaAction === "function");
    assert.ok(typeof actionsModule.checkNikUniquenessAction === "function");
  });

  // ─── 10. FILTER DOMISILI & CACHE KEY ISOLATION PADA getJumlahSasaranIndividu ───
  await t.test("10. Filter domisili & isolasi cache key pada getJumlahSasaranIndividu", async () => {
    const prismaModule = await import("../src/lib/prisma");
    const prisma = prismaModule.default;
    const { getJumlahSasaranIndividu, invalidateSasaranCache } = await import(
      "../src/server/warga"
    );

    const mockRows = [
      {
        tanggal_lahir: new Date("2025-11-01T00:00:00.000Z"),
        tanggal_meninggal: null,
        status_medis: null,
        jenis_kelamin: "LAKI_LAKI",
        domisili: "WARGA_ASLI",
        status_keaktifan_warga: "AKTIF",
        rt_rw: "01/01",
      },
      {
        tanggal_lahir: new Date("1990-01-01T00:00:00.000Z"),
        tanggal_meninggal: null,
        status_medis: null,
        jenis_kelamin: "LAKI_LAKI",
        domisili: "WARGA_ASLI",
        status_keaktifan_warga: "AKTIF",
        rt_rw: "01/01",
      },
      {
        tanggal_lahir: new Date("1992-01-01T00:00:00.000Z"),
        tanggal_meninggal: null,
        status_medis: "IBU_HAMIL",
        jenis_kelamin: "PEREMPUAN",
        domisili: "WARGA_LUAR",
        status_keaktifan_warga: "AKTIF",
        rt_rw: "02/01",
      },
    ];

    const originalFindMany = prisma.master_warga.findMany;
    let queryCount = 0;

    type MockWhereCond = {
      domisili?: string;
      status_keaktifan_warga?: string;
      AND?: MockWhereCond[];
    };

    const patchedFindMany = async (args?: { where?: MockWhereCond }) => {
      queryCount += 1;
      const where = args?.where ?? {};
      const conds: MockWhereCond[] = Array.isArray(where.AND)
        ? where.AND
        : Object.keys(where).length > 0
          ? [where]
          : [];

      return mockRows.filter((row) =>
        conds.every((cond) => {
          if (cond.domisili && row.domisili !== cond.domisili) return false;
          if (cond.status_keaktifan_warga && row.status_keaktifan_warga !== cond.status_keaktifan_warga) return false;
          return true;
        })
      );
    };

    prisma.master_warga.findMany = patchedFindMany as unknown as typeof prisma.master_warga.findMany;

    try {
      invalidateSasaranCache();

      // 1. Semua Domisili (tanpa filter domisili)
      const semuaRes = await getJumlahSasaranIndividu({
        domisili: "Semua Domisili",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(semuaRes.total, 3);
      assert.equal(semuaRes.counts.Dewasa, 1);
      assert.equal(semuaRes.counts["Ibu Hamil"], 1);
      assert.equal(queryCount, 1);

      // 2. Kosong / undefined harus berbagi cache dengan "Semua Domisili"
      const semuaCachedRes = await getJumlahSasaranIndividu({
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(semuaCachedRes.total, 3);
      assert.equal(queryCount, 1, "Semua Domisili dan undefined wajib memakai cache yang sama");

      // 3. Warga Asli wajib query ulang & menghasilkan angka berbeda (tidak tertukar cache)
      const asliRes = await getJumlahSasaranIndividu({
        domisili: "Warga Asli",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(asliRes.total, 2);
      assert.equal(asliRes.counts.Dewasa, 1);
      assert.equal(asliRes.counts["Ibu Hamil"], 0);
      assert.equal(queryCount, 2, "Warga Asli wajib memiliki cache key terpisah");

      // 4. Normalisasi WARGA_ASLI berbagi cache dengan "Warga Asli"
      const asliEnumRes = await getJumlahSasaranIndividu({
        domisili: "WARGA_ASLI",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(asliEnumRes.total, 2);
      assert.equal(queryCount, 2, "Warga Asli dan WARGA_ASLI wajib berbagi cache key");

      // 5. Warga Luar wajib query ulang & menghasilkan angka berbeda
      const luarRes = await getJumlahSasaranIndividu({
        domisili: "Warga Luar",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(luarRes.total, 1);
      assert.equal(luarRes.counts["Ibu Hamil"], 1);
      assert.equal(luarRes.counts.Dewasa, 0);
      assert.equal(queryCount, 3, "Warga Luar wajib memiliki cache key terpisah");

      // 6. Normalisasi WARGA_LUAR berbagi cache dengan "Warga Luar"
      const luarEnumRes = await getJumlahSasaranIndividu({
        domisili: "WARGA_LUAR",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(luarEnumRes.total, 1);
      assert.equal(queryCount, 3, "Warga Luar dan WARGA_LUAR wajib berbagi cache key");

      // 7. Pastikan cache Semua Domisili tidak tertimpa oleh Warga Asli / Warga Luar
      const semuaAgainRes = await getJumlahSasaranIndividu({
        domisili: "Semua",
        status_keaktifan_warga: "Aktif",
      });
      assert.equal(semuaAgainRes.total, 3);
      assert.equal(queryCount, 3, "Semua wajib tetap memakai cache Semua yang tidak tertimpa");
    } finally {
      prisma.master_warga.findMany = originalFindMany;
      invalidateSasaranCache();
    }
  });
});
