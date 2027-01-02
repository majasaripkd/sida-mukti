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
import fs from "node:fs";
import path from "node:path";

test("Meja Pendaftaran Dashboard — Top Header & Aksi Kanan Test Suite", async (t) => {
  const {
    getGreetingByHour,
    getJakartaHour,
    formatJakartaDateTime,
  } = await import("../src/components/top-header");

  const {
    createPublicDisplayPairing,
    listPublicDisplayPairings,
    disconnectPublicDisplay,
    activatePublicDisplay,
    revokePublicDisplay,
    getPublicDisplayQueueSnapshot,
    getPublicDisplayEntity,
  } = await import("../src/server/public-display");

  await t.test("1. GREETING DINAMIS BERBASIS WAKTU REAL-TIME (§2.3 & _Global/03.md §3.1)", () => {
    // 1.1 Rentang 04.00–10.59 → Selamat Pagi
    assert.equal(getGreetingByHour(4), "Selamat Pagi");
    assert.equal(getGreetingByHour(8), "Selamat Pagi");
    assert.equal(getGreetingByHour(10), "Selamat Pagi");

    // 1.2 Rentang 11.00–14.59 → Selamat Siang
    assert.equal(getGreetingByHour(11), "Selamat Siang");
    assert.equal(getGreetingByHour(13), "Selamat Siang");
    assert.equal(getGreetingByHour(14), "Selamat Siang");

    // 1.3 Rentang 15.00–17.59 → Selamat Sore
    assert.equal(getGreetingByHour(15), "Selamat Sore");
    assert.equal(getGreetingByHour(16), "Selamat Sore");
    assert.equal(getGreetingByHour(17), "Selamat Sore");

    // 1.4 Rentang 18.00–03.59 → Selamat Malam
    assert.equal(getGreetingByHour(18), "Selamat Malam");
    assert.equal(getGreetingByHour(22), "Selamat Malam");
    assert.equal(getGreetingByHour(0), "Selamat Malam");
    assert.equal(getGreetingByHour(1), "Selamat Malam");
    assert.equal(getGreetingByHour(3), "Selamat Malam");

    // 1.5 Evaluasi waktu berbasis timezone resmi Asia/Jakarta (_Global/02.md §17.1)
    const testUtc0100 = new Date("2026-09-10T01:00:00Z"); // 08:00 WIB
    assert.equal(getJakartaHour(testUtc0100), 8);
    assert.equal(getGreetingByHour(getJakartaHour(testUtc0100)), "Selamat Pagi");

    const testUtc0500 = new Date("2026-09-10T05:00:00Z"); // 12:00 WIB
    assert.equal(getJakartaHour(testUtc0500), 12);
    assert.equal(getGreetingByHour(getJakartaHour(testUtc0500)), "Selamat Siang");

    const testUtc0930 = new Date("2026-09-10T09:30:00Z"); // 16:30 WIB
    assert.equal(getJakartaHour(testUtc0930), 16);
    assert.equal(getGreetingByHour(getJakartaHour(testUtc0930)), "Selamat Sore");

    const testUtc1400 = new Date("2026-09-10T14:00:00Z"); // 21:00 WIB
    assert.equal(getJakartaHour(testUtc1400), 21);
    assert.equal(getGreetingByHour(getJakartaHour(testUtc1400)), "Selamat Malam");
  });

  await t.test("2. INFORMASI HARI, TANGGAL, DAN WAKTU REAL-TIME CLIENT-SIDE (§2.2)", () => {
    const testDate = new Date("2026-09-10T10:15:30Z"); // 17:15:30 WIB
    const formatted = formatJakartaDateTime(testDate);

    assert.ok(formatted.dayDate, "Hari dan tanggal harus terisi");
    assert.ok(formatted.dayDate.toLowerCase().includes("kamis") || formatted.dayDate.includes("2026"));
    assert.ok(formatted.time.includes("WIB"), "Waktu harus menyertakan penanda WIB");
    assert.equal(formatted.time, "17:15:30 WIB");
  });

  await t.test("3. TEKS UCAPAN CANONICAL MEJA PENDAFTARAN (§2.3)", () => {
    const expectedUcapan =
      "Senyum Anda, Kenyamanan Warga.";

    const topHeaderFile = fs.readFileSync(
      path.resolve(__dirname, "../src/components/top-header.tsx"),
      "utf-8"
    );

    assert.ok(
      topHeaderFile.includes(expectedUcapan),
      "TopHeader wajib menyertakan teks ucapan canonical Meja Pendaftaran"
    );
  });

  await t.test("4. STRUKTUR TOP HEADER BERSIH & PEMINDAHAN KONTROL KE MENU OPERASIONAL", () => {
    const topHeaderFile = fs.readFileSync(
      path.resolve(__dirname, "../src/components/top-header.tsx"),
      "utf-8"
    );
    const pendaftaranLayoutFile = fs.readFileSync(
      path.resolve(__dirname, "../src/app/meja-pendaftaran/layout.tsx"),
      "utf-8"
    );
    const syncProviderFile = fs.readFileSync(
      path.resolve(__dirname, "../src/components/pendaftaran/pendaftaran-sync-provider.tsx"),
      "utf-8"
    );

    // 4.1 Greeting di Top Header sebelah kiri (tidak di dalam card) (§2.1)
    assert.ok(
      topHeaderFile.includes('id="header-greeting"'),
      "Greeting harus berada di Top Header utama sebelah kiri"
    );

    // 4.2 Tiga tombol lama (Printer, Tiket/Layar Publik, Speaker/Audio) sudah dipindahkan dari Top Header
    assert.ok(
      !topHeaderFile.includes('id="header-printer-btn"'),
      "Tombol Printer Portabel tidak boleh lagi berada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-tiket-btn"'),
      "Tombol Layar Publik tidak boleh lagi berada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-speaker-btn"'),
      "Tombol Audio tidak boleh lagi berada di Top Header"
    );

    // 4.3 Ketiga fitur kini tersedia di menu/submenu Operasional pada layout Meja Pendaftaran
    assert.ok(
      pendaftaranLayoutFile.includes('label: "Operasional"') &&
        pendaftaranLayoutFile.includes("/meja-pendaftaran/operasional/printer") &&
        pendaftaranLayoutFile.includes("/meja-pendaftaran/operasional/layar-publik") &&
        pendaftaranLayoutFile.includes("/meja-pendaftaran/operasional/audio"),
      "Layout Meja Pendaftaran wajib menyediakan grup menu Operasional dengan 3 submenu"
    );

    // 4.4 Ikon Logout Sesi (§2.4.1)
    assert.ok(
      topHeaderFile.includes('id="logout-btn"'),
      "Top Header wajib menyediakan tombol Logout"
    );
    assert.ok(
      topHeaderFile.includes("LogOut"),
      "Top Header wajib menggunakan ikon LogOut outline"
    );

    // 4.5 Polling badge display publik kini terpusat di PendaftaranSyncProvider
    assert.ok(
      !topHeaderFile.includes("fetchActiveDisplays"),
      "Polling fetchActiveDisplays tidak boleh lagi berada di Top Header"
    );
    assert.ok(
      syncProviderFile.includes("fetchActiveDisplays"),
      "PendaftaranSyncProvider wajib mengelola polling jumlah layar publik aktif"
    );
  });

  await t.test("5. INTEGRASI PAIRING TIKET / PUBLIC QUEUE DISPLAY (§2.4.3 & §2.4.4)", async () => {
    // 5.1 Buat pairing untuk cakupan KLUSTER_2_AND_3
    const pairing = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    assert.ok(pairing.displayId, "displayId harus dibuat");
    assert.ok(pairing.credential, "credential hash harus dibuat");
    assert.equal(pairing.scope, "KLUSTER_2_AND_3");

    // 5.2 Periksa daftar pairing
    const pairingsList = await listPublicDisplayPairings();
    const created = pairingsList.find((p) => p.displayId === pairing.displayId);
    assert.ok(created, "Pairing yang dibuat harus muncul pada daftar");
    assert.equal(created.status, "PAIRING");

    // 5.3 Ubah koneksi (disconnect)
    await disconnectPublicDisplay(pairing.displayId);
    const updatedList = await listPublicDisplayPairings();
    const disconnected = updatedList.find((p) => p.displayId === pairing.displayId);
    assert.ok(disconnected);
    assert.equal(disconnected.status, "DISCONNECTED");

    // 5.4 Sambungkan kembali (connect)
    await activatePublicDisplay(pairing.displayId);
    const reconnectedList = await listPublicDisplayPairings();
    const reconnected = reconnectedList.find((p) => p.displayId === pairing.displayId);
    assert.ok(reconnected);
    assert.equal(reconnected.status, "PAIRING");

    // 5.5 Batalkan / akhiri pairing (revoke)
    await revokePublicDisplay(pairing.displayId);
    const finalList = await listPublicDisplayPairings();
    const revoked = finalList.find((p) => p.displayId === pairing.displayId);
    assert.ok(revoked);
    assert.equal(revoked.status, "EXPIRED", "Pairing yang dicabut berstatus EXPIRED");
  });

  await t.test("6. INTEGRASI CANONICAL TABEL public_display (_Global/02.md §11)", async () => {
    // 6.1 Pembuatan pairing wajib menghasilkan entitas public_display (§11.1 s.d. §11.6)
    const testScope = "KLUSTER_2_AND_3";
    const pairing = await createPublicDisplayPairing(testScope);

    const entity = await getPublicDisplayEntity(pairing.displayId);
    assert.ok(entity, "Entitas public_display harus terbentuk di database");
    assert.equal(entity.display_id, pairing.displayId, "display_id harus unik dan sesuai");
    assert.ok(entity.nama_display.includes("TV"), "nama_display harus terisi secara operasional (§11.3)");
    assert.equal(entity.status_display, "AKTIF", "status_display default wajib Aktif (§11.4)");
    assert.equal(entity.display_scope, testScope, "display_scope wajib sesuai (§11.5)");
    assert.ok(entity.credential_hash, "credential_hash wajib tersimpan dalam bentuk hash (§11.6)");
    assert.equal(entity.session_token_hash, null, "session_token_hash bernilai null saat pairing belum terverifikasi (§11.7)");
    assert.equal(entity.session_paired_at, null, "session_paired_at bernilai null saat pairing belum terverifikasi (§11.7.1)");

    // 6.2 Pengambilan snapshot antrean pertama kali memverifikasi pairing (§11.7.1 & §11.9)
    const snapshot = await getPublicDisplayQueueSnapshot({
      credential: pairing.credential,
      displayId: pairing.displayId,
    });
    assert.ok(snapshot, "Snapshot antrean harus berhasil diambil");
    assert.ok(Array.isArray(snapshot.categories), "Snapshot harus memuat kategori antrean");

    // 6.3 Verifikasi pembaruan session_paired_at dan last_seen_at pada public_display (§11.7.1 & §11.9)
    const connectedEntity = await getPublicDisplayEntity(pairing.displayId);
    assert.ok(connectedEntity?.session_paired_at, "session_paired_at harus terisi waktu pairing berhasil (§11.7.1)");
    assert.ok(connectedEntity?.last_seen_at, "last_seen_at harus mencatat waktu komunikasi terakhir (§11.9)");

    // 6.4 Pemutusan koneksi mengubah status_display menjadi Tidak Aktif (§11.4 & §11.12)
    await disconnectPublicDisplay(pairing.displayId);
    const disconnectedEntity = await getPublicDisplayEntity(pairing.displayId);
    assert.equal(disconnectedEntity?.status_display, "TIDAK_AKTIF", "status_display wajib Tidak Aktif setelah disconnected");

    // 6.5 Akses data saat status_display = Tidak Aktif wajib ditolak (§11.4 & §11.12)
    await assert.rejects(
      async () => {
        await getPublicDisplayQueueSnapshot({
          credential: pairing.credential,
          displayId: pairing.displayId,
        });
      },
      (err: any) => err.reason === "disconnected",
      "Backend wajib menolak akses pengiriman data apabila status_display = Tidak Aktif"
    );

    // 6.6 Aktivasi ulang mengembalikan status_display menjadi Aktif
    await activatePublicDisplay(pairing.displayId);
    const reconnectedEntity = await getPublicDisplayEntity(pairing.displayId);
    assert.equal(reconnectedEntity?.status_display, "AKTIF", "status_display wajib kembali Aktif setelah diaktifkan");

    // 6.7 Revoke pairing mengakhiri sesi dan membersihkan token
    await revokePublicDisplay(pairing.displayId);
    const revokedEntity = await getPublicDisplayEntity(pairing.displayId);
    assert.equal(revokedEntity?.status_display, "TIDAK_AKTIF");
    assert.equal(revokedEntity?.session_token_hash, null);
    assert.equal(revokedEntity?.session_paired_at, null);
  });

  await t.test("7. FORMAT PENYAJIAN KARTU RINCIAN ANTREAN PADA LAYAR PUBLIK (§2.4.4 & _Global/04.md §9.6)", async () => {
    // 7.1 Format penomoran antrean dengan prefix A- dan B-
    const pairingK2 = await createPublicDisplayPairing("KLUSTER_2");
    const snapshotK2 = await getPublicDisplayQueueSnapshot({
      credential: pairingK2.credential,
      displayId: pairingK2.displayId,
    });

    assert.equal(snapshotK2.categories.length, 1);
    const catK2 = snapshotK2.categories[0];
    assert.ok(catK2, "Kategori K2 harus ada");
    assert.equal(catK2.category, "KLUSTER_2");
    // formattedActiveQueueNumber harus didefinisikan (string berprefix atau null jika tidak ada antrean aktif)
    if (catK2.activeQueueNumber !== null) {
      assert.ok(
        catK2.formattedActiveQueueNumber?.startsWith("A-"),
        "Kluster 2 wajib menggunakan prefix A-"
      );
    } else {
      assert.equal(catK2.formattedActiveQueueNumber, null);
    }

    // 7.2 Format untuk Kluster 3
    const pairingK3 = await createPublicDisplayPairing("KLUSTER_3");
    const snapshotK3 = await getPublicDisplayQueueSnapshot({
      credential: pairingK3.credential,
      displayId: pairingK3.displayId,
    });
    assert.equal(snapshotK3.categories.length, 1);
    const catK3 = snapshotK3.categories[0];
    assert.ok(catK3, "Kategori K3 harus ada");
    assert.equal(catK3.category, "KLUSTER_3");
    if (catK3.activeQueueNumber !== null) {
      assert.ok(
        catK3.formattedActiveQueueNumber?.startsWith("B-"),
        "Kluster 3 wajib menggunakan prefix B-"
      );
    }

    // 7.3 Format gabungan KLUSTER_2_AND_3 wajib menampilkan kedua kategori terpisah (_Global/01.md §1.4)
    const pairingBoth = await createPublicDisplayPairing("KLUSTER_2_AND_3");
    const snapshotBoth = await getPublicDisplayQueueSnapshot({
      credential: pairingBoth.credential,
      displayId: pairingBoth.displayId,
    });
    assert.equal(snapshotBoth.categories.length, 2, "Cakupan KLUSTER_2_AND_3 harus memuat 2 kartu terpisah");
    const catNames = snapshotBoth.categories.map((c) => c.category);
    assert.ok(catNames.includes("KLUSTER_2") && catNames.includes("KLUSTER_3"));
  });

  await t.test("8. SPESIFIKASI UI/UX PUBLIC QUEUE DISPLAY CLIENT (§2.4.4, §2.5, & _Global/03.md §2.1)", () => {
    const clientPath = path.resolve(
      __dirname,
      "../src/components/queue/public-queue-display-client.tsx"
    );
    assert.ok(fs.existsSync(clientPath), "File public-queue-display-client.tsx harus ada");

    const content = fs.readFileSync(clientPath, "utf-8");

    // 8.1 Seluruh 6 state koneksi wajib diimplementasikan (§2.4.4 & §1.4)
    assert.ok(content.includes("Disconnected"), "Wajib mendukung state Disconnected");
    assert.ok(content.includes("Pairing"), "Wajib mendukung state Pairing");
    assert.ok(content.includes("Connected"), "Wajib mendukung state Connected");
    assert.ok(content.includes("Reconnecting"), "Wajib mendukung state Reconnecting");
    assert.ok(content.includes("Expired"), "Wajib mendukung state Expired");
    assert.ok(content.includes("Unpaired"), "Wajib mendukung state Unpaired");

    // 8.2 Dukungan Full-Screen untuk TV/Proyektor (§2.4.4 & §2.5)
    assert.ok(
      content.includes("toggleFullscreen") || content.includes("requestFullscreen"),
      "Komponen wajib menyediakan kemampuan Toggle Full-Screen untuk TV/Proyektor"
    );

    // 8.3 Keadaan kosong eksplisit saat tidak ada antrean dipanggil (§2.4.4 & _Global/04.md §9.6)
    assert.ok(
      content.includes("Belum ada antrean yang dipanggil"),
      "Wajib menyertakan representasi keadaan kosong eksplisit saat belum ada antrean dipanggil"
    );

    // 8.4 Read-only dan perlindungan privasi: tidak boleh menampilkan NIK, nama lengkap warga, atau data medis
    assert.ok(!content.includes("nik"), "Dilarang memuat kolom NIK warga");
    assert.ok(!content.includes("nama_warga"), "Dilarang memuat nama warga internal");
    assert.ok(!content.includes("rekam_medis"), "Dilarang memuat data rekam medis");

    // 8.5 Penyajian terpisah Meja Kluster 2 dan Kluster 3
    assert.ok(
      content.includes("Meja Kluster 2") && content.includes("Meja Kluster 3"),
      "Wajib menyajikan label Meja Kluster 2 dan Meja Kluster 3 secara terpisah"
    );
  });

  await t.test("9. KOMPONEN DIALOG BLUETOOTH PRINTER & LAYAR PUBLIK", () => {
    const printerDialogPath = path.resolve(
      __dirname,
      "../src/components/pendaftaran/bluetooth-printer-dialog.tsx"
    );
    assert.ok(fs.existsSync(printerDialogPath), "File bluetooth-printer-dialog.tsx harus ada");

    const printerDialogContent = fs.readFileSync(printerDialogPath, "utf-8");
    assert.ok(
      printerDialogContent.includes("navigator.bluetooth") || printerDialogContent.includes("Bluetooth"),
      "Dialog printer wajib mendukung integrasi Web Bluetooth"
    );
    assert.ok(
      printerDialogContent.includes("Uji Cetak Struk"),
      "Dialog printer wajib menyediakan fitur uji cetak struk"
    );

    const publicDisplayDialogPath = path.resolve(
      __dirname,
      "../src/components/pendaftaran/public-display-dialog.tsx"
    );
    assert.ok(fs.existsSync(publicDisplayDialogPath), "File public-display-dialog.tsx harus ada");

    const publicDisplayDialogContent = fs.readFileSync(publicDisplayDialogPath, "utf-8");
    assert.ok(
      publicDisplayDialogContent.includes("/api/v1/public-display/pairings"),
      "Dialog display publik wajib terhubung ke endpoint pairing"
    );
    assert.ok(
      publicDisplayDialogContent.includes("KLUSTER_2_AND_3"),
      "Dialog display publik wajib mendukung cakupan KLUSTER_2_AND_3"
    );
  });

  await t.test("10. HEADER RESPONSIVE MOBILE (< md): BERSIH TANPA DROPDOWN TOOLS & CONTAINER TANGGAL/WAKTU UTUH", () => {
    const topHeaderFile = fs.readFileSync(
      path.resolve(__dirname, "../src/components/top-header.tsx"),
      "utf-8"
    );

    // 10.1 Tombol dan menu dropdown mobile sudah dihapus dari Top Header Meja Pendaftaran
    assert.ok(
      !topHeaderFile.includes('id="header-mobile-dropdown-btn"'),
      "Tombol dropdown mobile tidak boleh lagi ada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-mobile-menu-dropdown"'),
      "Container dropdown menu mobile tidak boleh lagi ada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-mobile-printer-btn"'),
      "Tombol mobile Printer Portabel tidak boleh lagi ada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-mobile-tiket-btn"'),
      "Tombol mobile Layar Publik tidak boleh lagi ada di Top Header"
    );
    assert.ok(
      !topHeaderFile.includes('id="header-mobile-speaker-btn"'),
      "Tombol mobile Audio tidak boleh lagi ada di Top Header"
    );

    // 10.2 Tombol Logout tetap berada di pojok kanan atas
    assert.ok(
      topHeaderFile.includes('id="logout-btn"'),
      "Tombol Logout harus tetap ada di Top Header"
    );

    // 10.3 Container tanggal & waktu tetap rapi dan tidak terpotong (whitespace-nowrap & shrink-0)
    assert.ok(
      topHeaderFile.includes('id="header-realtime-clock"'),
      "Wajib memuat container waktu real-time"
    );
    assert.ok(
      topHeaderFile.includes("whitespace-nowrap"),
      "Teks tanggal dan waktu wajib memiliki whitespace-nowrap agar rapi dan tidak terpotong"
    );
  });
});
