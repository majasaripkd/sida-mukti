import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Modal Ekspor Excel K2 & K3 – Lock Outside Click & Remove Close (X) Button Suite", async (t) => {
  const rootDir = process.cwd();
  const modalEksporPath = path.join(
    rootDir,
    "src/components/laporan/modal-ekspor-excel.tsx"
  );

  await t.test("1. Verifikasi File Modal Ekspor Excel Ada", () => {
    assert.ok(
      fs.existsSync(modalEksporPath),
      `File ${modalEksporPath} harus ditemukan`
    );
  });

  await t.test(
    "2. Verifikasi Konfigurasi Modal: hideCloseButton, closeOnBackdropClick, closeOnEsc",
    () => {
      const content = fs.readFileSync(modalEksporPath, "utf-8");

      // 1. Tanda X di pojok kanan atas harus dihilangkan
      assert.ok(
        content.includes("hideCloseButton={true}"),
        "Modal harus menyematkan hideCloseButton={true} untuk menghilangkan tombol silang (X) di pojok kanan atas"
      );

      // 2. Klik backdrop / luar modal tidak boleh menutup modal
      assert.ok(
        content.includes("closeOnBackdropClick={false}"),
        "Modal harus menyematkan closeOnBackdropClick={false} guna mencegah modal tertutup saat mengklik overlay"
      );

      // 3. Tombol Escape tidak boleh menutup modal secara tidak sengaja
      assert.ok(
        content.includes("closeOnEsc={false}"),
        "Modal harus menyematkan closeOnEsc={false} agar penutupan hanya diizinkan via tombol Batal"
      );
    }
  );

  await t.test(
    "3. Verifikasi Tombol Batal Tersedia Sebagai Pintu Keluar Tunggal",
    () => {
      const content = fs.readFileSync(modalEksporPath, "utf-8");

      // Tombol Batal harus ada dan memanggil handleClose
      assert.ok(
        content.includes("onClick={handleClose}"),
        "Tombol Batal harus memicu handleClose"
      );
      assert.ok(
        content.includes('<span className="leading-none text-center">Batal</span>'),
        "Label tombol 'Batal' harus tersedia secara eksplisit"
      );
    }
  );

  await t.test(
    "4. Verifikasi Integrasi di Meja Kluster 2 & Meja Kluster 3 (Tab Arsip)",
    () => {
      const k2Path = path.join(
        rootDir,
        "src/components/kluster-2/riwayat-skrining-container.tsx"
      );
      const k3Path = path.join(
        rootDir,
        "src/components/kluster-3/riwayat-skrining-container.tsx"
      );

      assert.ok(fs.existsSync(k2Path), "File container Kluster 2 harus ada");
      assert.ok(fs.existsSync(k3Path), "File container Kluster 3 harus ada");

      const k2Content = fs.readFileSync(k2Path, "utf-8");
      const k3Content = fs.readFileSync(k3Path, "utf-8");

      assert.ok(
        k2Content.includes('<ModalEksporExcel') && k2Content.includes('kategori="K2"'),
        "Kluster 2 harus menggunakan ModalEksporExcel dengan kategori K2"
      );
      assert.ok(
        k3Content.includes('<ModalEksporExcel') && k3Content.includes('kategori="K3"'),
        "Kluster 3 harus menggunakan ModalEksporExcel dengan kategori K3"
      );
    }
  );
});

