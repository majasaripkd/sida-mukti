/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { verifyDatabaseSafety, TEST_DATABASE_NAME } from "./safety-sensor";

test("K2 Ibu Hamil: Verifikasi Choice Chips Netral & Keutuhan Fungsionalitas Form", async (t) => {
  // ─── Test 1: Verifikasi Statis Penghapusan statusColor pada Form Ibu Hamil ───
  await t.test("1. Verifikasi kode form-ibu-hamil.tsx tidak lagi mengandung statusColor", () => {
    const filePath = path.resolve(
      process.cwd(),
      "src/components/forms/k2/form-ibu-hamil.tsx"
    );
    const content = fs.readFileSync(filePath, "utf-8");

    // Pastikan tidak ada satupun prop 'statusColor' di form-ibu-hamil.tsx
    assert.equal(
      content.includes("statusColor="),
      false,
      "form-ibu-hamil.tsx tidak boleh mengandung prop statusColor lagi"
    );

    // Pastikan variabel isRed tidak lagi didefinisikan untuk mewarnai KEK
    assert.equal(
      content.includes('const isRed = option === "< 23.5 cm";'),
      false,
      "Perhitungan isRed untuk pewarnaan chip KEK harus sudah dihilangkan"
    );

    // Pastikan ChoiceChip tetap ada dan berfungsi untuk item Section 2
    assert.ok(
      content.includes('ChoiceChipGroup label="Sesuai Kurva Buku KIA — Berat Badan"'),
      "ChoiceChipGroup untuk Sesuai Kurva Buku KIA (BB) harus tetap ada"
    );
    assert.ok(
      content.includes('ChoiceChipGroup label="KEK"'),
      "ChoiceChipGroup untuk KEK harus tetap ada"
    );
    assert.ok(
      content.includes(
        'ChoiceChipGroup label="Sesuai Kurva Buku KIA — Sistole/Diastole"'
      ),
      "ChoiceChipGroup untuk Sesuai Kurva Buku KIA (Sistole/Diastole) harus tetap ada"
    );

    console.log("✓ Test 1 Passed: Seluruh statusColor pada Form Ibu Hamil berhasil dihilangkan.");
  });

  // ─── Test 2: Keamanan Database & Pengujian Fungsionalitas Skrining pada sida_mukti_test ─
  await t.test(
    "2. Pengujian end-to-end form skrining ibu hamil pada database sida_mukti_test dan verifikasi pembersihan",
    async () => {
      // Pastikan safety sensor mengunci database ke sida_mukti_test
      verifyDatabaseSafety();
      assert.equal(
        process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
        true,
        `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
      );

      const { default: prisma } = await import("../src/lib/prisma");
      const { createWarga } = await import("../src/server/warga");
      const { simpanHasilSkriningK2 } = await import("../src/server/skrining");

      // Bersihkan sisa data uji terdahulu jika ada
      const residualWarga = await prisma.master_warga.findMany({
        where: { nama: { contains: "Test Ibu Hamil Netral" } },
        select: { id: true },
      });
      if (residualWarga.length > 0) {
        const ids = residualWarga.map((w) => w.id);
        await prisma.hasil_skrining.deleteMany({ where: { warga_id: { in: ids } } });
        await prisma.siklus_reproduksi.deleteMany({ where: { warga_id: { in: ids } } });
        await prisma.antrean.deleteMany({ where: { riwayat_pendaftaran: { warga_id: { in: ids } } } });
        await prisma.alokasi_nomor_antrean.deleteMany({ where: { warga_id: { in: ids } } });
        await prisma.riwayat_pendaftaran.deleteMany({ where: { warga_id: { in: ids } } });
        await prisma.snapshot_sasaran_bulanan.deleteMany({ where: { warga_id: { in: ids } } });
        await prisma.master_warga.deleteMany({ where: { id: { in: ids } } });
      }

      const timestamp = Date.now();
      let testWargaId: number | null = null;
      let testRiwayatId: number | null = null;

      try {
        // A. Buat Data Warga Uji (Ibu Hamil) di sida_mukti_test
        const nikBumil = `3201${String(timestamp).slice(-11)}2`;
        const bumil = await createWarga({
          nik: nikBumil,
          nama: `Test Ibu Hamil Netral ${timestamp}`,
          jenis_kelamin: "Perempuan",
          tanggal_lahir: "1997-08-15",
          no_kk: `3201010101${String(timestamp).slice(-6)}`,
          status_keluarga: "Istri",
          status_pernikahan: "Kawin",
          rt_rw: "01/01",
          status_medis: "Ibu Hamil",
          status_keaktifan_warga: "Aktif",
        });
        testWargaId = bumil.id;

        // B. Buat riwayat pendaftaran untuk warga uji
        const riwayat = await prisma.riwayat_pendaftaran.create({
          data: {
            warga_id: bumil.id,
            rt_rw_saat_daftar: "01/01",
            nomor_antrean: `B${String(Math.floor(Math.random() * 900) + 100)}`,
            sasaran_saat_daftar: "Ibu Hamil",
            status_antrean: "MENUNGGU",
            tanggal_pendaftaran: new Date(),
            waktu_daftar: new Date(),
          },
        });
        testRiwayatId = riwayat.id;

        // C. Simpan hasil skrining K2 form ibu hamil dengan data Section 2
        const payloadJawaban = {
          usia_kehamilan: 16,
          berat_badan: 55,
          sesuai_kurva_bb: "Ya",
          lila: 24.5,
          kek: "≥ 23.5 cm",
          sistole: 115,
          diastole: 75,
          sesuai_kurva_sistole_diastole: "Ya",
          batuk_terus_menerus: "Tidak",
          demam_lebih_2_minggu: "Tidak",
          bb_tidak_naik_turun_2_bulan: "Tidak",
          kontak_erat_tbc: "Tidak",
          edukasi: "Ya",
          keterangan_edukasi: "Edukasi nutrisi seimbang",
          rujuk: "Tidak",
        };

        const resultSkrining = await simpanHasilSkriningK2({
          payload_utama: {
            riwayat_pendaftaran_id: riwayat.id,
            warga_id: bumil.id,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Ibu Hamil",
            payload_jawaban: payloadJawaban,
            kesimpulan_rujukan: false,
            indikator_tbc_positif: false,
          },
        });

        assert.equal(
          resultSkrining.baris_disimpan,
          1,
          "Skrining Form Ibu Hamil dengan Section 2 harus tersimpan sukses"
        );

        // Verifikasi hasil skrining tersimpan di database
        const hasil = await prisma.hasil_skrining.findFirst({
          where: {
            warga_id: bumil.id,
            kategori_form_skrining: "Form Ibu Hamil",
          },
        });
        assert.ok(hasil, "Baris hasil skrining harus tersimpan di database");
        const parsedJawaban = hasil.payload_jawaban as Record<string, any>;
        assert.equal(parsedJawaban.sesuai_kurva_bb, "Ya");
        assert.equal(parsedJawaban.kek, "≥ 23.5 cm");
        assert.equal(parsedJawaban.sesuai_kurva_sistole_diastole, "Ya");

        console.log(
          "✓ Test 2.1: Data skrining berhasil diproses dan disimpan pada sida_mukti_test."
        );
      } finally {
        // D. Pembersihan Total Seluruh Data Pengujian dari sida_mukti_test
        if (testWargaId) {
          await prisma.hasil_skrining.deleteMany({
            where: { warga_id: testWargaId },
          });
          await prisma.siklus_reproduksi.deleteMany({
            where: { warga_id: testWargaId },
          });
          if (testRiwayatId) {
            await prisma.antrean.deleteMany({
              where: { riwayat_pendaftaran_id: testRiwayatId },
            });
            await prisma.alokasi_nomor_antrean.deleteMany({
              where: { warga_id: testWargaId },
            });
            await prisma.riwayat_pendaftaran.deleteMany({
              where: { id: testRiwayatId },
            });
          }
          await prisma.snapshot_sasaran_bulanan.deleteMany({
            where: { warga_id: testWargaId },
          });
          await prisma.notifikasi.deleteMany({
            where: {
              isi_notifikasi: {
                contains: String(timestamp),
              },
            },
          });
          await prisma.master_warga.deleteMany({
            where: { id: testWargaId },
          });

          // Verifikasi pembersihan
          const remainingWarga = await prisma.master_warga.count({
            where: { id: testWargaId },
          });
          const remainingSkrining = await prisma.hasil_skrining.count({
            where: { warga_id: testWargaId },
          });
          const remainingSiklus = await prisma.siklus_reproduksi.count({
            where: { warga_id: testWargaId },
          });

          assert.equal(
            remainingWarga,
            0,
            "Data warga pengujian harus bersih 100% dari sida_mukti_test"
          );
          assert.equal(
            remainingSkrining,
            0,
            "Data skrining pengujian harus bersih 100% dari sida_mukti_test"
          );
          assert.equal(
            remainingSiklus,
            0,
            "Data siklus pengujian harus bersih 100% dari sida_mukti_test"
          );

          console.log(
            "✓ Test 2.2: Seluruh data uji di sida_mukti_test telah dibersihkan secara tuntas."
          );
        }
      }
    }
  );
});
