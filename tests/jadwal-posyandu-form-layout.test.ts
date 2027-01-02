import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { JadwalPosyanduForm } from "../src/components/bidan/layanan/jadwal-posyandu-form";
import type { JadwalPosyanduItem } from "../src/lib/validations/schema";

test("JadwalPosyanduForm - Verifikasi UI Refactoring Header Formulir Tambah & Edit", async (t) => {
  const dummyInitialData: JadwalPosyanduItem = {
    id: 10,
    hari: "Jumat",
    tanggalRaw: "2026-11-20",
    tanggalFormatted: "20 November 2026",
    jamBuka: "08:00",
    jamTutup: "11:30",
    jamOperasional: "08:00 - 11:30 WIB",
    rw: "05",
    isToday: false,
    createdAt: new Date().toISOString(),
  };

  await t.test("Mode Tambah: Header bersih tanpa tombol atas dan tanpa subjudul deskripsi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalPosyanduForm, {
        onSave: async () => {},
        onCancel: () => {},
        isSaving: false,
      })
    );

    // 1. Memastikan judul utama 'Tambah Jadwal Posyandu' ada
    assert.ok(
      markup.includes("Tambah Jadwal Posyandu"),
      "Judul 'Tambah Jadwal Posyandu' wajib ada pada formulir penambahan"
    );

    // 2. Memastikan teks deskripsi formulir tambah telah dihilangkan
    assert.ok(
      !markup.includes("Formulir penambahan 1 agenda kegiatan posyandu terpadu."),
      "Teks deskripsi formulir tambah tidak boleh dirender lagi"
    );

    // 3. Memastikan tombol 'Kembali ke Daftar' di pojok kanan atas telah dihilangkan
    assert.ok(
      !markup.includes("Kembali ke Daftar"),
      "Tombol navigasi atas 'Kembali ke Daftar' tidak boleh ada di formulir tambah"
    );

    // 4. Memastikan tata letak header proporsional (pb-4 mb-6 border-b)
    assert.ok(
      markup.includes("pb-4 mb-6 border-b"),
      "Area header wajib menggunakan styling tata letak proporsional 'pb-4 mb-6 border-b'"
    );

    // 5. Memastikan tombol aksi bawah tetap tersedia dan utuh
    assert.ok(
      markup.includes("Kembali"),
      "Tombol Kembali di bagian bawah harus tetap ada"
    );
    assert.ok(
      markup.includes("Simpan Jadwal"),
      "Tombol Simpan Jadwal di bagian bawah harus tetap ada"
    );
  });

  await t.test("Mode Edit: Header bersih tanpa tombol atas dan tanpa subjudul deskripsi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalPosyanduForm, {
        initialData: dummyInitialData,
        onSave: async () => {},
        onCancel: () => {},
        isSaving: false,
      })
    );

    // 1. Memastikan judul utama 'Edit Jadwal Posyandu' ada
    assert.ok(
      markup.includes("Edit Jadwal Posyandu"),
      "Judul 'Edit Jadwal Posyandu' wajib ada pada formulir pengeditan"
    );

    // 2. Memastikan teks deskripsi formulir edit telah dihilangkan
    assert.ok(
      !markup.includes("Perbarui agenda kegiatan posyandu untuk disinkronkan ke halaman publik."),
      "Teks deskripsi formulir edit tidak boleh dirender lagi"
    );

    // 3. Memastikan tombol 'Kembali ke Daftar' di pojok kanan atas telah dihilangkan
    assert.ok(
      !markup.includes("Kembali ke Daftar"),
      "Tombol navigasi atas 'Kembali ke Daftar' tidak boleh ada di formulir edit"
    );

    // 4. Memastikan tata letak header proporsional (pb-4 mb-6 border-b)
    assert.ok(
      markup.includes("pb-4 mb-6 border-b"),
      "Area header wajib menggunakan styling tata letak proporsional 'pb-4 mb-6 border-b'"
    );

    // 5. Memastikan tombol aksi bawah tetap tersedia dan utuh
    assert.ok(
      markup.includes("Kembali"),
      "Tombol Kembali di bagian bawah harus tetap ada"
    );
    assert.ok(
      markup.includes("Simpan Jadwal"),
      "Tombol Simpan Jadwal di bagian bawah harus tetap ada"
    );
  });
});

