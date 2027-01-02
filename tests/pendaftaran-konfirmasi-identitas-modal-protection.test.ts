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

test("Konfirmasi Identitas Modal — Proteksi Penutupan Pop-up Card Test Suite", async (t) => {
  const modalPath = path.resolve(__dirname, "../src/components/pendaftaran/konfirmasi-identitas-modal.tsx");
  const modalUiPath = path.resolve(__dirname, "../src/components/ui/modal.tsx");

  await t.test("1. Verifikasi properti proteksi pada KonfirmasiIdentitasModal", () => {
    assert.ok(fs.existsSync(modalPath), "File konfirmasi-identitas-modal.tsx harus ada");
    const content = fs.readFileSync(modalPath, "utf-8");

    // 1.1 Verifikasi tanda silang (X) dihilangkan dengan hideCloseButton={true}
    assert.match(
      content,
      /<Modal[\s\S]*?hideCloseButton=\{true\}/,
      "Modal harus menetapkan hideCloseButton={true} untuk menghilangkan tanda silang (X) di pojok kanan atas",
    );

    // 1.2 Verifikasi penutupan backdrop dinonaktifkan dengan closeOnBackdropClick={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnBackdropClick=\{false\}/,
      "Modal harus menetapkan closeOnBackdropClick={false} agar klik area luar tidak menutup modal",
    );

    // 1.3 Verifikasi tombol Esc keyboard juga dicegah dengan closeOnEsc={false}
    assert.match(
      content,
      /<Modal[\s\S]*?closeOnEsc=\{false\}/,
      "Modal harus menetapkan closeOnEsc={false} agar penutupan hanya melalui tombol Kembali",
    );

    // 1.4 Verifikasi tombol 'Kembali' tetap ada dan memanggil onClose
    assert.match(
      content,
      /onClick=\{onClose\}[\s\S]*?<ArrowLeft[\s\S]*?Kembali/,
      "Tombol Kembali harus tetap memanggil onClose sebagai satu-satunya jalan keluar pembatalan",
    );
  });

  await t.test("2. Verifikasi stabilitas komponen global Modal (tanpa merusak modal lain)", () => {
    assert.ok(fs.existsSync(modalUiPath), "File src/components/ui/modal.tsx harus ada");
    const uiContent = fs.readFileSync(modalUiPath, "utf-8");

    // Pastikan default behavior Modal UI tidak diubah secara sembarangan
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

  await t.test("3. Konfirmasi status database testing (sida_mukti_test)", async () => {
    const prisma = (await import("../src/lib/prisma")).default;

    // Pastikan koneksi ke sida_mukti_test berfungsi normal
    const countWarga = await prisma.master_warga.count();
    assert.ok(typeof countWarga === "number", "Query ke master_warga di database testing berhasil");

    // Periksa bahwa tidak ada data uji yang ditinggalkan (status bersih)
    const testWargaCount = await prisma.master_warga.count({
      where: {
        nama: {
          contains: "TEST_DUMMY_",
        },
      },
    });
    assert.equal(testWargaCount, 0, "Database testing sida_mukti_test harus dalam keadaan bersih tanpa data uji tersisa");
  });
});
