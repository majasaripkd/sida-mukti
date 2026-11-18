import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Modal Ekspor Excel K3 – UI Clean & Precision Suite", async (t) => {
  const rootDir = process.cwd();
  const filePath = path.join(
    rootDir,
    "src/components/laporan/modal-ekspor-excel.tsx"
  );

  const content = fs.readFileSync(filePath, "utf-8");

  await t.test("1. Verifikasi Elemen Badge 'Output: Dewasa/Lansia' telah dihilangkan dari Langkah 1", () => {
    // Tidak boleh ada badge Output: Dewasa/Lansia di Langkah 1
    assert.ok(
      !content.includes("Output: Dewasa/Lansia"),
      "Badge 'Output: Dewasa/Lansia' harus sudah dihilangkan sepenuhnya"
    );
  });

  await t.test(
    "2. Verifikasi Seluruh Deskripsi Dewasa/Lansia pada Tabel Rekapitulasi & Data Register telah dihilangkan",
    () => {
      // Deskripsi panjang tidak boleh ada lagi di file
      assert.ok(
        !content.includes(
          "Agregasi indikator pelayanan Dewasa/Lansia, IMT, LP, TD, GDS, Jiwa, PUMA/PPOK, SKILAS, AKS, edukasi & rujukan."
        ),
        "Deskripsi Tabel Rekapitulasi K3 harus sudah dihilangkan"
      );
      assert.ok(
        !content.includes(
          "Daftar identitas sasaran Dewasa/Lansia dan rekapitulasi jumlah kunjungan bulanan Januari–Desember."
        ),
        "Deskripsi Data Register K3 harus sudah dihilangkan"
      );
    }
  );

  await t.test(
    "3. Verifikasi Tata Letak Kartu K3 Padat, Seimbang, dan Rapi (Padding & Height)",
    () => {
      // Kartu K3 pada tab arsip harus mengadopsi styling yang seimbang dan padat
      assert.ok(
        content.includes("py-3.5 px-4 min-h-[52px]"),
        "Kartu K3 harus menggunakan padding py-3.5 px-4 dan min-h-[52px] agar padat dan seimbang"
      );
      assert.ok(
        content.includes("items-center justify-between"),
        "Kartu K3 harus menggunakan alignment vertikal dan horizontal yang rapi"
      );
    }
  );

  await t.test(
    "4. Verifikasi Judul Kartu dan Ikon Centang Hijau Tetap Sesuai Semula",
    () => {
      assert.ok(
        content.includes("Tabel Rekapitulasi"),
        "Judul 'Tabel Rekapitulasi' harus tetap ada"
      );
      assert.ok(
        content.includes("Data Register"),
        "Judul 'Data Register' harus tetap ada"
      );
      assert.ok(
        content.includes('font-semibold text-gray-900 text-sm'),
        "Gaya font judul harus dipertahankan sama persis"
      );
      assert.ok(
        content.includes('CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0"'),
        "Ikon centang hijau (CheckCircle2) harus tetap ada dan memiliki ukuran yang sama"
      );
    }
  );

  await t.test(
    "5. Verifikasi Interaktivitas & Navigasi (Tombol Batal, Lanjut, dan Pilihan Opsi)",
    () => {
      assert.ok(
        content.includes('id="btn-pilih-tabel-rekapitulasi"'),
        "Opsi Tabel Rekapitulasi harus tetap memiliki id interaktif"
      );
      assert.ok(
        content.includes('id="btn-pilih-data-register"'),
        "Opsi Data Register harus tetap memiliki id interaktif"
      );
      assert.ok(
        content.includes('id="btn-ekspor-lanjut"'),
        "Tombol Lanjut harus tetap ada dan berfungsi"
      );
      assert.ok(
        content.includes("onClick={handleClose}"),
        "Tombol Batal harus tetap ada dan menutup modal"
      );
    }
  );
});

