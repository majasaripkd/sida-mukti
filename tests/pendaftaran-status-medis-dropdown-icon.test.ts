/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
import React from "react";

// Mock server-only dan Modal (SSR portal bypass) sebelum modul dimuat
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  if (
    request === "@/components/ui/modal" ||
    request.endsWith("/modal") ||
    request.endsWith("\\modal")
  ) {
    return {
      Modal: ({ isOpen, children, headerRight, title, description }: any) =>
        isOpen
          ? React.createElement(
              "div",
              { "data-testid": "mock-modal" },
              title,
              description,
              headerRight,
              children,
            )
          : null,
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

test("Dropdown Status Medis Pop-up Konfirmasi Identitas — Conditional Rendering Icon & Anti-Overlap Test Suite", async (t) => {
  const modalPath = path.resolve(
    __dirname,
    "../src/components/pendaftaran/konfirmasi-identitas-modal.tsx",
  );
  const { KonfirmasiIdentitasModal } = await import(
    "../src/components/pendaftaran/konfirmasi-identitas-modal"
  );

  await t.test("1. Verifikasi kode sumber konfirmasi-identitas-modal.tsx", () => {
    assert.ok(
      fs.existsSync(modalPath),
      "File konfirmasi-identitas-modal.tsx harus ada",
    );
    const content = fs.readFileSync(modalPath, "utf-8");

    // 1.1 Pastikan impor ChevronDown dan Loader2 dari lucide-react ada
    assert.match(
      content,
      /import\s*\{[\s\S]*?ChevronDown[\s\S]*?\}\s*from\s*["']lucide-react["']/,
      "ChevronDown harus diimpor dari 'lucide-react'",
    );
    assert.match(
      content,
      /import\s*\{[\s\S]*?Loader2[\s\S]*?\}\s*from\s*["']lucide-react["']/,
      "Loader2 harus diimpor dari 'lucide-react'",
    );

    // 1.2 Pastikan class 'appearance-none' ada pada elemen select dropdown-status-medis
    assert.match(
      content,
      /id="dropdown-status-medis"[\s\S]*?appearance-none/,
      "Elemen <select id='dropdown-status-medis'> harus memiliki class 'appearance-none' untuk menghilangkan panah bawaan browser",
    );

    // 1.3 Pastikan diterapkan conditional rendering bergantian (isUpdatingStatusMedis ? Loader2 : ChevronDown)
    assert.match(
      content,
      /isUpdatingStatusMedis\s*\?[\s\S]*?<Loader2[\s\S]*?:[\s\S]*?<ChevronDown/,
      "Ikon panah kustom ChevronDown dan indikator putar Loader2 harus menggunakan alur pergantian visual bergantian (conditional rendering) pada posisi yang sama",
    );

    // 1.4 Pastikan kedua ikon diposisikan absolut dan pointer-events-none untuk mencegah overlap dan interupsi klik
    assert.match(
      content,
      /absolute right-2 pointer-events-none/,
      "Kedua elemen ikon harus memiliki styling 'absolute right-2 pointer-events-none' agar presisi dan tidak menutupi aksi klik select",
    );
  });

  await t.test("2. Verifikasi perilaku rendering visual dropdown dalam kondisi Idle", () => {
    // Data dummy warga perempuan usia 28 tahun (eligible status medis)
    const mockWargaPerempuan: WargaWithDerived = {
      id: 201,
      nik: "3201014506980001",
      no_kk: "3201014506980001",
      nama: "Siti Rahmawati",
      jenis_kelamin: "Perempuan",
      tanggal_lahir: new Date("1998-06-15"),
      usia: 28,
      usia_bulan: 336,
      rt_rw: "02/03",
      alamat: "Dusun Krajan RT 02 RW 03",
      domisili: "Warga Asli",
      no_hp: "081234567891",
      status_keluarga: "Istri",
      status_pernikahan: "Kawin",
      nama_pasangan: "Ahmad Fauzi",
      nama_ayah: "-",
      nama_ibu: "-",
      status_medis: "Ibu Hamil",
      sasaran_individu: "Ibu Hamil",
      status_keaktifan_warga: "Aktif",
      tanggal_meninggal: null,
      is_nik_sementara: false,
      created_at: new Date("2026-01-01"),
      updated_at: new Date("2026-01-01"),
    };

    const idleHtml = renderToString(
      React.createElement(KonfirmasiIdentitasModal, {
        isOpen: true,
        onClose: () => {},
        warga: mockWargaPerempuan,
        isProcessing: false,
      }),
    );

    // Dropdown status medis harus ada
    assert.ok(
      idleHtml.includes('id="dropdown-status-medis"'),
      "Elemen select dropdown status medis harus dirender untuk perempuan usia reproduksi",
    );

    // Dropdown memiliki class appearance-none
    assert.ok(
      idleHtml.includes("appearance-none"),
      "Select dropdown harus mengandung class appearance-none",
    );

    // Saat kondisi idle: Ikon ChevronDown (lucide-chevron-down) ADA
    assert.ok(
      idleHtml.includes("lucide-chevron-down"),
      "Saat kondisi idle/normal, ikon ChevronDown (lucide-chevron-down) harus muncul pada dropdown",
    );

    // Saat kondisi idle: Indikator loading Loader2 (animate-spin) TIDAK ADA di area dropdown
    // Catatan: Tombol Daftar Warga juga tidak loading, sehingga tidak ada animate-spin di seluruh komponen
    assert.ok(
      !idleHtml.includes("animate-spin"),
      "Saat kondisi idle/normal, indikator loading spinner (animate-spin) TIDAK boleh muncul",
    );
  });

  await t.test("3. Verifikasi proteksi usia di bawah 10 tahun tetap berfungsi", () => {
    // Data dummy warga perempuan balita usia 3 tahun
    const mockBalita: WargaWithDerived = {
      id: 202,
      nik: "3201015506230002",
      no_kk: "3201014506980001",
      nama: "Anisa Balita",
      jenis_kelamin: "Perempuan",
      tanggal_lahir: new Date("2023-06-15"),
      usia: 3,
      usia_bulan: 36,
      rt_rw: "02/03",
      alamat: "Dusun Krajan RT 02 RW 03",
      domisili: "Warga Asli",
      no_hp: "-",
      status_keluarga: "Anak",
      status_pernikahan: "Belum Kawin",
      nama_pasangan: "-",
      nama_ayah: "Ahmad Fauzi",
      nama_ibu: "Siti Rahmawati",
      status_medis: null,
      sasaran_individu: "Balita",
      status_keaktifan_warga: "Aktif",
      tanggal_meninggal: null,
      is_nik_sementara: false,
      created_at: new Date("2026-01-01"),
      updated_at: new Date("2026-01-01"),
    };

    const balitaHtml = renderToString(
      React.createElement(KonfirmasiIdentitasModal, {
        isOpen: true,
        onClose: () => {},
        warga: mockBalita,
        isProcessing: false,
      }),
    );

    // Dropdown harus dikunci/disabled
    assert.ok(
      balitaHtml.includes("cursor-not-allowed") &&
        balitaHtml.includes("pointer-events-none"),
      "Dropdown harus dikunci dengan cursor-not-allowed dan pointer-events-none untuk balita di bawah 10 tahun",
    );
    // ChevronDown tetap dirender tanpa spinner
    assert.ok(
      balitaHtml.includes("lucide-chevron-down"),
      "Ikon ChevronDown tetap tampil pada dropdown yang terkunci",
    );
    assert.ok(
      !balitaHtml.includes("animate-spin"),
      "Tidak ada spinner pada dropdown warga di bawah 10 tahun",
    );
  });

  await t.test("4. Konfirmasi kebersihan dan status database laboratorium testing (sida_mukti_test)", async () => {
    const prisma = (await import("../src/lib/prisma")).default;

    // Verifikasi koneksi ke database laboratorium pengujian
    const countWarga = await prisma.master_warga.count();
    assert.ok(
      typeof countWarga === "number",
      "Koneksi ke database laboratorium pengujian sida_mukti_test berhasil",
    );

    // Verifikasi bahwa lingkungan pengujian bersih tanpa data dummy tersisa
    const testDummyCount = await prisma.master_warga.count({
      where: {
        nama: {
          contains: "TEST_DUMMY_",
        },
      },
    });
    assert.equal(
      testDummyCount,
      0,
      "Database testing sida_mukti_test dalam kondisi bersih dan aman",
    );
  });
});

