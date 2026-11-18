import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Sistem Reset Scroll Otomatis Navigasi & Refresh Halaman", async (t) => {
  const sidebarLayoutPath = path.resolve(process.cwd(), "src/components/sidebar-layout.tsx");
  const sidebarLayoutContent = fs.readFileSync(sidebarLayoutPath, "utf-8");

  await t.test("1. SidebarLayout memuat fungsi resetScrollToTop dengan perilaku instant (tanpa animasi lambat)", () => {
    assert.ok(
      sidebarLayoutContent.includes("resetScrollToTop"),
      "SidebarLayout wajib mendefinisikan fungsi resetScrollToTop"
    );
    assert.ok(
      sidebarLayoutContent.includes("behavior: 'instant'"),
      "resetScrollToTop wajib menggunakan behavior: 'instant' agar tidak ada jeda animasi lambat"
    );
    assert.ok(
      sidebarLayoutContent.includes("window.scrollTo({ top: 0, left: 0, behavior: 'instant' })"),
      "resetScrollToTop wajib mereset window.scrollTo ke (0, 0)"
    );
    assert.ok(
      sidebarLayoutContent.includes("document.documentElement.scrollTop = 0"),
      "resetScrollToTop wajib mereset documentElement.scrollTop ke 0"
    );
    assert.ok(
      sidebarLayoutContent.includes("document.body.scrollTop = 0"),
      "resetScrollToTop wajib mereset document.body.scrollTop ke 0"
    );
    assert.ok(
      sidebarLayoutContent.includes("mainRef.current.scrollTop = 0"),
      "resetScrollToTop wajib mereset kontainer main melalui mainRef"
    );
  });

  await t.test("2. Nonaktifkan scroll restoration otomatis bawaan browser (history.scrollRestoration = 'manual')", () => {
    assert.ok(
      sidebarLayoutContent.includes("window.history.scrollRestoration = 'manual'"),
      "SidebarLayout wajib menyetel history.scrollRestoration ke 'manual' agar browser tidak mengingat posisi scroll lama"
    );
  });

  await t.test("3. Listener useEffect terpasang pada dependency [pathname] dan event load", () => {
    assert.ok(
      sidebarLayoutContent.includes("}, [pathname]);"),
      "useEffect wajib memantau perubahan [pathname] untuk mendeteksi setiap perpindahan rute/menu"
    );
    assert.ok(
      sidebarLayoutContent.includes("requestAnimationFrame"),
      "useEffect wajib memastikan scroll tetap di posisi atas pada siklus frame render DOM berikutnya"
    );
    assert.ok(
      sidebarLayoutContent.includes("window.addEventListener('load'"),
      "useEffect wajib mendengarkan event 'load' saat terjadi refresh halaman"
    );
  });

  await t.test("4. Link navigasi desktop dan mobile dilengkapi scroll={false} dan onClick={resetScrollToTop}", () => {
    assert.ok(
      sidebarLayoutContent.includes("scroll={false}"),
      "Navigasi Link wajib menyetel scroll={false} agar Next.js tidak menerapkan scroll cache otomatis yang salah"
    );
    assert.ok(
      sidebarLayoutContent.includes("onClick={resetScrollToTop}"),
      "Navigasi Link wajib mengeksekusi resetScrollToTop saat diklik"
    );
    assert.ok(
      sidebarLayoutContent.includes("ref={mainRef}"),
      "Elemen <main> wajib memiliki ref={mainRef}"
    );
  });

  await t.test("5. Konsistensi seluruh modul: Bidan, Meja Pendaftaran, Meja Kluster 2, Meja Kluster 3 menggunakan SidebarLayout", () => {
    const modules = [
      { name: "Modul Bidan", path: "src/app/bidan/layout.tsx" },
      { name: "Modul Meja Pendaftaran", path: "src/app/meja-pendaftaran/layout.tsx" },
      { name: "Modul Meja Kluster 2", path: "src/app/meja-kluster-2/layout.tsx" },
      { name: "Modul Meja Kluster 3", path: "src/app/meja-kluster-3/layout.tsx" },
    ];

    for (const mod of modules) {
      const filePath = path.resolve(process.cwd(), mod.path);
      assert.ok(fs.existsSync(filePath), `File layout ${mod.name} harus ada di ${mod.path}`);
      const content = fs.readFileSync(filePath, "utf-8");
      assert.ok(
        content.includes("<SidebarLayout") && content.includes("</SidebarLayout>"),
        `${mod.name} wajib dibungkus oleh <SidebarLayout> agar perilaku scroll reset konsisten`
      );
    }
  });
});
