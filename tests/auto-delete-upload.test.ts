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
import fs from "node:fs/promises";
import path from "node:path";

test("Auto-Delete Berkas Fisik Upload Lama — Security & Unit Tests", async (t) => {
  const { deleteUploadedFile } = await import("@/server/upload-cleanup");
  const { saveUploadedDokumentasi } = await import("@/server/layanan");
  const { updateKader, saveUploadedFotoKader } = await import("@/server/kader");
  const { updateBidanProfile, saveUploadedFotoBidan } = await import("@/server/bidan-profile");
  const { default: prisma } = await import("@/lib/prisma");
  await t.test("1. deleteUploadedFile: Validasi Path & Keamanan Traversal", async () => {
    // Null/undefined/empty input
    assert.equal(await deleteUploadedFile(null), false);
    assert.equal(await deleteUploadedFile(undefined), false);
    assert.equal(await deleteUploadedFile(""), false);

    // Path traversal atau di luar folder /uploads/
    assert.equal(await deleteUploadedFile("../prisma/seed.ts"), false);
    assert.equal(await deleteUploadedFile("/images/logo_pemkab.png"), false);
    assert.equal(await deleteUploadedFile("/dokumentasi/placeholder-1.jpg"), false);
    assert.equal(await deleteUploadedFile("c:\\windows\\system32\\calc.exe"), false);

    // File tidak ada (ENOENT) tidak melempar error dan return false
    assert.equal(await deleteUploadedFile("/uploads/kader/non-existent-photo.png"), false);
  });

  await t.test("2. deleteUploadedFile: Berhasil menghapus file fisik di dalam public/uploads/", async () => {
    const testDir = path.join(process.cwd(), "public", "uploads", "test");
    await fs.mkdir(testDir, { recursive: true });

    const testFile = path.join(testDir, "temp-test-file.png");
    await fs.writeFile(testFile, Buffer.from("dummy image content"));

    // Pastikan file fisik ada sebelum dihapus
    const existsBefore = await fs.stat(testFile).then(() => true).catch(() => false);
    assert.equal(existsBefore, true);

    // Jalankan deleteUploadedFile
    const result = await deleteUploadedFile("/uploads/test/temp-test-file.png");
    assert.equal(result, true);

    // Pastikan file fisik sudah terhapus
    const existsAfter = await fs.stat(testFile).then(() => true).catch(() => false);
    assert.equal(existsAfter, false);

    // Bersihkan direktori tes
    await fs.rm(testDir, { recursive: true, force: true }).catch(() => { });
  });

  await t.test("3. saveUploadedDokumentasi: Otomatis menghapus file dokumentasi lama saat slot diganti", async () => {
    let mockDocRecord: any = null;
    const origFindUnique = prisma.dokumentasi_beranda.findUnique;
    const origUpsert = prisma.dokumentasi_beranda.upsert;

    (prisma.dokumentasi_beranda as any).findUnique = async () => mockDocRecord;
    (prisma.dokumentasi_beranda as any).upsert = async ({ update, create }: any) => {
      mockDocRecord = {
        id: 999,
        slot_urutan: 3,
        foto_path: update?.foto_path || create?.foto_path,
        updated_at: new Date(),
      };
      return mockDocRecord;
    };

    let res2Path: string | null = null;
    try {
      const slot = 3;
      const dummyBuffer1 = Buffer.from("test image content slot 3 - v1");
      const dummyBuffer2 = Buffer.from("test image content slot 3 - v2");

      // Upload foto v1
      const res1 = await saveUploadedDokumentasi(slot, dummyBuffer1, "test-v1.png");
      const pathV1 = path.join(process.cwd(), "public", res1.foto_path.slice(1));
      const existsV1 = await fs.stat(pathV1).then(() => true).catch(() => false);
      assert.equal(existsV1, true, "File v1 harus ada di disk setelah upload pertama");

      // Upload foto v2 pada slot yang sama
      const res2 = await saveUploadedDokumentasi(slot, dummyBuffer2, "test-v2.png");
      res2Path = res2.foto_path;
      const pathV2 = path.join(process.cwd(), "public", res2.foto_path.slice(1));
      const existsV2 = await fs.stat(pathV2).then(() => true).catch(() => false);
      assert.equal(existsV2, true, "File v2 harus ada di disk setelah upload kedua");

      // Verifikasi file v1 sudah otomatis dihapus
      const existsV1After = await fs.stat(pathV1).then(() => true).catch(() => false);
      assert.equal(existsV1After, false, "File lama v1 harus otomatis terhapus dari folder upload");
    } finally {
      if (res2Path) {
        await deleteUploadedFile(res2Path);
      }
      (prisma.dokumentasi_beranda as any).findUnique = origFindUnique;
      (prisma.dokumentasi_beranda as any).upsert = origUpsert;
    }
  });

  await t.test("4. updateKader: Otomatis menghapus file foto profil kader lama saat diganti baru", async () => {
    // Ambil salah satu kader aktif
    const kader = await prisma.kader.findFirst({
      where: { status_keaktifan_kader: "AKTIF" },
    });
    assert.ok(kader, "Harus ada kader untuk tes");

    const dummyBuffer1 = Buffer.from("dummy kader photo v1");
    const dummyBuffer2 = Buffer.from("dummy kader photo v2");

    let uploadedV2: string | null = null;
    try {
      const uploadedV1 = await saveUploadedFotoKader(dummyBuffer1, "kader-test-v1.png");
      const physicalV1 = path.join(process.cwd(), "public", uploadedV1.slice(1));

      // Update kader dengan foto v1
      await updateKader(kader.id, { foto_profil: uploadedV1 });
      const existsV1 = await fs.stat(physicalV1).then(() => true).catch(() => false);
      assert.equal(existsV1, true);

      // Upload dan update kader dengan foto v2
      uploadedV2 = await saveUploadedFotoKader(dummyBuffer2, "kader-test-v2.png");
      const physicalV2 = path.join(process.cwd(), "public", uploadedV2.slice(1));

      await updateKader(kader.id, { foto_profil: uploadedV2 });
      const existsV2 = await fs.stat(physicalV2).then(() => true).catch(() => false);
      assert.equal(existsV2, true);

      // File v1 harus otomatis terhapus
      const existsV1After = await fs.stat(physicalV1).then(() => true).catch(() => false);
      assert.equal(existsV1After, false, "Foto lama kader harus otomatis terhapus dari folder upload");
    } finally {
      // Kembalikan foto awal kader dan hapus file v2
      await updateKader(kader.id, { foto_profil: kader.foto_profil });
      if (uploadedV2) {
        await deleteUploadedFile(uploadedV2);
      }
    }
  });

  await t.test("5. updateBidanProfile: Otomatis menghapus foto profil bidan lama saat diganti baru", async () => {
    const bidan = await prisma.bidan.findFirst({
      orderBy: { id: "asc" },
    });
    assert.ok(bidan, "Harus ada profil bidan");

    const dummyBuffer1 = Buffer.from("dummy bidan photo v1");
    const dummyBuffer2 = Buffer.from("dummy bidan photo v2");

    let uploadedV2: string | null = null;
    try {
      const uploadedV1 = await saveUploadedFotoBidan(dummyBuffer1, "bidan-test-v1.png");
      const physicalV1 = path.join(process.cwd(), "public", uploadedV1.slice(1));

      // Update bidan dengan foto v1
      await updateBidanProfile({ foto_profil: uploadedV1 });
      const existsV1 = await fs.stat(physicalV1).then(() => true).catch(() => false);
      assert.equal(existsV1, true);

      // Upload dan update bidan dengan foto v2
      uploadedV2 = await saveUploadedFotoBidan(dummyBuffer2, "bidan-test-v2.png");
      const physicalV2 = path.join(process.cwd(), "public", uploadedV2.slice(1));

      await updateBidanProfile({ foto_profil: uploadedV2 });
      const existsV2 = await fs.stat(physicalV2).then(() => true).catch(() => false);
      assert.equal(existsV2, true);

      // File v1 harus otomatis terhapus
      const existsV1After = await fs.stat(physicalV1).then(() => true).catch(() => false);
      assert.equal(existsV1After, false, "Foto lama bidan harus otomatis terhapus dari folder upload");
    } finally {
      // Kembalikan foto awal bidan dan hapus file v2
      await updateBidanProfile({ foto_profil: bidan.foto_profil });
      if (uploadedV2) {
        await deleteUploadedFile(uploadedV2);
      }
    }
  });
});
