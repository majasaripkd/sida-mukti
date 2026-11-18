import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { HubungiKamiSection } from "../src/components/landing/hubungi-kami-section";
import { JadwalSection } from "../src/components/landing/jadwal-section";
import { OrganogramChart } from "../src/components/landing/organogram-chart";
import { ServiceCards } from "../src/components/landing/service-cards";

test("Landing Page - Verifikasi Penghapusan Subjudul dan Tata Letak 4 Seksi", async (t) => {
  await t.test("1. Seksi 'Hubungi Kami' - Subjudul terhapus dan tata letak rapi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(HubungiKamiSection, {
        bidanKontak: {
          namaBidan: "Bidan Test",
          noHp: "08123456789",
          noHpDisplay: "0812-3456-789",
          whatsAppUrl: "https://wa.me/628123456789",
          email: "bidan@example.com",
          fotoProfil: null,
          alamat: "Alamat Test",
          rtRw: "01/02",
        },
      })
    );

    // Judul tetap ada
    assert.ok(markup.includes("Hubungi Kami"), "Judul 'Hubungi Kami' harus tetap ada");
    // Badge tetap ada
    assert.ok(markup.includes("Informasi &amp; Bantuan") || markup.includes("Informasi & Bantuan"));
    // Subjudul terhapus
    assert.ok(
      !markup.includes("Hubungi petugas kesehatan kami untuk konsultasi jadwal"),
      "Teks deskripsi 'Hubungi petugas kesehatan kami...' wajib terhapus"
    );
  });

  await t.test("2. Seksi 'Jadwal Posyandu' - Subjudul terhapus dan tata letak rapi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(JadwalSection, { jadwalList: [] })
    );

    // Judul tetap ada
    assert.ok(markup.includes("Jadwal Posyandu"), "Judul 'Jadwal Posyandu' harus tetap ada");
    // Badge tetap ada
    assert.ok(markup.includes("Agenda Pelayanan"), "Badge 'Agenda Pelayanan' harus tetap ada");
    // Subjudul terhapus
    assert.ok(
      !markup.includes("Informasi agenda operasional pemeriksaan rutin"),
      "Teks deskripsi 'Informasi agenda operasional pemeriksaan rutin...' wajib terhapus"
    );
  });

  await t.test("3. Seksi 'Tim Kesehatan Desa Majasari' - Subjudul terhapus dan tata letak rapi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(OrganogramChart, {
        kaderList: [],
        pkdGroups: [],
        fkdGroups: [],
      })
    );

    // Judul tetap ada
    assert.ok(
      markup.includes("Tim Kesehatan Desa Majasari"),
      "Judul 'Tim Kesehatan Desa Majasari' harus tetap ada"
    );
    // Badge disesuaikan menjadi Struktur Pengurus
    assert.ok(
      markup.includes("Struktur Pengurus"),
      "Badge 'Struktur Pengurus' harus ada"
    );
    // Subjudul terhapus
    assert.ok(
      !markup.includes("Sinergi pelayanan kesehatan desa melalui Poliklinik"),
      "Teks deskripsi 'Sinergi pelayanan kesehatan desa melalui Poliklinik...' wajib terhapus"
    );
  });

  await t.test("4. Seksi 'Layanan Kesehatan' - Subjudul terhapus dan tata letak rapi", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ServiceCards, { items: [] })
    );

    // Judul tetap ada
    assert.ok(markup.includes("Layanan Kesehatan"), "Judul 'Layanan Kesehatan' harus tetap ada");
    // Badge tetap ada
    assert.ok(markup.includes("Tentang Kami"), "Badge 'Tentang Kami' harus tetap ada");
    // Subjudul terhapus
    assert.ok(
      !markup.includes("Empat fokus utama pelayanan kesehatan terpadu"),
      "Teks deskripsi 'Empat fokus utama pelayanan kesehatan terpadu...' wajib terhapus"
    );
  });
});

