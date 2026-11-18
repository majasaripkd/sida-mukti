/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as any)._load;
(Module as any)._load = function (request: string, ...args: any[]) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, ...args);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Public Queue Display — Manajemen Siklus Hidup Pairing, Timeout Otomatis & Pembersihan Riwayat", async (t) => {
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    createPublicDisplayPairing,
    listPublicDisplayPairings,
    expireDisplaySessions,
    clearExpiredPublicDisplayPairings,
    revokePublicDisplay,
    getPublicDisplayQueueSnapshot,
    PAIRING_TIMEOUT_MS
  } = await import("../src/server/public-display");

  const createdTestIds: string[] = [];

  t.after(async () => {
    // Pastikan seluruh data tiruan pengujian dibersihkan dari basis data pengujian
    if (createdTestIds.length > 0) {
      await prisma.sesi_public_display.deleteMany({
        where: { id: { in: createdTestIds } }
      });
      await prisma.public_display.deleteMany({
        where: { display_id: { in: createdTestIds } }
      });
    }
  });

  await t.test("1. BATAS KEDALUWARSA OTOMATIS (TIMEOUT PAIRING)", async () => {
    // 1.1 Verifikasi konstanta TTL pairing berada dalam rentang wajar 15-30 menit (maks 1 jam)
    assert.ok(PAIRING_TIMEOUT_MS >= 15 * 60 * 1000, "TTL pairing minimal 15 menit");
    assert.ok(PAIRING_TIMEOUT_MS <= 60 * 60 * 1000, "TTL pairing maksimal 60 menit");

    // 1.2 Buat dua sesi pairing: satu akan disimulasikan timeout, satu lagi baru dibuat
    const stalePairing = await createPublicDisplayPairing("KLUSTER_2");
    const freshPairing = await createPublicDisplayPairing("KLUSTER_3");
    createdTestIds.push(stalePairing.displayId, freshPairing.displayId);

    // Simulasikan stalePairing telah dibuat 35 menit yang lalu (melebihi TTL)
    const thirtyFiveMinutesAgo = new Date(Date.now() - 35 * 60 * 1000);
    await prisma.sesi_public_display.update({
      where: { id: stalePairing.displayId },
      data: { dibuat_pada: thirtyFiveMinutesAgo }
    });

    // 1.3 Jalankan expireDisplaySessions
    await expireDisplaySessions();

    // 1.4 Verifikasi status sesi pada database
    const staleSession = await prisma.sesi_public_display.findUnique({
      where: { id: stalePairing.displayId }
    });
    const freshSession = await prisma.sesi_public_display.findUnique({
      where: { id: freshPairing.displayId }
    });

    assert.equal(
      staleSession?.status,
      "EXPIRED",
      "Sesi pairing yang menggantung melebihi TTL wajib otomatis menjadi EXPIRED"
    );
    assert.equal(
      staleSession?.credential_hash,
      null,
      "Credential hash sesi expired harus di-nullkan untuk keamanan"
    );

    assert.equal(
      freshSession?.status,
      "PAIRING",
      "Sesi pairing yang baru dibuat harus tetap berstatus PAIRING"
    );

    // 1.5 Verifikasi entitas public_display untuk sesi yang expired disetel TIDAK_AKTIF
    const staleDisplayEntity = await prisma.public_display.findUnique({
      where: { display_id: stalePairing.displayId }
    });
    assert.equal(
      staleDisplayEntity?.status_display,
      "TIDAK_AKTIF",
      "Status public_display untuk pairing yang kedaluwarsa harus TIDAK_AKTIF"
    );

    // 1.6 Buat sesi pairing lain yang melewati batas waktu TTL tanpa menjalankan expireDisplaySessions terlebih dahulu
    const unverifiedPairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    createdTestIds.push(unverifiedPairing.displayId);
    await prisma.sesi_public_display.update({
      where: { id: unverifiedPairing.displayId },
      data: { dibuat_pada: thirtyFiveMinutesAgo }
    });

    // Upaya koneksi pertama kali dengan tiket kedaluwarsa langsung dideteksi isExpired dan melempar error "expired"
    await assert.rejects(
      async () => {
        await getPublicDisplayQueueSnapshot({
          credential: unverifiedPairing.credential,
          displayId: unverifiedPairing.displayId
        });
      },
      (err: any) => err.reason === "expired" || err.message.includes("expired"),
      "Koneksi dari TV dengan sesi pairing yang melewati TTL wajib ditolak dengan status expired"
    );

    // 1.7 Sesi yang sudah kedaluwarsa dan dinonaktifkan (TIDAK_AKTIF) ditolak dengan aman
    await assert.rejects(
      async () => {
        await getPublicDisplayQueueSnapshot({
          credential: stalePairing.credential,
          displayId: stalePairing.displayId
        });
      },
      (err: any) =>
        err.reason === "disconnected" ||
        err.reason === "expired" ||
        err.message.includes("disconnected") ||
        err.message.includes("expired"),
      "Koneksi dari TV dengan sesi pairing yang sudah tidak aktif/expired harus ditolak"
    );
  });

  await t.test("2. FITUR PEMBERSIHAN RIWAYAT EXPIRED (PER ITEM & BULK)", async () => {
    // 2.1 Buat sesi uji dan jadikan EXPIRED
    const expiredItemA = await createPublicDisplayPairing("KLUSTER_2");
    const expiredItemB = await createPublicDisplayPairing("KLUSTER_3");
    const activeItem = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    createdTestIds.push(expiredItemA.displayId, expiredItemB.displayId, activeItem.displayId);

    await revokePublicDisplay(expiredItemA.displayId);
    await revokePublicDisplay(expiredItemB.displayId);

    // Verifikasi kedua item berstatus EXPIRED dan activeItem berstatus PAIRING
    const listBefore = await listPublicDisplayPairings();
    const itemAFound = listBefore.find((p) => p.displayId === expiredItemA.displayId);
    const itemBFound = listBefore.find((p) => p.displayId === expiredItemB.displayId);
    const activeFound = listBefore.find((p) => p.displayId === activeItem.displayId);

    assert.equal(itemAFound?.status, "EXPIRED");
    assert.equal(itemBFound?.status, "EXPIRED");
    assert.equal(activeFound?.status, "PAIRING");

    // 2.2 Uji penghapusan riwayat per item: hapus expiredItemA saja
    const singleResult = await clearExpiredPublicDisplayPairings(expiredItemA.displayId);
    assert.equal(singleResult.deletedCount, 1, "Satu item expired harus terhapus");

    const listAfterSingle = await listPublicDisplayPairings();
    assert.equal(
      listAfterSingle.some((p) => p.displayId === expiredItemA.displayId),
      false,
      "Item A yang sudah dihapus tidak boleh muncul di daftar"
    );
    assert.equal(
      listAfterSingle.some((p) => p.displayId === expiredItemB.displayId),
      true,
      "Item B yang belum dihapus harus tetap ada"
    );

    // Verifikasi entitas public_display untuk Item A juga terhapus
    const entityA = await prisma.public_display.findUnique({
      where: { display_id: expiredItemA.displayId }
    });
    assert.equal(entityA, null, "Entitas public_display Item A harus terhapus bersih");

    // 2.3 Uji pembersihan seluruh riwayat expired (bulk clean)
    const bulkResult = await clearExpiredPublicDisplayPairings();
    assert.ok(bulkResult.deletedCount >= 1, "Pembersihan massal harus menghapus item expired yang tersisa");

    const listAfterBulk = await listPublicDisplayPairings();
    assert.equal(
      listAfterBulk.some((p) => p.displayId === expiredItemB.displayId),
      false,
      "Item B harus terhapus setelah pembersihan massal"
    );
    assert.equal(
      listAfterBulk.some((p) => p.displayId === activeItem.displayId),
      true,
      "Sesi yang aktif (PAIRING) tidak boleh terhapus oleh pembersihan riwayat expired"
    );

    // 2.4 Memanggil pembersihan ketika tidak ada item expired mengembalikan deletedCount: 0 secara aman
    const emptyResult = await clearExpiredPublicDisplayPairings();
    assert.equal(emptyResult.deletedCount, 0, "Pembersihan aman saat tidak ada sesi expired");
  });

  await t.test("3. VERIFIKASI RUTE API PEMBERSIHAN RIWAYAT PAIRING", () => {
    const pairingsRoutePath = path.resolve(
      __dirname,
      "../src/app/api/v1/public-display/pairings/route.ts"
    );
    assert.ok(fs.existsSync(pairingsRoutePath), "File pairings/route.ts harus ada");
    const pairingsRouteContent = fs.readFileSync(pairingsRoutePath, "utf-8");

    // Memiliki metode DELETE untuk pembersihan riwayat
    assert.ok(
      pairingsRouteContent.includes("export async function DELETE"),
      "Route pairings/route.ts wajib menyediakan handler DELETE"
    );
    assert.ok(
      pairingsRouteContent.includes("clearExpiredPublicDisplayPairings"),
      "Handler DELETE wajib memanggil clearExpiredPublicDisplayPairings"
    );

    const dynamicRoutePath = path.resolve(
      __dirname,
      "../src/app/api/v1/public-display/pairings/[displayId]/route.ts"
    );
    assert.ok(fs.existsSync(dynamicRoutePath), "File pairings/[displayId]/route.ts harus ada");
    const dynamicRouteContent = fs.readFileSync(dynamicRoutePath, "utf-8");

    // Menangani sesi expired secara aman
    assert.ok(
      dynamicRouteContent.includes("clearExpiredPublicDisplayPairings"),
      "Route pairings/[displayId] wajib menangani pembersihan sesi expired"
    );
  });

  await t.test("4. VERIFIKASI TATA LETAK & TOMBOL UI DIALOG KONEKSI LAYAR PUBLIK", () => {
    const dialogPath = path.resolve(
      __dirname,
      "../src/components/pendaftaran/public-display-dialog.tsx"
    );
    assert.ok(fs.existsSync(dialogPath), "File public-display-dialog.tsx harus ada");
    const dialogContent = fs.readFileSync(dialogPath, "utf-8");

    // 4.1 Tombol "Hapus Riwayat Pairing" harus ada
    assert.ok(
      dialogContent.includes("Hapus Riwayat Pairing"),
      "Dialog wajib menyediakan tombol bernama 'Hapus Riwayat Pairing'"
    );

    // 4.2 Tombol berada di sebelah kanan "Buat Pairing Baru"
    const createBtnIndex = dialogContent.indexOf("Buat Pairing Baru");
    const deleteBtnIndex = dialogContent.indexOf("Hapus Riwayat Pairing");
    assert.ok(createBtnIndex !== -1, "Tombol 'Buat Pairing Baru' harus ada");
    assert.ok(deleteBtnIndex !== -1, "Tombol 'Hapus Riwayat Pairing' harus ada");
    assert.ok(
      deleteBtnIndex > createBtnIndex,
      "Tombol 'Hapus Riwayat Pairing' harus diletakkan setelah (di sebelah kanan) tombol 'Buat Pairing Baru'"
    );

    // 4.3 Tombol Hapus per item tetap disediakan untuk riwayat yang EXPIRED
    assert.ok(
      dialogContent.includes("clearExpiredPairings"),
      "Dialog wajib memiliki fungsi pembersihan riwayat kedaluwarsa"
    );
    assert.ok(
      dialogContent.includes("Hapus riwayat kedaluwarsa"),
      "Tombol hapus per item untuk status expired wajib memiliki tooltip/title yang sesuai"
    );

    // 4.4 Tombol "Salin URL" harus ada dan diletakkan di sebelah kiri tombol "Aktifkan/Putuskan"
    assert.ok(
      dialogContent.includes("Salin URL"),
      "Dialog wajib menyediakan tombol 'Salin URL' pada kartu perangkat terdaftar"
    );
    const copyUrlBtnIndex = dialogContent.indexOf("Salin URL");
    const powerBtnIndex = dialogContent.indexOf("Aktifkan");
    assert.ok(copyUrlBtnIndex !== -1, "Tombol 'Salin URL' harus ditemukan");
    assert.ok(powerBtnIndex !== -1, "Tombol 'Aktifkan' harus ditemukan");
    assert.ok(
      copyUrlBtnIndex < powerBtnIndex,
      "Tombol 'Salin URL' harus diletakkan di sebelah kiri tombol 'Aktifkan/Putuskan'"
    );

    // 4.5 Menggunakan outline icon tautan URL (Link)
    assert.ok(
      dialogContent.includes("<Link") && dialogContent.includes("Link"),
      "Tombol 'Salin URL' wajib menggunakan outline icons tautan/rantai URL (Link)"
    );

    // 4.6 Teks ID dihilangkan dari kartu perangkat
    assert.ok(
      !dialogContent.includes("ID: <code") && !dialogContent.includes("ID: "),
      "Tampilan teks ID wajib dihilangkan dari kartu perangkat"
    );

    // 4.7 Posisi teks waktu berakhir dan ikon outline jam rapi dan sejajar
    assert.ok(
      dialogContent.includes("Berakhir:") && dialogContent.includes("<Clock"),
      "Informasi waktu berakhir dan ikon jam harus tetap tersedia dan sejajar"
    );
  });
});
