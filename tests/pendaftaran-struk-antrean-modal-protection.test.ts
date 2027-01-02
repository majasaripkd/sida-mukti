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
import {
  status_antrean,
  status_keaktifan_warga,
  jenis_kelamin,
  status_keluarga,
  status_pernikahan,
} from "@prisma/client";

test("Struk Antrean Warga Modal — Proteksi Penutupan & Tata Letak Aksi Test Suite", async (t) => {
  const modalPath = path.resolve(__dirname, "../src/components/pendaftaran/struk-antrean-modal.tsx");
  const containerPath = path.resolve(__dirname, "../src/components/pendaftaran/pendaftaran-container.tsx");

  await t.test("1. Verifikasi spesifikasi proteksi dan penghapusan tombol X pada StrukAntreanModal", () => {
    assert.ok(fs.existsSync(modalPath), "File struk-antrean-modal.tsx harus ada");
    const modalContent = fs.readFileSync(modalPath, "utf-8");

    // 1.1 Verifikasi tombol silang (X) di pojok kanan atas dihilangkan secara permanen
    assert.match(
      modalContent,
      /<Modal[\s\S]*?hideCloseButton=\{true\}/,
      "Modal harus menetapkan hideCloseButton={true} agar tombol silang (X) dihilangkan",
    );

    // 1.2 Verifikasi keyboard Esc juga dicegah
    assert.match(
      modalContent,
      /<Modal[\s\S]*?closeOnEsc=\{false\}/,
      "Modal harus menetapkan closeOnEsc={false} agar penutupan hanya melalui tombol aksi resmi",
    );

    // 1.3 Verifikasi penambahan tombol 'Batal' sebagai pengganti tombol silang
    assert.ok(
      modalContent.includes('id="btn-batal-struk"'),
      "Tombol Batal dengan ID btn-batal-struk wajib ada",
    );
    assert.ok(
      modalContent.includes("onClick={onClose}"),
      "Tombol Batal wajib memanggil onClose untuk menutup/membatalkan pop-up",
    );

    // 1.4 Verifikasi tombol Batal berada tepat di sebelah kiri tombol 'Lanjutkan Tanpa Cetak Struk'
    const batalIndex = modalContent.indexOf('id="btn-batal-struk"');
    const lanjutIndex = modalContent.indexOf('id="btn-lanjut-tanpa-cetak"');
    const cetakIndex = modalContent.indexOf('id="btn-cetak-struk"');

    assert.ok(
      batalIndex !== -1 && lanjutIndex !== -1 && cetakIndex !== -1,
      "Ketiga tombol (Batal, Lanjutkan Tanpa Cetak Struk, Cetak Struk) harus ada di DOM",
    );
    assert.ok(
      batalIndex < lanjutIndex && lanjutIndex < cetakIndex,
      "Urutan elemen di DOM harus Batal -> Lanjutkan Tanpa Cetak Struk -> Cetak Struk",
    );

    // 1.5 Verifikasi responsivitas & tata letak (order & sizing)
    assert.ok(
      modalContent.includes("order-3 sm:order-1"),
      "Tombol Batal harus memiliki kelas responsif order-3 sm:order-1",
    );
    assert.ok(
      modalContent.includes("order-2 sm:order-2"),
      "Tombol Lanjutkan Tanpa Cetak Struk harus memiliki kelas responsif order-2 sm:order-2",
    );
    assert.ok(
      modalContent.includes("order-1 sm:order-3"),
      "Tombol Cetak Struk harus memiliki kelas responsif order-1 sm:order-3",
    );
  });

  await t.test("2. Verifikasi penguncian klik luar (Backdrop) pada pemanggilan modal pendaftaran", () => {
    assert.ok(fs.existsSync(containerPath), "File pendaftaran-container.tsx harus ada");
    const containerContent = fs.readFileSync(containerPath, "utf-8");

    // Pastikan pemanggilan StrukAntreanModal pada pendaftaran-container mengunci backdrop click
    assert.match(
      containerContent,
      /<StrukAntreanModal[\s\S]*?mode="pendaftaran"[\s\S]*?closeOnBackdropClick=\{false\}/,
      "StrukAntreanModal pada pendaftaran-container wajib menyertakan closeOnBackdropClick={false}",
    );
  });

  // 3. Integrasi fungsional dengan database testing (sida_mukti_test)
  const { default: prisma } = await import("../src/lib/prisma");
  const { allocateQueueReceiptAction, confirmQueueReceiptAction } = await import("../src/server/actions");

  const timestamp = Date.now();
  const testNik = `3273${String(timestamp).slice(-12)}`;
  const testNoKk = `3273010101${String(timestamp).slice(-6)}`;

  let dummyWarga: any = null;

  await t.test("3. Integrasi Database Pengujian (sida_mukti_test): Pembatalan pop-up struk tidak menambah antrean", async () => {
    dummyWarga = await prisma.master_warga.create({
      data: {
        nama: `Warga Uji Batal Struk ${timestamp}`,
        nik: testNik,
        no_kk: testNoKk,
        jenis_kelamin: jenis_kelamin.LAKI_LAKI,
        tanggal_lahir: new Date("1985-04-12"),
        rt_rw: "03/05",
        status_keluarga: status_keluarga.KEPALA_KELUARGA,
        status_pernikahan: status_pernikahan.KAWIN,
        status_keaktifan_warga: status_keaktifan_warga.AKTIF,
      },
    });

    const allocResult = await allocateQueueReceiptAction({
      wargaId: dummyWarga.id,
      idempotencyKey: `alloc-test-batal-${timestamp}`,
    });

    assert.equal(allocResult.success, true);
    assert.ok(allocResult.data);

    // Simulasi aksi Batal (onClose dipanggil tanpa confirmQueueReceiptAction)
    const checkQueue = await prisma.antrean.findFirst({
      where: {
        riwayat_pendaftaran: {
          warga_id: dummyWarga.id,
        },
      },
    });

    assert.equal(
      checkQueue,
      null,
      "Data antrean tidak boleh terbentuk ketika pop-up ditutup via tombol Batal",
    );
  });

  await t.test("4. Pembersihan Data Pengujian (Cleanup sida_mukti_test)", async () => {
    if (dummyWarga?.id) {
      await prisma.master_warga.delete({
        where: { id: dummyWarga.id },
      });
    }
  });
});

