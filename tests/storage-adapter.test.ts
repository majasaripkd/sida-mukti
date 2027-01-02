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

test("Storage Adapter — Dual Mode (Lokal & Cloud) Suite", async (t) => {
  const {
    getStorageMode,
    getStorageAdapter,
    LocalStorageAdapter,
    SupabaseStorageAdapter,
    CloudinaryStorageAdapter,
    S3StorageAdapter,
    saveUploadedFile,
    deleteUploadedFileFromStorage,
    generateSafeFileName,
    getMimeType,
    isProtectedAsset,
  } = await import("@/lib/storage");

  await t.test("1. Utility: Sanitasi Ekstensi, MIME, dan Penamaan Berkas", () => {
    // MIME type check
    assert.equal(getMimeType("photo.jpg"), "image/jpeg");
    assert.equal(getMimeType("photo.jpeg"), "image/jpeg");
    assert.equal(getMimeType("photo.png"), "image/png");
    assert.equal(getMimeType("document.unknown"), "application/octet-stream");

    // Safe file name generator
    const safeName = generateSafeFileName("Foto Bidan (Desa) #1.png", "bidan");
    assert.ok(safeName.startsWith("bidan-"));
    assert.ok(safeName.endsWith(".png"));
    assert.ok(!safeName.includes(" "));
    assert.ok(!safeName.includes("#"));
    assert.ok(!safeName.includes("("));

    // Protected asset checker
    assert.equal(isProtectedAsset("/images/logo_posyandu.png"), true);
    assert.equal(isProtectedAsset("/dokumentasi/placeholder-1.jpg"), true);
    assert.equal(isProtectedAsset("default-avatar.png"), true);
    assert.equal(isProtectedAsset("/uploads/kader/kader-123.jpg"), false);
  });

  await t.test("2. Mode Deteksi & Pemilihan Adapter", () => {
    const originalMode = process.env.STORAGE_MODE;
    const originalProvider = process.env.STORAGE_PROVIDER;

    try {
      // Default / unset -> local
      delete process.env.STORAGE_MODE;
      assert.equal(getStorageMode(), "local");
      assert.ok(getStorageAdapter() instanceof LocalStorageAdapter);

      // Explicit local
      process.env.STORAGE_MODE = "local";
      assert.equal(getStorageMode(), "local");
      assert.ok(getStorageAdapter() instanceof LocalStorageAdapter);

      // Cloud mode: Supabase (default cloud)
      process.env.STORAGE_MODE = "cloud";
      delete process.env.STORAGE_PROVIDER;
      assert.equal(getStorageMode(), "cloud");
      assert.ok(getStorageAdapter() instanceof SupabaseStorageAdapter);

      // Cloud mode: Cloudinary
      process.env.STORAGE_PROVIDER = "cloudinary";
      assert.ok(getStorageAdapter() instanceof CloudinaryStorageAdapter);

      // Cloud mode: S3
      process.env.STORAGE_PROVIDER = "s3";
      assert.ok(getStorageAdapter() instanceof S3StorageAdapter);
    } finally {
      process.env.STORAGE_MODE = originalMode;
      process.env.STORAGE_PROVIDER = originalProvider;
    }
  });

  await t.test("3. Local Storage: Penyimpanan & Penghapusan Berkas Fisik", async () => {
    const dummyBuffer = Buffer.from("dummy-storage-adapter-test-content");
    const filename = `test-adapter-${Date.now()}.png`;

    const savedPath = await saveUploadedFile({
      buffer: dummyBuffer,
      originalFilename: filename,
      folder: "kader",
      prefix: "test-adapter",
    });

    // Validasi format path relatif
    assert.ok(savedPath.startsWith("/uploads/kader/test-adapter-"));
    assert.ok(savedPath.endsWith(".png"));

    // Validasi berkas fisik benar-benar ada di disk
    const diskPath = path.join(process.cwd(), "public", savedPath.slice(1));
    const existsBefore = await fs.stat(diskPath).then(() => true).catch(() => false);
    assert.equal(existsBefore, true, "File harus tersimpan secara fisik di disk");

    // Hapus melalui deleteUploadedFileFromStorage
    const deleteResult = await deleteUploadedFileFromStorage(savedPath);
    assert.equal(deleteResult, true);

    // Validasi berkas fisik sudah terhapus
    const existsAfter = await fs.stat(diskPath).then(() => true).catch(() => false);
    assert.equal(existsAfter, false, "File harus terhapus dari disk");
  });

  await t.test("4. Keamanan: Pencegahan Traversal & File System Proteksi", async () => {
    assert.equal(await deleteUploadedFileFromStorage(null), false);
    assert.equal(await deleteUploadedFileFromStorage(undefined), false);
    assert.equal(await deleteUploadedFileFromStorage(""), false);
    assert.equal(await deleteUploadedFileFromStorage("../../../etc/passwd"), false);
    assert.equal(await deleteUploadedFileFromStorage("/images/logo_posyandu.png"), false);
    assert.equal(await deleteUploadedFileFromStorage("/dokumentasi/placeholder-1.jpg"), false);
    assert.equal(await deleteUploadedFileFromStorage("/uploads/non-existent.png"), false);
  });

  await t.test("5. Cloud Storage: Penanganan Kredensial & URL Format", async () => {
    // Supabase adapter tanpa URL/KEY melempar error deskriptif saat upload
    const origUrl = process.env.SUPABASE_URL;
    const origKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    try {
      delete process.env.SUPABASE_URL;
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      const supa = new SupabaseStorageAdapter();
      await assert.rejects(
        async () => {
          await supa.uploadFile({
            buffer: Buffer.from("test"),
            filename: "test.jpg",
            folder: "kader",
          });
        },
        /Konfigurasi Supabase Storage belum lengkap/
      );
    } finally {
      process.env.SUPABASE_URL = origUrl;
      process.env.SUPABASE_SERVICE_ROLE_KEY = origKey;
    }

    // Cloudinary adapter tanpa Cloud Name melempar error deskriptif
    const origCloud = process.env.CLOUDINARY_CLOUD_NAME;
    try {
      delete process.env.CLOUDINARY_CLOUD_NAME;
      const cld = new CloudinaryStorageAdapter();
      await assert.rejects(
        async () => {
          await cld.uploadFile({
            buffer: Buffer.from("test"),
            filename: "test.jpg",
            folder: "kader",
          });
        },
        /Konfigurasi Cloudinary belum lengkap/
      );
    } finally {
      process.env.CLOUDINARY_CLOUD_NAME = origCloud;
    }
  });
});
