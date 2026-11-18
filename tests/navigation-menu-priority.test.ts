import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Prioritas Navigasi Menu & Pencegahan Balapan Klik Beruntun (SidebarLayout)", async (t) => {
  const sidebarLayoutPath = path.resolve(process.cwd(), "src/components/sidebar-layout.tsx");
  const content = fs.readFileSync(sidebarLayoutPath, "utf-8");

  await t.test("1. handleNavClick tidak memblokir klik menu lain saat transisi sedang berjalan (!isPending lock dilepas)", () => {
    // Memastikan tidak ada penguncian 'isPending' yang membuang klik menu baru
    assert.ok(
      !content.includes("pendingHref === href || isPending"),
      "handleNavClick dilarang menggunakan `pendingHref === href || isPending` karena membuang klik menu berikutnya"
    );
  });

  await t.test("2. Sistem menggunakan pendingHrefRef untuk melacak target navigasi rute terakhir secara sinkron", () => {
    assert.ok(
      content.includes("pendingHrefRef = useRef<string | null>(null)"),
      "SidebarLayout wajib mendefinisikan pendingHrefRef untuk sinkronisasi instan antar-klik"
    );
    assert.ok(
      content.includes("pendingHrefRef.current = href;"),
      "handleNavClick wajib langsung memperbarui pendingHrefRef.current saat pengguna mengklik menu"
    );
  });

  await t.test("3. Proteksi klik ganda terisolasi hanya pada menu tujuan yang sama persis", () => {
    assert.ok(
      content.includes("pendingHrefRef.current === href"),
      "handleNavClick wajib mengabaikan klik ganda hanya jika menu yang diklik sama persis dengan target yang sedang diproses"
    );
  });

  await t.test("4. Indikator aktif isItemActive memprioritaskan rute terakhir yang diklik secara instan", () => {
    assert.ok(
      content.includes("const activeTarget = pendingHrefRef.current || pendingHref;"),
      "isItemActive wajib membaca target rute terakhir yang diklik untuk visualisasi aktif seketika"
    );
  });

  await t.test("5. Efek transisi selesai dan menutup overlay hanya setelah mencapai target rute terakhir", () => {
    assert.ok(
      content.includes("const targetHref = pendingHrefRef.current || pendingHref;"),
      "useEffect penutup transisi wajib memvalidasi rute aktif terhadap target rute terakhir"
    );
    assert.ok(
      content.includes("hasReachedTarget"),
      "Efek transisi harus memverifikasi bahwa halaman yang tampil benar-benar target rute terakhir (hasReachedTarget)"
    );
  });
});
