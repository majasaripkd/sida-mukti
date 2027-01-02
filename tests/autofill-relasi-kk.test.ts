/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only & _authorization before loading server modules
import Module from "node:module";
import { NextResponse, NextRequest } from "next/server";

let mockSessionModule: string | null = "Meja Pendaftaran";

const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request.includes("_authorization") ||
    request === "@/app/api/_authorization" ||
    request === "../../_authorization"
  ) {
    return {
      requireAuthenticatedModule: async () => {
        if (!mockSessionModule) {
          return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
        }
        return { module: mockSessionModule };
      },
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";

test("Smart Pre-fill Relasi KK (Nama Ayah, Nama Ibu, Nama Pasangan) Test Suite", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    getAnggotaKeluargaByNoKk,
    hitungAutoFillRelasiKeluarga,
  } = await import("../src/server/warga");
  const { GET } = await import("../src/app/api/warga/by-kk/route");

  const timestamp = Date.now();
  const testKkStandar = `3201${String(timestamp).slice(-12)}`;
  const testKkPoligami = `3202${String(timestamp).slice(-12)}`;
  const testKkDuda = `3203${String(timestamp).slice(-12)}`;
  const testKkJanda = `3204${String(timestamp).slice(-12)}`;

  const createdWargaIds: number[] = [];

  // ─── 1. Unit Test: hitungAutoFillRelasiKeluarga (Keluarga Standar) ───────────
  await t.test("1. Aturan Relasi Standar (Keluarga Utuh)", () => {
    const anggotaStandar = [
      {
        nama: "Budi Santoso",
        jenis_kelamin: "Laki-laki",
        status_keluarga: "Kepala Keluarga",
      },
      {
        nama: "Siti Rahma",
        jenis_kelamin: "Perempuan",
        status_keluarga: "Istri",
      },
    ];

    // A. Warga baru berstatus "Anak"
    const anakPrefill = hitungAutoFillRelasiKeluarga(anggotaStandar, "Anak", "Laki-laki");
    assert.equal(anakPrefill.nama_ayah, "Budi Santoso", "Nama Ayah harus nama Kepala Keluarga (Laki-laki)");
    assert.equal(anakPrefill.nama_ibu, "Siti Rahma", "Nama Ibu harus nama Istri");
    assert.equal(anakPrefill.nama_pasangan, "", "Nama Pasangan pada Anak harus string kosong");
    assert.notEqual(anakPrefill.nama_ayah, "-", "Dilarang menggunakan tanda strip");
    assert.notEqual(anakPrefill.nama_ibu, "-", "Dilarang menggunakan tanda strip");

    // B. Warga baru berstatus "Kepala Keluarga" (Laki-laki)
    const kepalaPrefill = hitungAutoFillRelasiKeluarga(anggotaStandar, "Kepala Keluarga", "Laki-laki");
    assert.equal(kepalaPrefill.nama_ayah, "", "Nama Ayah pada Kepala Keluarga harus kosong");
    assert.equal(kepalaPrefill.nama_ibu, "", "Nama Ibu pada Kepala Keluarga harus kosong");
    assert.equal(kepalaPrefill.nama_pasangan, "Siti Rahma", "Nama Pasangan Kepala Keluarga harus nama Istri");

    // C. Warga baru berstatus "Istri" (Perempuan)
    const istriPrefill = hitungAutoFillRelasiKeluarga(anggotaStandar, "Istri", "Perempuan");
    assert.equal(istriPrefill.nama_ayah, "", "Nama Ayah pada Istri harus kosong");
    assert.equal(istriPrefill.nama_ibu, "", "Nama Ibu pada Istri harus kosong");
    assert.equal(istriPrefill.nama_pasangan, "Budi Santoso", "Nama Pasangan Istri harus nama Kepala Keluarga");

    // D. Warga baru berstatus "Lainnya"
    const lainnyaPrefill = hitungAutoFillRelasiKeluarga(anggotaStandar, "Lainnya", "Perempuan");
    assert.equal(lainnyaPrefill.nama_ayah, "", "Status Lainnya: Nama Ayah kosong");
    assert.equal(lainnyaPrefill.nama_ibu, "", "Status Lainnya: Nama Ibu kosong");
    assert.equal(lainnyaPrefill.nama_pasangan, "", "Status Lainnya: Nama Pasangan kosong");
  });

  // ─── 2. Unit Test: Kasus Poligami (> 1 Istri dalam 1 No KK) ─────────────────
  await t.test("2. Edge Case: Poligami (> 1 Istri dalam 1 No KK)", () => {
    const anggotaPoligami = [
      {
        nama: "Bambang Hermanto",
        jenis_kelamin: "Laki-laki",
        status_keluarga: "Kepala Keluarga",
      },
      {
        nama: "Dewi Lestari",
        jenis_kelamin: "Perempuan",
        status_keluarga: "Istri",
      },
      {
        nama: "Rini Wulandari",
        jenis_kelamin: "Perempuan",
        status_keluarga: "Istri",
      },
    ];

    // A. Warga baru berstatus "Anak" pada keluarga poligami:
    // Nama Ibu JANGAN diisi otomatis (biarkan kosong) agar kader mengisi manual
    const anakPrefill = hitungAutoFillRelasiKeluarga(anggotaPoligami, "Anak", "Laki-laki");
    assert.equal(anakPrefill.nama_ayah, "Bambang Hermanto", "Nama Ayah tetap terisi dari Kepala Keluarga");
    assert.equal(anakPrefill.nama_ibu, "", "Nama Ibu pada anak poligami HARUS KOSONG (kader isi manual)");
    assert.equal(anakPrefill.nama_pasangan, "");

    // B. Kepala Keluarga pada keluarga poligami:
    // Nama Pasangan JANGAN diisi otomatis (biarkan kosong)
    const kkPrefill = hitungAutoFillRelasiKeluarga(anggotaPoligami, "Kepala Keluarga", "Laki-laki");
    assert.equal(kkPrefill.nama_pasangan, "", "Nama Pasangan Kepala Keluarga poligami HARUS KOSONG");

    // C. Masing-masing Istri pada keluarga poligami:
    // Nama Pasangan TETAP terisi otomatis mengambil nama Kepala Keluarga
    const istriPrefill = hitungAutoFillRelasiKeluarga(anggotaPoligami, "Istri", "Perempuan");
    assert.equal(istriPrefill.nama_pasangan, "Bambang Hermanto", "Nama Pasangan Istri poligami TETAP Kepala Keluarga");
  });

  // ─── 3. Unit Test: Kasus Single Parent (Duda & Janda) ────────────────────────
  await t.test("3. Edge Case: Single Parent (Duda & Janda)", () => {
    // A. Kasus Duda (Kepala Keluarga Laki-laki, tidak ada Istri)
    const anggotaDuda = [
      {
        nama: "Ahmad Dahlan",
        jenis_kelamin: "Laki-laki",
        status_keluarga: "Kepala Keluarga",
      },
    ];
    const anakDudaPrefill = hitungAutoFillRelasiKeluarga(anggotaDuda, "Anak", "Laki-laki");
    assert.equal(anakDudaPrefill.nama_ayah, "Ahmad Dahlan", "Duda: Nama Ayah terisi");
    assert.equal(anakDudaPrefill.nama_ibu, "", "Duda: Nama Ibu kosong");
    assert.equal(anakDudaPrefill.nama_pasangan, "", "Duda: Nama Pasangan kosong");

    const kkDudaPrefill = hitungAutoFillRelasiKeluarga(anggotaDuda, "Kepala Keluarga", "Laki-laki");
    assert.equal(kkDudaPrefill.nama_pasangan, "", "Duda: Pasangan Kepala Keluarga kosong");

    // B. Kasus Janda (Kepala Keluarga Perempuan, tidak ada Suami)
    const anggotaJanda = [
      {
        nama: "Maryam Susanti",
        jenis_kelamin: "Perempuan",
        status_keluarga: "Kepala Keluarga",
      },
    ];
    const anakJandaPrefill = hitungAutoFillRelasiKeluarga(anggotaJanda, "Anak", "Perempuan");
    assert.equal(anakJandaPrefill.nama_ayah, "", "Janda: Nama Ayah kosong");
    assert.equal(anakJandaPrefill.nama_ibu, "Maryam Susanti", "Janda: Nama Ibu terisi dari Kepala Keluarga Perempuan");
    assert.equal(anakJandaPrefill.nama_pasangan, "", "Janda: Nama Pasangan kosong");

    const kkJandaPrefill = hitungAutoFillRelasiKeluarga(anggotaJanda, "Kepala Keluarga", "Perempuan");
    assert.equal(kkJandaPrefill.nama_pasangan, "", "Janda: Pasangan Kepala Keluarga Perempuan kosong");
  });

  // ─── 4. Unit Test: Tanpa Relasi / KK Kosong ─────────────────────────────────
  await t.test("4. Tidak Ada Relasi / KK Kosong", () => {
    const emptyPrefill = hitungAutoFillRelasiKeluarga([], "Anak", "Laki-laki");
    assert.equal(emptyPrefill.nama_ayah, "");
    assert.equal(emptyPrefill.nama_ibu, "");
    assert.equal(emptyPrefill.nama_pasangan, "");

    const noStatusPrefill = hitungAutoFillRelasiKeluarga(
      [{ nama: "Test", jenis_kelamin: "Laki-laki", status_keluarga: "Kepala Keluarga" }],
      null,
    );
    assert.equal(noStatusPrefill.nama_ayah, "");
    assert.equal(noStatusPrefill.nama_ibu, "");
    assert.equal(noStatusPrefill.nama_pasangan, "");
  });

  // ─── 5. Database Integration: getAnggotaKeluargaByNoKk ──────────────────────
  await t.test("5. Database Helper: getAnggotaKeluargaByNoKk memfilter warga aktif dalam KK", async () => {
    const nik1 = `3201${String(timestamp).slice(-12)}`;
    const nik2 = `3202${String(timestamp).slice(-12)}`;
    const nikMeninggal = `3203${String(timestamp).slice(-12)}`;
    const nikPindah = `3204${String(timestamp).slice(-12)}`;
    const nikBedaKk = `3205${String(timestamp).slice(-12)}`;

    // Buat data uji pada database laboratorium sida_mukti_test
    const w1 = await prisma.master_warga.create({
      data: {
        nik: nik1,
        nama: "Ayah Uji KK",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1980-01-01"),
        no_kk: testKkStandar,
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        rt_rw: "01/05",
        status_keaktifan_warga: "AKTIF",
      },
    });
    createdWargaIds.push(w1.id);

    const w2 = await prisma.master_warga.create({
      data: {
        nik: nik2,
        nama: "Ibu Uji KK",
        jenis_kelamin: "PEREMPUAN",
        tanggal_lahir: new Date("1982-05-15"),
        no_kk: testKkStandar,
        status_keluarga: "ISTRI",
        status_pernikahan: "KAWIN",
        rt_rw: "01/05",
        status_keaktifan_warga: "AKTIF",
      },
    });
    createdWargaIds.push(w2.id);

    const wMeninggal = await prisma.master_warga.create({
      data: {
        nik: nikMeninggal,
        nama: "Kakek Meninggal KK",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1950-01-01"),
        no_kk: testKkStandar,
        status_keluarga: "LAINNYA",
        status_pernikahan: "CERAI_MATI",
        rt_rw: "01/05",
        status_keaktifan_warga: "MENINGGAL",
        tanggal_meninggal: new Date("2024-01-01"),
      },
    });
    createdWargaIds.push(wMeninggal.id);

    const wPindah = await prisma.master_warga.create({
      data: {
        nik: nikPindah,
        nama: "Paman Pindah KK",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1975-01-01"),
        no_kk: testKkStandar,
        status_keluarga: "LAINNYA",
        status_pernikahan: "BELUM_KAWIN",
        rt_rw: "01/05",
        status_keaktifan_warga: "PINDAH",
      },
    });
    createdWargaIds.push(wPindah.id);

    const wBedaKk = await prisma.master_warga.create({
      data: {
        nik: nikBedaKk,
        nama: "Warga Beda KK",
        jenis_kelamin: "LAKI_LAKI",
        tanggal_lahir: new Date("1990-01-01"),
        no_kk: `9999${String(timestamp).slice(-12)}`,
        status_keluarga: "KEPALA_KELUARGA",
        status_pernikahan: "KAWIN",
        rt_rw: "01/05",
        status_keaktifan_warga: "AKTIF",
      },
    });
    createdWargaIds.push(wBedaKk.id);

    // Jalankan getAnggotaKeluargaByNoKk
    const result = await getAnggotaKeluargaByNoKk(testKkStandar);

    // Verifikasi hanya anggota aktif dalam KK yang sama yang diambil
    assert.equal(result.length, 2, "Hanya 2 anggota aktif yang harus dikembalikan");
    const names = result.map((r) => r.nama);
    assert.ok(names.includes("Ayah Uji KK"));
    assert.ok(names.includes("Ibu Uji KK"));
    assert.ok(!names.includes("Kakek Meninggal KK"), "Warga meninggal tidak boleh disertakan");
    assert.ok(!names.includes("Paman Pindah KK"), "Warga pindah tidak boleh disertakan");
    assert.ok(!names.includes("Warga Beda KK"), "Warga beda KK tidak boleh disertakan");

    // Verifikasi mapping enum
    const ayah = result.find((r) => r.nama === "Ayah Uji KK")!;
    assert.equal(ayah.jenis_kelamin, "Laki-laki");
    assert.equal(ayah.status_keluarga, "Kepala Keluarga");
    assert.equal(ayah.status_keaktifan_warga, "Aktif");

    // Verifikasi input invalid
    const emptyRes = await getAnggotaKeluargaByNoKk("123");
    assert.deepEqual(emptyRes, []);
  });

  // ─── 6. Route Handler GET /api/warga/by-kk ──────────────────────────────────
  await t.test("6. Route Handler GET /api/warga/by-kk verifikasi otentikasi & respons", async () => {
    // A. Tanpa Otentikasi -> HTTP 401 UNAUTHENTICATED
    mockSessionModule = null;
    const reqUnauth = new NextRequest(
      `http://localhost:3000/api/warga/by-kk?no_kk=${testKkStandar}`,
    );
    const resUnauth = await GET(reqUnauth);
    assert.equal(resUnauth.status, 401, "Akses tanpa otentikasi harus HTTP 401");

    // B. Dengan Otentikasi tapi no_kk tidak valid -> HTTP 400
    mockSessionModule = "Meja Pendaftaran";
    const reqInvalid = new NextRequest(
      "http://localhost:3000/api/warga/by-kk?no_kk=12345",
    );
    const resInvalid = await GET(reqInvalid);
    assert.equal(resInvalid.status, 400, "no_kk < 16 digit harus HTTP 400");
    const jsonInvalid = await resInvalid.json();
    assert.equal(jsonInvalid.success, false);

    // C. Dengan Otentikasi & no_kk valid -> HTTP 200 dengan data anggota
    const reqValid = new NextRequest(
      `http://localhost:3000/api/warga/by-kk?no_kk=${testKkStandar}`,
    );
    const resValid = await GET(reqValid);
    assert.equal(resValid.status, 200, "no_kk valid harus HTTP 200");
    const jsonValid = await resValid.json();
    assert.equal(jsonValid.success, true);
    assert.equal(jsonValid.data.length, 2);

    // D. Dengan query param status_keluarga=Anak -> kembalikan field prefill
    const reqPrefill = new NextRequest(
      `http://localhost:3000/api/warga/by-kk?no_kk=${testKkStandar}&status_keluarga=Anak&jenis_kelamin=Laki-laki`,
    );
    const resPrefill = await GET(reqPrefill);
    assert.equal(resPrefill.status, 200);
    const jsonPrefill = await resPrefill.json();
    assert.equal(jsonPrefill.success, true);
    assert.ok(jsonPrefill.prefill);
    assert.equal(jsonPrefill.prefill.nama_ayah, "Ayah Uji KK");
    assert.equal(jsonPrefill.prefill.nama_ibu, "Ibu Uji KK");
    assert.equal(jsonPrefill.prefill.nama_pasangan, "");
  });

  // ─── 7. Cleanup Data Testing ────────────────────────────────────────────────
  await t.test("7. Cleanup data dummy pengujian dari laboratorium database", async () => {
    if (createdWargaIds.length > 0) {
      await prisma.master_warga.deleteMany({
        where: { id: { in: createdWargaIds } },
      });
    }
  });
});

