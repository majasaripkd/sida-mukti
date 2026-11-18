import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

test("Bidan Export PDF Modals – Lock Outside Click & Remove Close (X) Button Suite", async (t) => {
  const rootDir = process.cwd();

  const files = [
    {
      name: "Dashboard Bidan - Warga Belum Skrining",
      filePath: path.join(
        rootDir,
        "src/components/bidan/dashboard/bidan-unscreened-citizens.tsx"
      ),
      subjudul: "Daftar Warga Belum Melakukan Skrining Kesehatan",
    },
    {
      name: "Layanan Bidan - Jadwal Posyandu",
      filePath: path.join(
        rootDir,
        "src/components/bidan/layanan/jadwal-posyandu-tab.tsx"
      ),
      subjudul: "Jadwal Kegiatan Posyandu",
    },
    {
      name: "User Bidan - Rolling Tugas Kader",
      filePath: path.join(
        rootDir,
        "src/components/bidan/user/rolling-tugas-tab.tsx"
      ),
      subjudul: "Daftar Pembagian Tugas Kader",
    },
  ];

  for (const item of files) {
    await t.test(`1. Verifikasi Ketentuan Modal Ekspor PDF: ${item.name}`, () => {
      assert.ok(fs.existsSync(item.filePath), `File ${item.filePath} harus ada`);
      const content = fs.readFileSync(item.filePath, "utf-8");

      // 1. Kunci Penutupan Luar (Disable Click Outside):
      // Backdrop tidak boleh memiliki onClick={handleCloseModal}
      assert.ok(
        !content.includes('className="fixed inset-0 bg-slate-900/50 backdrop-blur-md transition-opacity duration-200"\n            onClick={handleCloseModal}'),
        `Backdrop pada ${item.name} tidak boleh memiliki event onClick={handleCloseModal}`
      );
      assert.ok(
        content.includes('className="fixed inset-0 bg-slate-900/50 backdrop-blur-md transition-opacity duration-200"\n            aria-hidden="true"'),
        `Backdrop pada ${item.name} harus tetap mempertahankan style visual backdrop-blur-md tanpa onClick`
      );

      // 2. Hapus Tombol Close (X):
      // Header tidak boleh memiliki tombol close (X) di pojok kanan atas
      assert.ok(
        !content.includes('aria-label="Tutup pop-up ekspor"'),
        `Tombol silang (X) aria-label "Tutup pop-up ekspor" pada ${item.name} harus dihilangkan`
      );

      // 3. Akses Keluar Tunggal:
      // Penutupan hanya boleh dipicu melalui tombol aksi internal modal yaitu tombol "Kembali"
      assert.ok(
        content.includes("<span>Kembali</span>"),
        `Tombol 'Kembali' harus ada pada ${item.name}`
      );
      assert.ok(
        content.includes("onClick={handleCloseModal}"),
        `Tombol 'Kembali' harus memanggil handleCloseModal pada ${item.name}`
      );

      // 4. Isolasi Penuh:
      // Fungsi tombol Unduh PDF & WhatsApp harus tetap utuh
      assert.ok(
        content.includes("<span>Unduh PDF</span>"),
        `Tombol 'Unduh PDF' harus tetap ada pada ${item.name}`
      );
      assert.ok(
        content.includes("<span>WhatsApp</span>"),
        `Tombol 'WhatsApp' harus tetap ada pada ${item.name}`
      );
      assert.ok(
        content.includes("handleUnduhAction"),
        `Handler handleUnduhAction harus tetap ada pada ${item.name}`
      );
      assert.ok(
        content.includes("handleWhatsAppAction"),
        `Handler handleWhatsAppAction harus tetap ada pada ${item.name}`
      );
    });
  }

  await t.test("2. Verifikasi Tidak Ada Listener Tombol Escape Pada Modal Ekspor Dashboard", () => {
    const dashboardFile = path.join(
      rootDir,
      "src/components/bidan/dashboard/bidan-unscreened-citizens.tsx"
    );
    const content = fs.readFileSync(dashboardFile, "utf-8");

    // Pastikan tidak ada listener Escape yang menutup modal
    assert.ok(
      !content.includes("e.key === 'Escape'\n        handleCloseModal()"),
      "Modal ekspor tidak boleh ditutup dengan tombol Escape untuk menjamin akses keluar tunggal"
    );
  });
});

