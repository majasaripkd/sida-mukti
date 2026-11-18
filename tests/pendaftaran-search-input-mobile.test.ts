import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Pendaftaran Container - Validasi Responsivitas Kolom Pencarian Mobile", async (t) => {
  const filePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/pendaftaran-container.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("Placeholder teks lengkap dan sesuai terminologi standar tanpa titik-titik", () => {
    assert.ok(
      fileContent.includes(
        'placeholder="Cari warga berdasarkan Nama, NIK, atau No. KK"'
      ),
      "Placeholder teks harus tetap lengkap sesuai terminologi standar 'Cari warga berdasarkan Nama, NIK, atau No. KK'"
    );
  });

  await t.test("Input memiliki kelas responsif font-size (text-xs pada mobile, sm:text-sm pada desktop)", () => {
    assert.ok(
      fileContent.includes("text-xs sm:text-sm"),
      "Input harus memiliki penyesuaian font-size responsif 'text-xs sm:text-sm'"
    );
    assert.ok(
      fileContent.includes("placeholder:text-xs sm:placeholder:text-sm"),
      "Placeholder harus memiliki penyesuaian font-size responsif 'placeholder:text-xs sm:placeholder:text-sm'"
    );
  });

  await t.test("Input memiliki ruang batas (padding) responsif (pl-9 sm:pl-10 pr-8 sm:pr-10)", () => {
    assert.ok(
      fileContent.includes("pl-9 sm:pl-10"),
      "Input harus memiliki padding kiri responsif 'pl-9 sm:pl-10'"
    );
    assert.ok(
      fileContent.includes("pr-8 sm:pr-10"),
      "Input harus memiliki padding kanan responsif 'pr-8 sm:pr-10'"
    );
  });

  await t.test("Ikon Search dan Loader2 memiliki posisi responsif yang proporsional", () => {
    assert.ok(
      fileContent.includes("left-3 sm:left-3.5"),
      "Ikon Search harus memiliki posisi responsif 'left-3 sm:left-3.5'"
    );
    assert.ok(
      fileContent.includes("right-3 sm:right-3.5"),
      "Ikon Loader2 harus memiliki posisi responsif 'right-3 sm:right-3.5'"
    );
  });

  await t.test("ID dan fungsionalitas komponen pencarian tetap stabil", () => {
    assert.ok(
      fileContent.includes('id="kolom-pencarian-warga"'),
      "ID 'kolom-pencarian-warga' harus tetap dipertahankan"
    );
    assert.ok(
      fileContent.includes("value={searchQuery}"),
      "Binding value ke searchQuery harus tetap utuh"
    );
    assert.ok(
      fileContent.includes("onChange={(e) => setSearchQuery(e.target.value)}"),
      "Handler onChange harus tetap utuh"
    );
  });
});

test("Riwayat Pendaftaran Container - Validasi Responsivitas Kolom Pencarian Mobile", async (t) => {
  const filePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("Placeholder teks seragam tanpa titik-titik untuk semua tab", () => {
    assert.ok(
      fileContent.includes(
        'placeholder="Cari No.antrean, nama warga, NIK, atau No.KK"'
      ),
      "Placeholder harus seragam dan ringkas 'Cari No.antrean, nama warga, NIK, atau No.KK' untuk semua tab"
    );
    assert.ok(
      !fileContent.includes("pada arsip…"),
      "Teks 'pada arsip…' yang menyebabkan teks terpotong harus dihilangkan"
    );
  });

  await t.test("Input memiliki kelas responsif font-size dan padding", () => {
    assert.ok(
      fileContent.includes("pl-7 sm:pl-8"),
      "Input harus memiliki padding kiri responsif 'pl-7 sm:pl-8'"
    );
    assert.ok(
      fileContent.includes("placeholder:text-[11px] sm:placeholder:text-xs"),
      "Placeholder harus memiliki ukuran teks responsif 11px di mobile"
    );
    assert.ok(
      fileContent.includes('searchQuery.length > 0 ? "pr-7 sm:pr-8" : "pr-3 sm:pr-8"'),
      "Padding kanan harus dinamis dan hemat ruang saat idle"
    );
  });

  await t.test("Ikon Search memiliki posisi responsif", () => {
    assert.ok(
      fileContent.includes("left-2 sm:left-2.5"),
      "Ikon Search harus memiliki posisi responsif 'left-2 sm:left-2.5'"
    );
  });
});

