import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";

test("Riwayat Pendaftaran - Kontrol Sinkronisasi Dipindahkan ke Navbar (TopHeader)", async (t) => {
  const filePath = path.resolve(
    process.cwd(),
    "src/components/pendaftaran/riwayat-pendaftaran-container.tsx"
  );
  const fileContent = fs.readFileSync(filePath, "utf-8");

  await t.test("1. Tombol Muat Ulang lama dihapus dari bar filter di seluruh mode", () => {
    assert.ok(
      !fileContent.includes("<RefreshCw"),
      "Ikon RefreshCw lama tidak boleh lagi dirender di bar filter Riwayat Pendaftaran"
    );
    assert.ok(
      !fileContent.includes('title={isRefreshing || isArchiveLoading ? "Menyinkronkan…" : "Muat Ulang"}'),
      "Tombol inline Muat Ulang lama di bar filter harus sudah dihapus"
    );
    assert.ok(
      !fileContent.includes('<span>Muat Ulang</span>'),
      "Teks span 'Muat Ulang' tidak boleh ada di bar filter"
    );
  });

  await t.test("2. Pendaftaran kontrol sinkronisasi ke navbar melalui useRegisterHeaderSync", () => {
    assert.ok(
      fileContent.includes("useRegisterHeaderSync"),
      "RiwayatPendaftaranContainer wajib mendaftarkan kontrol sync ke navbar via useRegisterHeaderSync"
    );
    assert.ok(
      fileContent.includes("btn-refresh-riwayat-pendaftaran-data"),
      "Wajib mendefinisikan ID jelas untuk halaman terpadu Data Pendaftaran"
    );
    assert.ok(
      fileContent.includes("btn-refresh-riwayat-pendaftaran-dilewati"),
      "Wajib mendefinisikan ID jelas untuk submenu Antrean Dilewati"
    );
    assert.ok(
      !fileContent.includes("btn-refresh-riwayat-pendaftaran-arsip"),
      "ID lama tombol arsip tidak boleh digunakan lagi"
    );
  });

  await t.test("3. Status online & waktu WIB hanya diperbarui saat fetch berhasil tanpa mengunci saat silent polling", () => {
    assert.ok(
      fileContent.includes("formatHeaderSyncTimeWib"),
      "RiwayatPendaftaranContainer wajib menggunakan format waktu WIB seragam"
    );
    assert.ok(
      fileContent.includes("isLoading: isRefreshing"),
      "Status loading tombol navbar hanya boleh mengikuti refresh manual (isRefreshing)"
    );
    assert.ok(
      !fileContent.includes("isLoading: isRefreshing || isArchiveLoading"),
      "Tombol navbar tidak boleh terkunci karena loading filter/polling non-manual"
    );
  });

  await t.test("4. Stabilitas & Keamanan: Handler mode-aware & AbortController tetap terjaga", () => {
    assert.ok(
      fileContent.includes("onRefresh: handleManualRefresh"),
      "Handler manual refresh harus tetap terikat pada onRefresh navbar"
    );
    assert.ok(
      fileContent.includes("if (isHistoricalMode) {\n      void fetchArchiveData(true);\n    } else {\n      void fetchData(true);\n    }"),
      "handleManualRefresh harus tetap mode-aware"
    );
    assert.ok(
      fileContent.includes("archiveAbortControllerRef"),
      "AbortController data historis wajib tetap dipertahankan"
    );
  });
});
