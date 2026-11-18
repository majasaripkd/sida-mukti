import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Riwayat Pendaftaran - Pop-up Card Rincian Data UI & Interaksi", async (t) => {
  const filePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("1. Judul Modal: Teks judul seragam 'Rincian Data' tanpa 'Rincian Data Pendaftaran'", () => {
    // Memastikan judul modal rincian statis 'Rincian Data'
    assert.ok(
      fileContent.includes(
        '<h3\n                  id="detail-modal-title"\n                  className="text-lg font-bold text-foreground"\n                >\n                  Rincian Data\n                </h3>'
      ),
      "Judul modal harus statis dan seragam 'Rincian Data'"
    );

    // Memastikan teks judul lama 'Rincian Data Pendaftaran' sudah tidak ada
    assert.ok(
      !fileContent.includes("Rincian Data Pendaftaran"),
      "Teks 'Rincian Data Pendaftaran' tidak boleh ada lagi di dalam berkas"
    );
  });

  await t.test("2. Hapus Ikon Tutup (X): Tanda silang (X) di sudut kanan atas modal detail telah dihilangkan", () => {
    // Memastikan aria-label="Tutup rincian" tidak ada di modal
    assert.ok(
      !fileContent.includes('aria-label="Tutup rincian"'),
      "Tombol close 'Tutup rincian' (X) di sudut kanan atas header modal harus dihilangkan"
    );
  });

  await t.test("3. Kunci Penutupan Modal (Disable Outside Click): Backdrop overlay tidak menutup modal saat diklik", () => {
    // Memastikan backdrop div tidak memiliki event onClick penutup modal
    assert.ok(
      !fileContent.includes('if (e.target === e.currentTarget) {\n              setViewDetailModalOpen(false);'),
      "Backdrop overlay tidak boleh memiliki handler onClick yang menutup modal"
    );

    // Memastikan hanya tombol Tutup di footer yang menjadi kontrol penutupan modal
    assert.ok(
      fileContent.includes(
        '<Button\n                type="button"\n                variant="outline"\n                size="sm"\n                onClick={() => {\n                  setViewDetailModalOpen(false);\n                  setSelectedQueueDetail(null);\n                }}\n              >\n                Tutup\n              </Button>'
      ),
      "Tombol Tutup di bagian footer modal harus tersedia sebagai navigasi keluar"
    );
  });
});

