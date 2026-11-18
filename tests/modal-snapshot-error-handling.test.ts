/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Pengujian Penanganan Error Ekspor Laporan & Modal Snapshot", async (t) => {
  const rootDir = process.cwd();

  await t.test(
    "1. ModalSnapshotBelumTersedia memiliki pesan utama 'Data belum tersedia' dan tombol 'Bentuk snapshot periode ini'",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/laporan/modal-snapshot-belum-tersedia.tsx",
      );
      assert.ok(fs.existsSync(filePath), "File modal-snapshot-belum-tersedia.tsx harus ada");

      const content = fs.readFileSync(filePath, "utf-8");
      assert.ok(
        content.includes("Data belum tersedia"),
        "Harus memuat pesan utama 'Data belum tersedia'",
      );
      assert.ok(
        content.includes("Bentuk snapshot periode ini"),
        "Harus memuat tombol aksi 'Bentuk snapshot periode ini'",
      );
      assert.ok(
        content.includes("ModalSnapshotBelumTersedia"),
        "Komponen harus diekspor dengan nama ModalSnapshotBelumTersedia",
      );
      assert.ok(
        !content.includes("(§4.2 poin 6)"),
        "Teks rujukan teknis (§4.2 poin 6) tidak boleh muncul pada dialog antarmuka pengguna",
      );
    },
  );

  await t.test(
    "2. modal-ekspor-excel.tsx tidak melempar throw new Error pada respon snapshot tidak tersedia dan mengaktifkan modal khusus",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/laporan/modal-ekspor-excel.tsx",
      );
      const content = fs.readFileSync(filePath, "utf-8");

      // Pastikan tidak ada `throw new Error` pada penanganan download
      assert.ok(
        !content.includes("throw new Error(\n          errJson?.error ||"),
        "Tidak boleh melempar runtime throw new Error pada blok response !ok",
      );
      assert.ok(
        content.includes("setIsSnapshotMissingModalOpen(true)"),
        "Harus membuka modal snapshot belum tersedia saat snapshot belum tersedia",
      );
      assert.ok(
        content.includes("ModalSnapshotBelumTersedia"),
        "Harus merender ModalSnapshotBelumTersedia",
      );
      assert.ok(
        content.includes("handleBentukSnapshotExcel"),
        "Harus menyediakan handler pembentukan snapshot untuk modal",
      );
    },
  );

  await t.test(
    "3. modal-ekspor-laporan.tsx (Menu Master Warga) menangani kegagalan ekspor tanpa unhandled exception",
    () => {
      const filePath = path.join(
        rootDir,
        "src/components/bidan/master-warga/modal-ekspor-laporan.tsx",
      );
      const content = fs.readFileSync(filePath, "utf-8");

      assert.ok(
        !content.includes("throw new Error(\n          errJson?.error ||"),
        "Tidak boleh melempar runtime throw new Error pada blok response !ok",
      );
      assert.ok(
        content.includes("setIsSnapshotMissingModalOpen(true)"),
        "Harus membuka modal snapshot belum tersedia saat respon ekspor gagal akibat snapshot",
      );
      assert.ok(
        content.includes("ModalSnapshotBelumTersedia"),
        "Harus merender ModalSnapshotBelumTersedia",
      );
      assert.ok(
        content.includes("handleBentukSnapshot"),
        "Harus menghubungkan tombol pembentukan snapshot dengan eksekusi otomatis",
      );
    },
  );
});
