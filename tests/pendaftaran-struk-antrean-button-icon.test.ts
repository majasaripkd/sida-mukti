/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import React from "react";

// Mock server-only dan Modal (SSR portal bypass) sebelum modul dimuat
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (request === "@/components/ui/modal" || request.endsWith("/modal") || request.endsWith("\\modal")) {
    return {
      Modal: ({ isOpen, children, footer }: any) =>
        isOpen ? React.createElement("div", { "data-testid": "mock-modal" }, children, footer) : null,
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
import { ArrowRight, Printer } from "lucide-react";
import { Button } from "../src/components/ui/button";

test("Tombol Pop-up 'Struk Antrean Warga' — Conditional Rendering Icon & Loading Indicator", async (t) => {
  const modalPath = path.resolve(__dirname, "../src/components/pendaftaran/struk-antrean-modal.tsx");
  const { StrukAntreanModal } = await import("../src/components/pendaftaran/struk-antrean-modal");

  await t.test("1. Verifikasi kode sumber struk-antrean-modal.tsx", () => {
    assert.ok(fs.existsSync(modalPath), "File struk-antrean-modal.tsx harus ada");
    const content = fs.readFileSync(modalPath, "utf-8");

    // 1.1 Pastikan tombol 'Lanjutkan Tanpa Cetak Struk' memiliki loadingLabel
    assert.match(
      content,
      /loadingLabel="Lanjutkan Tanpa Cetak Struk"/,
      "Tombol 'Lanjutkan Tanpa Cetak Struk' harus memiliki properti loadingLabel='Lanjutkan Tanpa Cetak Struk'"
    );

    // 1.2 Pastikan tombol 'Cetak Struk' memiliki loadingLabel
    assert.match(
      content,
      /loadingLabel="Cetak Struk"/,
      "Tombol 'Cetak Struk' harus memiliki properti loadingLabel='Cetak Struk'"
    );

    // 1.3 Pastikan ikon ArrowRight menggunakan conditional rendering
    assert.match(
      content,
      /\{!\(isSubmitting\s*&&\s*activeAction === "tanpa_cetak"\)\s*&&\s*\(\s*<ArrowRight/,
      "Ikon ArrowRight harus dirender secara kondisional agar tidak muncul saat status loading tombol tanpa cetak aktif"
    );

    // 1.4 Pastikan ikon Printer menggunakan conditional rendering
    assert.match(
      content,
      /\{!\(isSubmitting\s*&&\s*activeAction === "cetak"\)\s*&&\s*\(\s*<Printer/,
      "Ikon Printer harus dirender secara kondisional agar tidak muncul saat status loading tombol cetak aktif"
    );

    // 1.5 Pastikan styling layout mempertahankan flex, alignment, dan gap horizontal
    assert.match(
      content,
      /id="btn-lanjut-tanpa-cetak"[\s\S]*?flex items-center justify-center gap-1\.5/,
      "Tombol Lanjutkan Tanpa Cetak Struk harus mempertahankan tata letak flex items-center justify-center gap-1.5"
    );
    assert.match(
      content,
      /id="btn-cetak-struk"[\s\S]*?flex items-center justify-center gap-1\.5/,
      "Tombol Cetak Struk harus mempertahankan tata letak flex items-center justify-center gap-1.5"
    );
  });

  await t.test("2. Verifikasi perilaku rendering visual tombol dalam kondisi Idle vs Loading", () => {
    const mockData = {
      nama: "Siti Aminah",
      tempatPosyandu: "Posyandu Sida Mukti",
      hari: "Senin",
      tanggal: "09 November 2026",
      waktu: "08:30 WIB",
      nomorAntrean: "B-001",
      statusUsia: "Dewasa",
      statusMedis: null,
      sasaranIndividu: "Dewasa",
      category: "KLUSTER_3" as const,
      allocationId: "alloc-test-123",
      wargaId: 10,
    };

    // Kondisi 1: Modal Struk Antrean pada saat Idle (Normal)
    const idleHtml = renderToString(
      React.createElement(StrukAntreanModal, {
        isOpen: true,
        onClose: () => {},
        data: mockData,
        mode: "pendaftaran",
      })
    );

    // Saat idle: Ikon ArrowRight (lucide-arrow-right) dan Printer (lucide-printer) ADA, spinner Loader2 TIDAK ADA
    assert.ok(
      idleHtml.includes("lucide-arrow-right"),
      "Saat kondisi idle, ikon ArrowRight harus muncul pada tombol Lanjutkan Tanpa Cetak Struk"
    );
    assert.ok(
      idleHtml.includes("lucide-printer"),
      "Saat kondisi idle, ikon Printer harus muncul pada tombol Cetak Struk"
    );
    assert.ok(
      !idleHtml.includes("animate-spin"),
      "Saat kondisi idle, indikator animasi spinner (animate-spin) TIDAK boleh muncul"
    );
    assert.ok(
      idleHtml.includes("Lanjutkan Tanpa Cetak Struk"),
      "Teks tombol 'Lanjutkan Tanpa Cetak Struk' harus muncul saat idle"
    );
    assert.ok(
      idleHtml.includes("Cetak Struk"),
      "Teks tombol 'Cetak Struk' harus muncul saat idle"
    );

    // Kondisi 2: Button "Lanjutkan Tanpa Cetak Struk" saat status isLoading aktif
    const loadingTanpaCetakHtml = renderToString(
      React.createElement(
        Button,
        {
          id: "btn-lanjut-tanpa-cetak",
          type: "button",
          variant: "outline",
          disabled: true,
          isLoading: true,
          loadingLabel: "Lanjutkan Tanpa Cetak Struk",
          className:
            "w-full sm:w-auto text-xs font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 border-gray-200 rounded-xl px-4 py-2.5 flex items-center justify-center gap-1.5 transition-all duration-200 ease-in-out active:scale-[0.98] order-2 sm:order-2",
        },
        React.createElement(ArrowRight, { className: "h-4 w-4" }),
        React.createElement("span", null, "Lanjutkan Tanpa Cetak Struk")
      )
    );

    assert.ok(
      loadingTanpaCetakHtml.includes("animate-spin"),
      "Saat tombol Lanjutkan Tanpa Cetak Struk loading, spinner Loader2 (animate-spin) harus muncul"
    );
    assert.ok(
      loadingTanpaCetakHtml.includes("lucide-loader-circle"),
      "Saat tombol loading, ikon spinner (lucide-loader-circle) harus ada"
    );
    assert.ok(
      !loadingTanpaCetakHtml.includes("lucide-arrow-right"),
      "Saat tombol loading, ikon ArrowRight HARUS digantikan sepenuhnya (tidak boleh ada lucide-arrow-right)"
    );
    assert.ok(
      loadingTanpaCetakHtml.includes("Lanjutkan Tanpa Cetak Struk"),
      "Label tombol 'Lanjutkan Tanpa Cetak Struk' harus tetap tampil"
    );
    assert.ok(
      loadingTanpaCetakHtml.includes('disabled=""') || loadingTanpaCetakHtml.includes("disabled"),
      "Tombol harus disabled saat loading"
    );
    assert.ok(
      loadingTanpaCetakHtml.includes('aria-busy="true"'),
      "Tombol harus memiliki atribut aria-busy='true' saat loading"
    );

    // Kondisi 3: Button "Cetak Struk" saat status isLoading aktif
    const loadingCetakHtml = renderToString(
      React.createElement(
        Button,
        {
          id: "btn-cetak-struk",
          type: "button",
          disabled: true,
          isLoading: true,
          loadingLabel: "Cetak Struk",
          className:
            "w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white font-medium text-xs px-5 py-2.5 rounded-xl flex items-center justify-center gap-1.5 shadow-xs transition-all duration-200 ease-in-out active:scale-[0.98] order-1 sm:order-3",
        },
        React.createElement(Printer, { className: "h-4 w-4" }),
        React.createElement("span", null, "Cetak Struk")
      )
    );

    assert.ok(
      loadingCetakHtml.includes("animate-spin"),
      "Saat tombol Cetak Struk loading, spinner Loader2 (animate-spin) harus muncul"
    );
    assert.ok(
      loadingCetakHtml.includes("lucide-loader-circle"),
      "Saat tombol loading, ikon spinner (lucide-loader-circle) harus ada"
    );
    assert.ok(
      !loadingCetakHtml.includes("lucide-printer"),
      "Saat tombol loading, ikon Printer HARUS digantikan sepenuhnya (tidak boleh ada lucide-printer)"
    );
    assert.ok(
      loadingCetakHtml.includes("Cetak Struk"),
      "Label tombol 'Cetak Struk' harus tetap tampil"
    );
    assert.ok(
      loadingCetakHtml.includes('disabled=""') || loadingCetakHtml.includes("disabled"),
      "Tombol harus disabled saat loading"
    );
    assert.ok(
      loadingCetakHtml.includes('aria-busy="true"'),
      "Tombol harus memiliki atribut aria-busy='true' saat loading"
    );
  });

  await t.test("3. Verifikasi mode 'Cetak Ulang' tetap aman dan tidak terganggu", () => {
    const mockData = {
      nama: "Budi Santoso",
      tempatPosyandu: "Posyandu Sida Mukti",
      hari: "Senin",
      tanggal: "09 November 2026",
      waktu: "09:00 WIB",
      nomorAntrean: "A-002",
      statusUsia: "Lansia",
      statusMedis: null,
      sasaranIndividu: "Lansia",
      category: "KLUSTER_2" as const,
    };

    const cetakUlangHtml = renderToString(
      React.createElement(StrukAntreanModal, {
        isOpen: true,
        onClose: () => {},
        data: mockData,
        mode: "cetak_ulang",
      })
    );

    assert.ok(
      cetakUlangHtml.includes("btn-tutup-struk"),
      "Tombol Tutup pada mode cetak ulang harus ada"
    );
    assert.ok(
      cetakUlangHtml.includes("btn-cetak-ulang-struk"),
      "Tombol Cetak Ulang Struk pada mode cetak ulang harus ada"
    );
    assert.ok(
      cetakUlangHtml.includes("lucide-printer"),
      "Ikon printer pada mode cetak ulang harus tetap tampil normal"
    );
    assert.ok(
      cetakUlangHtml.includes("Cetak Ulang Struk"),
      "Label tombol 'Cetak Ulang Struk' harus tetap tampil"
    );
  });

  await t.test("4. Konfirmasi status database testing (sida_mukti_test)", async () => {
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

