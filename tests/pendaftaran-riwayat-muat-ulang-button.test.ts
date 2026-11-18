import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Riwayat Pendaftaran - Tombol Muat Ulang & Penataan Posisi Baris (UI)", async (t) => {
  const filePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("1. Penyederhanaan Tombol: Teks 'Muat Ulang' dihilangkan dan tombol berupa outline icon saja", () => {
    // Memastikan tidak ada teks span "Muat Ulang" atau "Menyinkronkan…" di dalam kontrol
    assert.ok(
      !fileContent.includes('<span>\n                {isRefreshing || isArchiveLoading ? "Menyinkronkan…" : "Muat Ulang"}\n              </span>'),
      "Teks label tombol 'Muat Ulang' harus sudah dihilangkan"
    );
    assert.ok(
      !fileContent.includes('<span>Muat Ulang</span>'),
      "Teks span 'Muat Ulang' tidak boleh ada di komponen tombol"
    );

    // Memastikan tombol menggunakan variant="outline" dan hanya menampilkan ikon RefreshCw
    assert.ok(
      fileContent.includes('variant="outline"'),
      "Tombol harus menggunakan variant='outline'"
    );
    assert.ok(
      fileContent.includes('<RefreshCw'),
      "Tombol harus merender ikon RefreshCw"
    );
    assert.ok(
      fileContent.includes('className="h-8 w-8 p-0 shrink-0 flex items-center justify-center"'),
      "Tombol harus berukuran kotak proporsional h-8 w-8 p-0 shrink-0 untuk outline icon"
    );
    assert.ok(
      fileContent.includes('aria-label='),
      "Tombol harus memiliki atribut aksesibilitas aria-label"
    );
    assert.ok(
      fileContent.includes('title='),
      "Tombol harus memiliki atribut title sebagai tooltip"
    );
  });

  await t.test("2. Penataan Posisi Baris: Tab Antrean Hari Ini & Tab Antrean Dilewati sejajar di kanan Filter Status", () => {
    // Memastikan filter status dan tombol muat ulang berada dalam satu wrapper flex horizontal
    assert.ok(
      fileContent.includes(
        '/* Filter Status & Tombol Muat Ulang Sejajar di Kanan Kolom Filter Status (Tab Antrean Hari Ini & Dilewati) */'
      ),
      "Komentar pemetaan tata letak tab Antrean Hari Ini & Dilewati harus ada"
    );
    assert.ok(
      fileContent.includes('<div className="flex items-center gap-2 shrink-0">'),
      "Wadah penata letak harus menggunakan flex items-center gap-2 shrink-0 agar sejajar vertikal dengan Filter Status"
    );
  });

  await t.test("3. Penataan Posisi Baris: Tab Arsip Pendaftaran sejajar di kanan kolom input pencarian", () => {
    // Memastikan tab arsip pendaftaran menempatkan tombol sejajar langsung dengan kolom input pencarian
    assert.ok(
      fileContent.includes(
        '/* Tombol Muat Ulang Sejajar di Kanan Kolom Input Pencarian (Tab Arsip Pendaftaran) */'
      ),
      "Komentar pemetaan tata letak tab Arsip Pendaftaran harus ada"
    );
    // Kolom pencarian dan tombol sinkron bersanding berdampingan dalam satu baris penuh (flex items-center gap-2 w-full)
    assert.ok(
      fileContent.includes("flex items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0"),
      "Wadah Baris 1 pada tab Arsip harus menggunakan flex items-center gap-2 w-full sm:w-auto sm:flex-1 min-w-0"
    );
    assert.ok(
      fileContent.includes('className="relative flex-1 min-w-0"'),
      "Kolom pencarian arsip harus fleksibel mengambil ruang utama (flex-1 min-w-0)"
    );
  });

  await t.test("4. Stabilitas & Keamanan: Handler, Disabled State, dan Ikon Animasi tetap terjaga", () => {
    assert.ok(
      fileContent.includes("onClick={handleManualRefresh}"),
      "Handler manual refresh harus tetap terikat pada onClick"
    );
    assert.ok(
      fileContent.includes("disabled={isRefreshing || isArchiveLoading}"),
      "Kondisi disable saat proses sinkronisasi harus tetap dipertahankan"
    );
    assert.ok(
      fileContent.includes('isRefreshing || isArchiveLoading ? "animate-spin" : ""'),
      "Ikon putar saat sinkronisasi harus tetap aktif"
    );
  });
});
