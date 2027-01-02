/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import React from "react";

// Mock server-only dan Modal (SSR portal bypass) sebelum modul dimuat
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (request === "@/components/ui/modal" || request.endsWith("/modal") || request.endsWith("\\modal")) {
    return {
      Modal: ({ isOpen, children }: any) =>
        isOpen ? React.createElement("div", { "data-testid": "mock-modal" }, children) : null,
    };
  }
  return origLoad.call(this, request, parent, isMain);
};

import "./safety-sensor";

import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { renderToString } from "react-dom/server";
import type { WargaWithDerived } from "@/server/data";

test("Tombol 'Daftar Warga' Pop-up Konfirmasi Identitas — Conditional Rendering Icon & Loading Indicator", async (t) => {
  const modalPath = path.resolve(__dirname, "../src/components/pendaftaran/konfirmasi-identitas-modal.tsx");
  const { KonfirmasiIdentitasModal } = await import("../src/components/pendaftaran/konfirmasi-identitas-modal");

  await t.test("1. Verifikasi kode sumber konfirmasi-identitas-modal.tsx", () => {
    assert.ok(fs.existsSync(modalPath), "File konfirmasi-identitas-modal.tsx harus ada");
    const content = fs.readFileSync(modalPath, "utf-8");

    // 1.1 Pastikan tombol Daftar Warga memiliki properti loadingLabel="Daftar Warga"
    assert.match(
      content,
      /loadingLabel="Daftar Warga"/,
      "Tombol 'Daftar Warga' harus memiliki properti loadingLabel='Daftar Warga' untuk mencegah outline icon dan spinner muncul bersamaan"
    );

    // 1.2 Pastikan properti isLoading dikaitkan ke isProcessing
    assert.match(
      content,
      /isLoading=\{isProcessing\}/,
      "Tombol harus memiliki properti isLoading={isProcessing}"
    );

    // 1.3 Pastikan ikon UserPlus2 menggunakan conditional rendering
    assert.match(
      content,
      /\{!isProcessing\s*&&\s*<UserPlus2/,
      "Ikon UserPlus2 harus dirender kondisional ({!isProcessing && <UserPlus2 ... />}) agar otomatis hilang saat proses loading"
    );

    // 1.4 Pastikan styling layout mempertahankan perataan vertikal dan horizontal
    assert.match(
      content,
      /className="[^"]*flex items-center gap-1\.5[^"]*"/,
      "Tombol harus mempertahankan class 'flex items-center gap-1.5' untuk menjamin teks dan ikon sejajar tanpa pergeseran vertikal"
    );
  });

  await t.test("2. Verifikasi perilaku rendering visual tombol dalam kondisi Idle vs Loading", () => {
    const mockWarga: WargaWithDerived = {
      id: 123,
      nik: "3201012345670001",
      no_kk: "3201012345670001",
      nama: "Budi Santoso",
      jenis_kelamin: "Laki-laki",
      tanggal_lahir: new Date("1980-05-15"),
      usia: 46,
      usia_bulan: 552,
      rt_rw: "01/02",
      alamat: "Jl. Mawar No. 12",
      domisili: "Warga Asli",
      no_hp: "081234567890",
      status_keluarga: "Kepala Keluarga",
      status_pernikahan: "Kawin",
      nama_pasangan: "Siti Aminah",
      nama_ayah: "-",
      nama_ibu: "-",
      status_medis: null,
      sasaran_individu: "Dewasa",
      status_keaktifan_warga: "Aktif",
      tanggal_meninggal: null,
      is_nik_sementara: false,
      created_at: new Date("2026-01-01"),
      updated_at: new Date("2026-01-01"),
    };

    // Kondisi 1: Idle (isProcessing = false)
    const idleHtml = renderToString(
      React.createElement(KonfirmasiIdentitasModal, {
        isOpen: true,
        onClose: () => { },
        warga: mockWarga,
        isProcessing: false,
      })
    );

    // Saat idle: Outline icon UserPlus2 (lucide-user-round-plus) ADA, Loader2 spinner (animate-spin) TIDAK ADA
    assert.ok(
      idleHtml.includes("lucide-user-round-plus"),
      "Saat kondisi idle, outline icon UserPlus2 (lucide-user-round-plus) harus muncul di tombol"
    );
    assert.ok(
      !idleHtml.includes("animate-spin"),
      "Saat kondisi idle, indikator spinner loading (animate-spin) TIDAK boleh muncul di tombol"
    );
    assert.ok(
      idleHtml.includes("Daftar Warga"),
      "Teks 'Daftar Warga' harus tetap muncul saat kondisi idle"
    );

    // Kondisi 2: Loading (isProcessing = true)
    const loadingHtml = renderToString(
      React.createElement(KonfirmasiIdentitasModal, {
        isOpen: true,
        onClose: () => { },
        warga: mockWarga,
        isProcessing: true,
      })
    );

    // Saat loading: Spinner Loader2 ADA (animate-spin & lucide-loader-circle), Outline icon UserPlus2 TIDAK ADA
    assert.ok(
      loadingHtml.includes("animate-spin"),
      "Saat kondisi loading, indikator spinner Loader2 (animate-spin) harus muncul di tombol"
    );
    assert.ok(
      loadingHtml.includes("lucide-loader-circle"),
      "Saat kondisi loading, ikon spinner (lucide-loader-circle) harus ada"
    );
    assert.ok(
      !loadingHtml.includes("lucide-user-round-plus"),
      "Saat kondisi loading, outline icon UserPlus2 (lucide-user-round-plus) TIDAK boleh muncul bersamaan (harus digantikan spinner)"
    );
    assert.ok(
      loadingHtml.includes("Daftar Warga"),
      "Teks 'Daftar Warga' harus tetap ada dan sejajar saat kondisi loading"
    );
    assert.ok(
      loadingHtml.includes('disabled=""') || loadingHtml.includes("disabled"),
      "Tombol harus dalam keadaan disabled saat proses memuat sedang berjalan"
    );
    assert.ok(
      loadingHtml.includes('aria-busy="true"'),
      "Tombol harus memiliki atribut aksesibilitas aria-busy='true' saat proses loading"
    );
  });

  await t.test("3. Konfirmasi status database testing (sida_mukti_test)", async () => {
    const prisma = (await import("../src/lib/prisma")).default;

    // Verifikasi koneksi ke database laboratorium pengujian
    const countWarga = await prisma.master_warga.count();
    assert.ok(typeof countWarga === "number", "Query ke master_warga di database testing berhasil");

    // Verifikasi kebersihan lingkungan testing
    const testDummyCount = await prisma.master_warga.count({
      where: {
        nama: {
          contains: "TEST_DUMMY_",
        },
      },
    });
    assert.equal(testDummyCount, 0, "Database testing sida_mukti_test dalam kondisi bersih");
  });
});
