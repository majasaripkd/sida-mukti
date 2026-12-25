import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Pembersihan CollapsibleStatSection dan tombol toggle stat card di 4 modul", async (t) => {
  const readRepoFile = (relPath: string) =>
    fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");

  await t.test("File komponen collapsible-stat-section.tsx sudah dihapus", () => {
    const targetPath = path.resolve(
      process.cwd(),
      "src/components/queue/collapsible-stat-section.tsx",
    );
    assert.equal(
      fs.existsSync(targetPath),
      false,
      "collapsible-stat-section.tsx wajib dihapus karena tidak lagi digunakan",
    );
  });

  await t.test("Keempat dashboard merender stat card langsung tanpa CollapsibleStatSection", () => {
    const targets = [
      {
        name: "Meja Pendaftaran",
        path: "src/components/queue/queue-dashboard-sync.tsx",
        statCard: "<PendaftaranStatCards",
      },
      {
        name: "Meja Kluster 2",
        path: "src/components/queue/kluster-dua-dashboard-sync.tsx",
        statCard: "<KlusterDuaStatCards",
      },
      {
        name: "Meja Kluster 3",
        path: "src/components/queue/kluster-tiga-dashboard-sync.tsx",
        statCard: "<KlusterTigaStatCards",
      },
      {
        name: "Bidan",
        path: "src/components/bidan/dashboard/bidan-dashboard-container.tsx",
        statCard: "<BidanStatCards",
      },
    ];

    for (const target of targets) {
      const code = readRepoFile(target.path);
      assert.ok(
        !code.includes("CollapsibleStatSection"),
        `${target.name} (${target.path}) tidak boleh lagi mengimpor/memakai CollapsibleStatSection`,
      );
      assert.ok(
        !code.includes("collapsible-stat-section"),
        `${target.name} (${target.path}) tidak boleh lagi mereferensikan collapsible-stat-section`,
      );
      assert.ok(
        !code.includes("btn-toggle-stat-cards"),
        `${target.name} (${target.path}) tidak boleh lagi memuat btn-toggle-stat-cards`,
      );
      assert.ok(
        code.includes(target.statCard),
        `${target.name} (${target.path}) wajib tetap merender ${target.statCard} secara langsung`,
      );
    }
  });

  await t.test("MenuPage bersih dari slot portal #dashboard-header-toggle-portal", () => {
    const menuPageCode = readRepoFile("src/components/menu-page.tsx");
    assert.ok(
      !menuPageCode.includes("dashboard-header-toggle-portal"),
      "MenuPage tidak boleh lagi memuat slot portal #dashboard-header-toggle-portal",
    );
    assert.ok(
      !menuPageCode.includes("mb-3"),
      "MenuPage tidak boleh menyisakan baris margin mb-3 kosong di atas konten",
    );
    assert.ok(
      menuPageCode.includes('id="page-title"') && menuPageCode.includes("sr-only"),
      "MenuPage wajib tetap mempertahankan judul aksesibel sr-only",
    );
  });

  await t.test("Tidak ada import/referensi tersisa di seluruh folder src/", () => {
    const srcDir = path.resolve(process.cwd(), "src");
    const stack = [srcDir];
    const hits: string[] = [];

    while (stack.length > 0) {
      const current = stack.pop()!;
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) {
          stack.push(full);
        } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
          const text = fs.readFileSync(full, "utf-8");
          if (
            text.includes("CollapsibleStatSection") ||
            text.includes("collapsible-stat-section") ||
            text.includes("dashboard-header-toggle-portal") ||
            text.includes("btn-toggle-stat-cards")
          ) {
            hits.push(path.relative(process.cwd(), full));
          }
        }
      }
    }

    assert.deepEqual(
      hits,
      [],
      `Ditemukan referensi toggle stat card tersisa di src/: ${hits.join(", ")}`,
    );
  });
});
