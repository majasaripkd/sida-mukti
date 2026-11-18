import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Modal Ekspor Excel K2 – UI Clean & Precision Layout Suite", async (t) => {
  const rootDir = process.cwd();
  const filePath = path.join(
    rootDir,
    "src/components/laporan/modal-ekspor-excel.tsx"
  );

  const content = fs.readFileSync(filePath, "utf-8");

  await t.test(
    "1. Verifikasi Seluruh Deskripsi di Langkah 1 (Tabel Rekapitulasi & Data Register) telah dihilangkan",
    () => {
      // Deskripsi Tabel Rekapitulasi tidak boleh ada di file
      assert.ok(
        !content.includes(
          "Agregasi indikator pelayanan, penimbangan, skrining kesehatan, dan rujukan per periode."
        ),
        "Deskripsi Tabel Rekapitulasi di Langkah 1 harus sudah dihilangkan"
      );

      // Deskripsi Data Register tidak boleh ada di file
      assert.ok(
        !content.includes(
          "Daftar identitas sasaran dan rekapitulasi jumlah kunjungan bulanan Januari–Desember."
        ),
        "Deskripsi Data Register di Langkah 1 harus sudah dihilangkan"
      );
    }
  );

  await t.test(
    "2. Verifikasi Seluruh Deskripsi Sasaran di Langkah 2 telah dihilangkan",
    () => {
      // Deskripsi Ibu Hamil/Nifas/Menyusui tidak boleh ada di file
      assert.ok(
        !content.includes(
          "Mencakup Sasaran Individu Ibu Hamil & Sasaran Gabungan Ibu Nifas/Menyusui"
        ),
        "Deskripsi sasaran Ibu Hamil/Nifas/Menyusui di Langkah 2 harus sudah dihilangkan"
      );

      // Deskripsi Bayi/Balita/Apras tidak boleh ada di file
      assert.ok(
        !content.includes(
          "Mencakup Sasaran Gabungan Bayi (0-11 bln), Balita (12-59 bln), Apras (60-71 bln)"
        ),
        "Deskripsi sasaran Bayi/Balita/Apras di Langkah 2 harus sudah dihilangkan"
      );

      // Deskripsi Anak/Remaja tidak boleh ada di file
      assert.ok(
        !content.includes(
          "Mencakup sasaran usia 6-9 tahun dan 10-17 tahun serta indikator HEEADSSS"
        ),
        "Deskripsi sasaran Anak/Remaja di Langkah 2 harus sudah dihilangkan"
      );
    }
  );

  await t.test(
    "3. Verifikasi Tata Letak Kartu Langkah 1 & Langkah 2 Padat, Rapi, dan Sejajar Vertikal",
    () => {
      // Kartu di Langkah 1 dan 2 menggunakan padding py-3.5 px-4 dan min-h-[52px]
      assert.ok(
        content.includes("py-3.5 px-4 min-h-[52px]"),
        "Kartu pilihan harus mengadopsi py-3.5 px-4 dan min-h-[52px] agar proporsional dan padat"
      );

      // Kartu menggunakan items-center justify-between untuk vertical center alignment
      assert.ok(
        content.includes("items-center justify-between"),
        "Kartu pilihan harus menggunakan items-center justify-between untuk kesejajaran vertikal"
      );

      // Tidak ada lagi mt-0.5 pada ikon centang di Langkah 2 yang menyebabkan misalignment
      const step2Section = content.slice(
        content.indexOf("Langkah 2: Pilih Sasaran Output"),
        content.indexOf("STEP WILAYAH & WAKTU")
      );
      assert.ok(
        !step2Section.includes("mt-0.5"),
        "Ikon centang di Langkah 2 tidak boleh memiliki offset mt-0.5 agar rata tengah vertikal sempurna"
      );
    }
  );

  await t.test(
    "4. Verifikasi Judul Kartu dan Ikon Centang Hijau Tetap Sesuai Semula",
    () => {
      // Judul Langkah 1
      assert.ok(
        content.includes("Tabel Rekapitulasi"),
        "Judul 'Tabel Rekapitulasi' harus tetap ada"
      );
      assert.ok(
        content.includes("Data Register"),
        "Judul 'Data Register' harus tetap ada"
      );

      // Judul Langkah 2 (Sasaran K2)
      assert.ok(
        content.includes("Ibu Hamil / Nifas / Menyusui"),
        "Judul 'Ibu Hamil / Nifas / Menyusui' harus tetap ada"
      );
      assert.ok(
        content.includes("Bayi / Balita / Apras"),
        "Judul 'Bayi / Balita / Apras' harus tetap ada"
      );
      assert.ok(
        content.includes("Anak / Remaja"),
        "Judul 'Anak / Remaja' harus tetap ada"
      );

      // Gaya font judul tetap font-semibold text-gray-900 text-sm
      assert.ok(
        content.includes("font-semibold text-gray-900 text-sm"),
        "Gaya font judul harus dipertahankan sama persis"
      );

      // Ikon centang hijau CheckCircle2 ukuran h-4 w-4 text-emerald-600
      assert.ok(
        content.includes('CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0"'),
        "Ikon centang hijau (CheckCircle2) harus tetap ada dengan ukuran h-4 w-4 shrink-0"
      );
    }
  );

  await t.test(
    "5. Verifikasi Interaktivitas & Navigasi (Batal, Lanjut, dan Pilihan Format File)",
    () => {
      assert.ok(
        content.includes('id="btn-pilih-tabel-rekapitulasi"'),
        "Tombol Tabel Rekapitulasi harus tetap memiliki id interaktif"
      );
      assert.ok(
        content.includes('id="btn-pilih-data-register"'),
        "Tombol Data Register harus tetap memiliki id interaktif"
      );
      assert.ok(
        content.includes('id="btn-ekspor-lanjut"'),
        "Tombol Lanjut harus tetap ada dan berfungsi"
      );
      assert.ok(
        content.includes("onClick={handleClose}"),
        "Tombol Batal harus tetap ada dan memanggil handleClose"
      );
    }
  );
});

