import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Modal Ekspor Excel K2 & K3 – Perilaku Banner Catatan Unduhan Suite", async (t) => {
  const rootDir = process.cwd();
  const modalEksporLaporanPath = path.join(
    rootDir,
    "src/components/laporan/modal-ekspor-excel.tsx"
  );
  const modalMasterWargaPath = path.join(
    rootDir,
    "src/components/bidan/master-warga/modal-ekspor-laporan.tsx"
  );

  await t.test("1. Verifikasi File Modal Ekspor Excel Ada", () => {
    assert.ok(
      fs.existsSync(modalEksporLaporanPath),
      `File ${modalEksporLaporanPath} harus ditemukan`
    );
    assert.ok(
      fs.existsSync(modalMasterWargaPath),
      `File ${modalMasterWargaPath} harus ditemukan`
    );
  });

  await t.test(
    "2. Verifikasi Kondisi Rendering Banner Catatan Memeriksa isDownloading, rw, jenisFile, dan bulan",
    () => {
      const content = fs.readFileSync(modalEksporLaporanPath, "utf-8");

      // Syarat rendering kondisional harus memeriksa isDownloading agar tidak muncul sebelum tombol unduh diklik
      const expectedCondition =
        'isDownloading && rw === "SEMUA" && jenisFile === "Tabel_Rekapitulasi" && bulan === "all"';
      assert.ok(
        content.includes(expectedCondition),
        `Kondisi rendering harus menyertakan: ${expectedCondition}`
      );

      // Pastikan kondisi lama (rw === "SEMUA" && bulan === "all" tanpa isDownloading) sudah tidak digunakan lagi untuk banner
      assert.ok(
        !content.includes('{rw === "SEMUA" && bulan === "all" && ('),
        "Kondisi lama tanpa isDownloading tidak boleh ada lagi pada banner estimasi waktu"
      );
    }
  );

  await t.test(
    "3. Verifikasi Teks Catatan, Ikon Info, dan Visual Styling Tetap Utuh",
    () => {
      const content = fs.readFileSync(modalEksporLaporanPath, "utf-8");

      // Verifikasi ikon Info
      assert.ok(
        content.includes('<Info className="h-4 w-4 shrink-0 text-blue-500 mt-0.5" />'),
        "Ikon Info dengan styling warna biru harus tetap dipertahankan"
      );

      // Verifikasi teks catatan estimasi waktu 15-30 detik
      assert.ok(
        content.includes("Ekspor data tahunan seluruh RW"),
        "Teks 'Ekspor data tahunan seluruh RW' harus ada"
      );
      assert.ok(
        content.includes("15–30 detik"),
        "Teks estimasi '15–30 detik' harus ada"
      );
      assert.ok(
        content.includes(
          "Mohon tetap buka jendela ini hingga unduhan dimulai."
        ),
        "Teks peringatan tetap buka jendela harus ada"
      );

      // Verifikasi CSS Tailwind dan animasi fade-in
      assert.ok(
        content.includes(
          "rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-3 text-xs text-blue-800 animate-in fade-in duration-200"
        ),
        "Styling kotak biru dan animasi fade-in harus dipertahankan persis"
      );
    }
  );

  await t.test(
    "4. Verifikasi Paritas Perilaku dengan Modal Ekspor Laporan di Master Warga",
    () => {
      const modalLaporanContent = fs.readFileSync(modalEksporLaporanPath, "utf-8");
      const masterWargaContent = fs.readFileSync(modalMasterWargaPath, "utf-8");

      const conditionString =
        'isDownloading && rw === "SEMUA" && jenisFile === "Tabel_Rekapitulasi" && bulan === "all"';

      assert.ok(
        modalLaporanContent.includes(conditionString),
        "ModalEksporExcel harus menyertakan kondisi rendering yang sama dengan Master Warga"
      );
      assert.ok(
        masterWargaContent.includes(conditionString),
        "ModalEksporLaporan di Master Warga harus menyertakan kondisi rendering tersebut"
      );
    }
  );
});

