import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { JadwalPosyanduCard } from "../src/components/bidan/layanan/jadwal-posyandu-card";
import type { JadwalPosyanduItem } from "../src/lib/validations/schema";

test("JadwalPosyanduCard - Penghapusan Teks PKD Sida Mukti dan Preservasi Posisi Tombol Aksi", async (t) => {
  const dummyJadwal: JadwalPosyanduItem = {
    id: 99,
    hari: "Sabtu",
    tanggalRaw: "2026-12-12",
    tanggalFormatted: "12 Desember 2026",
    jamBuka: "08:00",
    jamTutup: "11:30",
    jamOperasional: "08:00 - 11:30 WIB",
    rw: "01",
    isToday: false,
    createdAt: new Date().toISOString(),
  };

  await t.test("Teks 'PKD Sida Mukti' tidak lagi dirender pada kartu", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalPosyanduCard, {
        jadwal: dummyJadwal,
        onEdit: () => {},
        onDelete: () => {},
      })
    );

    assert.ok(
      !markup.includes("PKD Sida Mukti"),
      "Teks 'PKD Sida Mukti' seharusnya tidak ada di dalam kartu Jadwal Posyandu"
    );
  });

  await t.test("Footer kartu menggunakan justify-end dan tetap merender tombol aksi Edit & Hapus", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalPosyanduCard, {
        jadwal: dummyJadwal,
        onEdit: () => {},
        onDelete: () => {},
      })
    );

    // Memastikan perataan footer tombol aksi menggunakan justify-end
    assert.ok(
      markup.includes("border-border/40 flex items-center justify-end"),
      "Footer kartu wajib menggunakan kelas perataan 'justify-end' agar tombol aksi tetap di pojok kanan bawah"
    );

    // Memastikan tombol aksi Edit dan Hapus tetap hadir
    assert.ok(markup.includes("Edit Jadwal"), "Tombol Edit Jadwal harus tetap ada");
    assert.ok(markup.includes("Hapus Jadwal"), "Tombol Hapus Jadwal harus tetap ada");
  });
});
