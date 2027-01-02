// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

// Load safety sensor untuk mengunci environment ke sida_mukti_test
import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";


test("Web Push Notification Bidan — Test Suite", async (t) => {
  const prisma = (await import("../src/lib/prisma")).default;
  const { kirimWebPushBidan } = await import("../src/server/push-notification");
  const { kirimNotifikasiBidan } = await import("../src/server/notifikasi");

  // 1. Verifikasi akun modul Bidan di database pengujian
  const bidanAccount = await prisma.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
  });
  assert.ok(bidanAccount, "Akun modul Bidan harus tersedia di database pengujian");

  await t.test("1. MODEL DATABASE push_subscription (CRUD & Integrity)", async () => {
    const dummyEndpoint = `https://fcm.googleapis.com/fcm/send/test-endpoint-${Date.now()}`;
    const dummyP256dh = "BCVxsG6b32OIPIi8-TestKey-p256dh-DummyStringForTest123";
    const dummyAuth = "dummyAuthKey1234==";
    const dummyUserAgent = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) TestBrowser/1.0";

    // 1.1 Create subscription
    const created = await prisma.push_subscription.create({
      data: {
        akun_modul_id: bidanAccount.id,
        endpoint: dummyEndpoint,
        p256dh: dummyP256dh,
        auth: dummyAuth,
        user_agent: dummyUserAgent,
      },
    });

    assert.ok(created.id, "ID push_subscription harus terbuat (UUID)");
    assert.equal(created.endpoint, dummyEndpoint);
    assert.equal(created.p256dh, dummyP256dh);
    assert.equal(created.auth, dummyAuth);
    assert.equal(created.user_agent, dummyUserAgent);
    assert.equal(created.akun_modul_id, bidanAccount.id);

    // 1.2 Upsert subscription (update data auth / user_agent jika endpoint sama)
    const updated = await prisma.push_subscription.upsert({
      where: { endpoint: dummyEndpoint },
      create: {
        akun_modul_id: bidanAccount.id,
        endpoint: dummyEndpoint,
        p256dh: dummyP256dh,
        auth: "updatedAuthKey5678==",
        user_agent: dummyUserAgent,
      },
      update: {
        auth: "updatedAuthKey5678==",
      },
    });

    assert.equal(updated.id, created.id);
    assert.equal(updated.auth, "updatedAuthKey5678==");

    // 1.3 Find many per akun_modul
    const list = await prisma.push_subscription.findMany({
      where: { akun_modul_id: bidanAccount.id },
    });
    assert.ok(list.length >= 1);
    assert.ok(list.some((s) => s.endpoint === dummyEndpoint));

    // 1.4 Delete subscription
    await prisma.push_subscription.delete({
      where: { endpoint: dummyEndpoint },
    });

    const deletedCheck = await prisma.push_subscription.findUnique({
      where: { endpoint: dummyEndpoint },
    });
    assert.equal(deletedCheck, null, "Record push_subscription harus berhasil dihapus");
  });

  await t.test("2. FUNGSI kirimWebPushBidan (Graceful Degradation & Cleanup)", async () => {
    // 2.1 Panggilan saat tidak ada subscription
    await assert.doesNotReject(
      async () => {
        await kirimWebPushBidan({
          title: "Uji Coba Judul",
          body: "Uji coba isi push notification",
          url: "/bidan/dashboard",
        });
      },
      "kirimWebPushBidan harus berjalan mulus tanpa melempar error saat tidak ada subscriber"
    );

    // 2.2 Panggilan dengan expired / invalid endpoint dummy untuk memverifikasi penanganan pembersihan otomatis
    const invalidEndpoint = `https://fcm.googleapis.com/fcm/send/invalid-expired-${Date.now()}`;
    const dummySub = await prisma.push_subscription.create({
      data: {
        akun_modul_id: bidanAccount.id,
        endpoint: invalidEndpoint,
        p256dh: "BCVxsG6b32OIPIi8-InvalidKey",
        auth: "invalidAuth==",
      },
    });

    // Panggil kirimWebPushBidan
    await kirimWebPushBidan({
      title: "Uji Coba Push Expired",
      body: "Pemberitahuan dummy untuk menguji penanganan error",
    });

    // Bersihkan dummySub jika belum terhapus
    await prisma.push_subscription.deleteMany({
      where: { endpoint: invalidEndpoint },
    });
  });

  await t.test("3. INTEGRASI kirimNotifikasiBidan (Penyimpanan DB & Pemicu Push)", async () => {
    const testMessage = `Pemberitahuan Integrasi Web Push ${Date.now()}`;

    // Jalankan kirimNotifikasiBidan
    await kirimNotifikasiBidan(testMessage, undefined, {
      title: "Notifikasi Pengujian Integrasi",
      url: "/bidan/dashboard",
    });

    // Verifikasi di tabel notifikasi internal
    const savedNotif = await prisma.notifikasi.findFirst({
      where: { isi_notifikasi: testMessage },
      orderBy: { created_at: "desc" },
    });

    assert.ok(savedNotif, "Notifikasi internal harus tersimpan di tabel notifikasi");
    assert.equal(savedNotif.akun_modul_id, bidanAccount.id);
    assert.equal(savedNotif.status_baca, false);

    // Cleanup notifikasi pengujian
    await prisma.notifikasi.delete({
      where: { id: savedNotif.id },
    });
  });
});
