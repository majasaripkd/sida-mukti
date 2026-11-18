import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Master Warga Modals – Lock Outside Click & Remove Close Button Suite", async (t) => {
  const rootDir = process.cwd();

  await t.test(
    "1. Verifikasi Pop-Up Import Warga (import-warga-modal.tsx)",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/bidan/master-warga/import-warga-modal.tsx",
      );
      assert.ok(fs.existsSync(filePath), "File import-warga-modal.tsx harus ada");

      const content = fs.readFileSync(filePath, "utf-8");

      // Verifikasi kunci klik luar (backdrop)
      assert.ok(
        content.includes("closeOnBackdropClick={false}"),
        "ImportWargaModal harus menyetel closeOnBackdropClick={false}",
      );

      // Verifikasi tombol close (X) dihilangkan
      assert.ok(
        content.includes("hideCloseButton={true}"),
        "ImportWargaModal harus menyetel hideCloseButton={true}",
      );

      // Verifikasi keyboard Esc dinonaktifkan untuk akses keluar tunggal
      assert.ok(
        content.includes("closeOnEsc={false}"),
        "ImportWargaModal harus menyetel closeOnEsc={false}",
      );

      // Verifikasi tombol aksi keluar tunggal 'Kembali'
      assert.ok(
        content.includes('id="import-warga-kembali-btn"'),
        "ImportWargaModal harus memiliki tombol 'Kembali' dengan id import-warga-kembali-btn",
      );
      assert.ok(
        content.includes(">Kembali</Button>") || content.includes("Kembali\n          </Button>"),
        "ImportWargaModal harus menampilkan label tombol 'Kembali'",
      );
    },
  );

  await t.test(
    "2. Verifikasi Pop-Up Download Sasaran (download-sasaran-modal.tsx)",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/bidan/master-warga/download-sasaran-modal.tsx",
      );
      assert.ok(fs.existsSync(filePath), "File download-sasaran-modal.tsx harus ada");

      const content = fs.readFileSync(filePath, "utf-8");

      // Verifikasi kunci klik luar (backdrop)
      assert.ok(
        content.includes("closeOnBackdropClick={false}"),
        "DownloadSasaranModal harus menyetel closeOnBackdropClick={false}",
      );

      // Verifikasi tombol close (X) dihilangkan
      assert.ok(
        content.includes("hideCloseButton={true}"),
        "DownloadSasaranModal harus menyetel hideCloseButton={true}",
      );

      // Verifikasi keyboard Esc dinonaktifkan untuk akses keluar tunggal
      assert.ok(
        content.includes("closeOnEsc={false}"),
        "DownloadSasaranModal harus menyetel closeOnEsc={false}",
      );

      // Verifikasi tombol aksi keluar tunggal 'Batal'
      assert.ok(
        content.includes('id="download-sasaran-kembali-btn"'),
        "DownloadSasaranModal harus memiliki tombol aksi kembali/batal",
      );
      assert.ok(
        content.includes('{step === 1 ? "Batal" : "Kembali"}'),
        "DownloadSasaranModal harus menampilkan tombol 'Batal' pada langkah pertama",
      );
    },
  );

  await t.test(
    "3. Verifikasi Pop-Up Laporan Posyandu (modal-ekspor-laporan.tsx)",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/bidan/master-warga/modal-ekspor-laporan.tsx",
      );
      assert.ok(fs.existsSync(filePath), "File modal-ekspor-laporan.tsx harus ada");

      const content = fs.readFileSync(filePath, "utf-8");

      // Verifikasi kunci klik luar (backdrop)
      assert.ok(
        content.includes("closeOnBackdropClick={false}"),
        "ModalEksporLaporan harus menyetel closeOnBackdropClick={false}",
      );

      // Verifikasi tombol close (X) dihilangkan
      assert.ok(
        content.includes("hideCloseButton={true}"),
        "ModalEksporLaporan harus menyetel hideCloseButton={true}",
      );

      // Verifikasi keyboard Esc dinonaktifkan untuk akses keluar tunggal
      assert.ok(
        content.includes("closeOnEsc={false}"),
        "ModalEksporLaporan harus menyetel closeOnEsc={false}",
      );

      // Verifikasi tombol aksi keluar tunggal 'Batal'
      assert.ok(
        content.includes('id="btn-laporan-batal"'),
        "ModalEksporLaporan harus memiliki tombol 'Batal' dengan id btn-laporan-batal",
      );
      assert.ok(
        content.includes("<span>Batal</span>"),
        "ModalEksporLaporan harus menampilkan label 'Batal'",
      );
    },
  );

  await t.test(
    "4. Verifikasi Isolasi Komponen Modal Lain (Komponen Modal Dasar Tidak Diubah Liar)",
    () => {
      const modalBaseFilePath = path.join(rootDir, "src/components/ui/modal.tsx");
      const content = fs.readFileSync(modalBaseFilePath, "utf-8");

      // Komponen dasar Modal tetap mempertahankan default props agar tidak merusak modal lain
      assert.ok(
        content.includes("hideCloseButton = false"),
        "Modal basis harus tetap memiliki default hideCloseButton = false demi kompatibilitas modal lain",
      );
      assert.ok(
        content.includes("closeOnBackdropClick = true"),
        "Modal basis harus tetap memiliki default closeOnBackdropClick = true demi kompatibilitas modal lain",
      );
    },
  );
});
