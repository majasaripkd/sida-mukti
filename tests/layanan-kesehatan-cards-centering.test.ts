/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { ServiceCards } from "../src/components/landing/service-cards";
import type { layanan_kesehatan } from "@prisma/client";

test("ServiceCards - Verifikasi Tata Letak Center-Aligned dan Spasi Vertikal Kartu Layanan Kesehatan", async (t) => {
  const dummyServices: layanan_kesehatan[] = [
    {
      id: 1,
      kategori_layanan: "KESEHATAN_IBU_DAN_ANAK",
      judul_layanan: "Kesehatan Ibu & Anak",
      deskripsi_layanan: "Pelayanan pemeriksaan kesehatan ibu hamil dan anak balita.",
      urutan_tampil: 1,
      label_fokus: null,
      ikon_key: null,
      updated_at: new Date(),
    },
    {
      id: 2,
      kategori_layanan: "LAYANAN_IMUNISASI_DASAR",
      judul_layanan: "Kesehatan Usia Sekolah & Remaja",
      deskripsi_layanan: "Pemberian tablet tambah darah dan skrining gizi bagi remaja.",
      urutan_tampil: 2,
      label_fokus: null,
      ikon_key: null,
      updated_at: new Date(),
    },
    {
      id: 3,
      kategori_layanan: "SKRINING_KESEHATAN_USIA_PRODUKTIF",
      judul_layanan: "Skrining Usia Produktif",
      deskripsi_layanan: "Pemeriksaan kesehatan berkala dan deteksi dini penyakit tidak menular.",
      urutan_tampil: 3,
      label_fokus: null,
      ikon_key: null,
      updated_at: new Date(),
    },
    {
      id: 4,
      kategori_layanan: "KESEHATAN_LANSIA",
      judul_layanan: "Kesehatan Lansia",
      deskripsi_layanan: "Layanan pemantauan kesehatan dan skrining bagi warga lanjut usia.",
      urutan_tampil: 4,
      label_fokus: null,
      ikon_key: null,
      updated_at: new Date(),
    },
  ];

  const markup = renderToStaticMarkup(
    React.createElement(ServiceCards, { items: dummyServices })
  );

  await t.test("1. Posisi wadah/kotak ikon berada di tengah (items-center dan mx-auto)", () => {
    assert.ok(
      markup.includes("items-center text-center"),
      "Container card harus memiliki kelas items-center dan text-center"
    );
    assert.ok(
      markup.includes("mx-auto flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-2xl"),
      "Wadah ikon harus memiliki mx-auto untuk memastikan letak di tengah secara horizontal"
    );
  });

  await t.test("2. Seluruh teks (label kategori, judul, dan deskripsi) dibuat rata tengah", () => {
    // Label kategori
    assert.ok(
      markup.includes("text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-emerald-700/90 mb-1.5 sm:mb-2 block w-full text-center"),
      "Label kategori harus memiliki w-full dan text-center"
    );
    // Judul
    assert.ok(
      markup.includes("text-base sm:text-lg font-bold text-gray-900 mb-2 sm:mb-2.5 tracking-tight group-hover:text-primary transition-colors duration-200 w-full text-center"),
      "Judul harus memiliki w-full dan text-center"
    );
    // Deskripsi
    assert.ok(
      markup.includes("text-xs sm:text-sm text-gray-600 leading-relaxed break-words whitespace-normal w-full text-center flex-1"),
      "Deskripsi harus memiliki w-full dan text-center"
    );
  });

  await t.test("3. Konten 4 layanan kesehatan canonical tampil lengkap tanpa tombol geser", () => {
    assert.ok(markup.includes("Kesehatan Ibu &amp; Anak") || markup.includes("Kesehatan Ibu & Anak"));
    assert.ok(markup.includes("Kesehatan Usia Sekolah &amp; Remaja") || markup.includes("Kesehatan Usia Sekolah & Remaja"));
    assert.ok(markup.includes("Skrining Usia Produktif"));
    assert.ok(markup.includes("Kesehatan Lansia"));
    assert.ok(!markup.includes("layanan-carousel-prev"));
    assert.ok(!markup.includes("layanan-carousel-next"));
  });

  await t.test("4. Adaptasi jumlah 0 (Opsi A), 2 card terpusat, dan > 4 card carousel", () => {
    const emptyMarkup = renderToStaticMarkup(React.createElement(ServiceCards, { items: [] }));
    assert.equal(emptyMarkup, "");

    const twoCardMarkup = renderToStaticMarkup(
      React.createElement(ServiceCards, { items: dummyServices.slice(0, 2) })
    );
    assert.ok(twoCardMarkup.includes("justify-center"));
    assert.ok(!twoCardMarkup.includes("layanan-carousel-next"));

    const fiveServices: layanan_kesehatan[] = [
      ...dummyServices,
      {
        id: 5,
        kategori_layanan: null,
        judul_layanan: "Konseling Gizi",
        deskripsi_layanan: "Konsultasi gizi balita dan ibu hamil.",
        urutan_tampil: 5,
        label_fokus: "Gizi",
        ikon_key: "gizi",
        updated_at: new Date(),
      },
    ];
    const carouselMarkup = renderToStaticMarkup(
      React.createElement(ServiceCards, { items: fiveServices })
    );
    assert.ok(carouselMarkup.includes("layanan-carousel-prev"));
    assert.ok(carouselMarkup.includes("layanan-carousel-next"));
    assert.ok(carouselMarkup.includes("Konseling Gizi"));
    assert.ok(carouselMarkup.includes("Gizi"));
  });
});
