/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Tambah Warga Modal — Proteksi Penutupan & Akses Keluar Tunggal Test Suite", async (t) => {
  const masterWargaModalPath = path.resolve(
    __dirname,
    "../src/components/bidan/master-warga/tambah-warga-modal.tsx"
  );
  const pendaftaranModalPath = path.resolve(
    __dirname,
    "../src/components/pendaftaran/tambah-warga-modal.tsx"
  );
  const modalUiPath = path.resolve(__dirname, "../src/components/ui/modal.tsx");

  await t.test("1. Verifikasi proteksi pada TambahWargaModal di Master Warga", () => {
    assert.ok(fs.existsSync(masterWargaModalPath), "File master-warga/tambah-warga-modal.tsx harus ada");
    const content = fs.readFileSync(masterWargaModalPath, "utf-8");

    // 1.1 Tanda silang (X) dihilangkan secara permanen dengan hideCloseButton={true}
    assert.match(
      content,
      /<Modal[\s\S]*?hideCloseButton=\{true\}/,
      "Modal Master Warga harus menetapkan hideCloseButton={true} untuk menghilangkan tanda 'X' di pojok kanan atas",
    );

    // 1.2 Klik luar modal dinonaktifkan dengan closeOnBackdropClick={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnBackdropClick=\{false\}/,
      "Modal Master Warga harus menetapkan closeOnBackdropClick={false} agar klik area backdrop tidak menutup modal",
    );

    // 1.3 Tombol Esc keyboard dinonaktifkan dengan closeOnEsc={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnEsc=\{false\}/,
      "Modal Master Warga harus menetapkan closeOnEsc={false} agar tombol Esc keyboard tidak menutup modal",
    );

    // 1.4 Tombol 'Kembali' tetap ada dan memanggil onClose sebagai akses keluar tunggal
    assert.match(
      content,
      /<Button[\s\S]*?id="tambah-warga-kembali-btn"[\s\S]*?onClick=\{onClose\}[\s\S]*?>[\s\S]*?Kembali[\s\S]*?<\/Button>/,
      "Tombol Kembali pada modal Master Warga harus tetap memanggil onClose",
    );
  });

  await t.test("2. Verifikasi proteksi pada TambahWargaModal di Pendaftaran", () => {
    assert.ok(fs.existsSync(pendaftaranModalPath), "File pendaftaran/tambah-warga-modal.tsx harus ada");
    const content = fs.readFileSync(pendaftaranModalPath, "utf-8");

    // 2.1 Tanda silang (X) dihilangkan secara permanen dengan hideCloseButton={true}
    assert.match(
      content,
      /<Modal[\s\S]*?hideCloseButton=\{true\}/,
      "Modal Pendaftaran harus menetapkan hideCloseButton={true} untuk menghilangkan tanda 'X' di pojok kanan atas",
    );

    // 2.2 Klik luar modal dinonaktifkan dengan closeOnBackdropClick={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnBackdropClick=\{false\}/,
      "Modal Pendaftaran harus menetapkan closeOnBackdropClick={false} agar klik area backdrop tidak menutup modal",
    );

    // 2.3 Tombol Esc keyboard dinonaktifkan dengan closeOnEsc={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnEsc=\{false\}/,
      "Modal Pendaftaran harus menetapkan closeOnEsc={false} agar tombol Esc keyboard tidak menutup modal",
    );

    // 2.4 Tombol 'Kembali' tetap ada dan memanggil onClose sebagai akses keluar tunggal
    assert.match(
      content,
      /<Button[\s\S]*?id="tambah-warga-kembali-btn"[\s\S]*?onClick=\{onClose\}[\s\S]*?>[\s\S]*?Kembali[\s\S]*?<\/Button>/,
      "Tombol Kembali pada modal Pendaftaran harus tetap memanggil onClose",
    );
  });

  await t.test("3. Verifikasi stabilitas komponen global Modal (tanpa merusak modal lain)", () => {
    assert.ok(fs.existsSync(modalUiPath), "File src/components/ui/modal.tsx harus ada");
    const uiContent = fs.readFileSync(modalUiPath, "utf-8");

    // Pastikan nilai bawaan (default) pada komponen Modal UI tidak dimodifikasi
    assert.match(
      uiContent,
      /hideCloseButton\s*=\s*false/,
      "Default hideCloseButton pada Modal harus tetap false untuk modal lain",
    );
    assert.match(
      uiContent,
      /closeOnBackdropClick\s*=\s*true/,
      "Default closeOnBackdropClick pada Modal harus tetap true untuk modal lain",
    );
    assert.match(
      uiContent,
      /closeOnEsc\s*=\s*true/,
      "Default closeOnEsc pada Modal harus tetap true untuk modal lain",
    );
  });

  await t.test("4. Konfirmasi status database testing (sida_mukti_test)", async () => {
    const prisma = (await import("../src/lib/prisma")).default;

    // Pastikan koneksi ke sida_mukti_test berfungsi normal
    const countWarga = await prisma.master_warga.count();
    assert.ok(typeof countWarga === "number", "Koneksi ke master_warga di database testing berhasil");

    // Pastikan tidak ada data uji yang tertinggal
    const testWargaCount = await prisma.master_warga.count({
      where: {
        nama: {
          contains: "TEST_DUMMY_TAMBAH_WARGA_EXIT_",
        },
      },
    });
    assert.equal(testWargaCount, 0, "Database testing sida_mukti_test bersih tanpa sisa data uji");
  });
});

