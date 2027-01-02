/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { PendaftaranOperationalCards } from "../src/components/pendaftaran/pendaftaran-operational-cards";
import { KartuRincianAntrean } from "../src/components/pendaftaran/kartu-rincian-antrean";
import type { KlusterOperationalSummary, QueueCategorySnapshot } from "../src/types/queue";

function makeOperational(overrides: Partial<KlusterOperationalSummary> = {}): KlusterOperationalSummary {
  return {
    sesiAktif: null,
    pratinjauMenunggu: null,
    distribusiStatus: {
      menunggu: 0,
      dipanggilAtauDiperiksa: 0,
      selesai: 0,
      dilewati: 0,
    },
    waktuLayanan: {
      rataRataTungguMenit: null,
      jumlahSampelTunggu: 0,
      rataRataDurasiSkriningMenit: null,
      jumlahSampelDurasi: 0,
    },
    daftarTindakLanjut: [],
    totalTindakLanjut: 0,
    totalRujukManual: 0,
    totalRujukOtomatis: 0,
    totalTbcPositif: 0,
    sebaranRwHariIni: [],
    ...overrides,
  };
}

test("Pendaftaran Operational Cards & Antrean Berikutnya — Render & Privacy Test Suite", async (t) => {
  await t.test("1. Zero-state PendaftaranOperationalCards menampilkan placeholder aman tanpa NaN atau 0 menyesatkan", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: makeOperational(),
        kluster3Operational: makeOperational(),
        isAudioMasterEnabled: false,
      })
    );

    assert.ok(markup.includes("Status Alur Antrean Tambahan"));
    assert.ok(markup.includes("Rata-rata Waktu Tunggu &amp; Layanan"));
    assert.ok(markup.includes("Sebaran Kunjungan per RW Hari Ini"));
    assert.ok(markup.includes("Status Audio &amp; Pintasan Operasional"));
    assert.ok(markup.includes("Belum ada sampel"));
    assert.ok(markup.includes("Belum ada kunjungan hari ini"));
    assert.ok(markup.includes("Nonaktif"));
    assert.ok(markup.includes("—"));
    assert.ok(!markup.includes("NaN"));
    assert.ok(!markup.includes("Infinity"));
    assert.ok(!markup.includes("0 mnt"), "Tidak boleh menampilkan 0 mnt saat belum ada sampel");

    // Verifikasi pintasan navigasi
    assert.ok(markup.includes('href="/meja-pendaftaran/riwayat-pendaftaran/antrean-dilewati"'));
    assert.ok(markup.includes('href="/meja-pendaftaran/operasional/audio"'));
    assert.ok(markup.includes('href="/meja-pendaftaran/operasional/layar-publik"'));
    assert.ok(markup.includes('href="/meja-pendaftaran/operasional/printer"'));
  });

  await t.test("2. Populated state menggabungkan K2 + K3 per RW, menampilkan menit koma, dan status audio Aktif", () => {
    const k2 = makeOperational({
      distribusiStatus: {
        menunggu: 3,
        dipanggilAtauDiperiksa: 1,
        selesai: 5,
        dilewati: 2,
      },
      waktuLayanan: {
        rataRataTungguMenit: 12.4,
        jumlahSampelTunggu: 6,
        rataRataDurasiSkriningMenit: 8.5,
        jumlahSampelDurasi: 5,
      },
      sebaranRwHariIni: [
        { rw: "RW 02", total: 4 },
        { rw: "RW 01", total: 2 },
      ],
    });

    const k3 = makeOperational({
      distribusiStatus: {
        menunggu: 1,
        dipanggilAtauDiperiksa: 2,
        selesai: 4,
        dilewati: 1,
      },
      waktuLayanan: {
        rataRataTungguMenit: 7,
        jumlahSampelTunggu: 4,
        rataRataDurasiSkriningMenit: null,
        jumlahSampelDurasi: 0,
      },
      sebaranRwHariIni: [
        { rw: "RW 01", total: 3 },
        { rw: "RW 03", total: 1 },
      ],
    });

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: k2,
        kluster3Operational: k3,
        isAudioMasterEnabled: true,
      })
    );

    assert.ok(markup.includes("1 K2"));
    assert.ok(markup.includes("2 K3"));
    assert.ok(markup.includes("2 K2"));
    assert.ok(markup.includes("1 K3"));
    assert.ok(markup.includes("12,4 mnt"));
    assert.ok(markup.includes("8,5 mnt"));
    assert.ok(markup.includes("7 mnt"));
    assert.ok(markup.includes("Belum ada sampel"));
    assert.ok(markup.includes("Aktif"));

    // Pastikan urutan RW 01 < RW 02 < RW 03 dan RW 01 tergabung (2 K2 • 3 K3)
    const idxRw1 = markup.indexOf("RW 01");
    const idxRw2 = markup.indexOf("RW 02");
    const idxRw3 = markup.indexOf("RW 03");
    assert.ok(idxRw1 > -1 && idxRw2 > -1 && idxRw3 > -1);
    assert.ok(idxRw1 < idxRw2 && idxRw2 < idxRw3, "RW wajib terurut menaik");
    assert.ok(markup.includes("2 K2 • 3 K3"));

    // Pastikan tidak mengklaim printer Bluetooth terhubung dari server
    assert.ok(markup.includes("lokal pada browser"));
  });

  await t.test("3. Aturan privasi: tidak membocorkan metrik klinis sensitif atau nama warga di Meja Pendaftaran", () => {
    const sensitiveK2 = makeOperational({
      sesiAktif: {
        queueId: "q-sens-1",
        nomorAntrean: "A-001",
        namaWarga: "RAHASIA_PASIEN_KLINIS_K2",
        sasaranIndividu: "Ibu Hamil",
        status: "SEDANG_DIPERIKSA",
        waktuDipanggil: new Date().toISOString(),
      },
      pratinjauMenunggu: {
        queueId: "q-wait-1",
        nomorAntrean: "A-002",
        namaWarga: "RAHASIA_ANTRIAN_BERIKUTNYA_K2",
        sasaranIndividu: "Balita",
        waktuDaftar: new Date().toISOString(),
      },
      totalTbcPositif: 9,
      totalRujukManual: 7,
      totalRujukOtomatis: 11,
      totalTindakLanjut: 15,
      daftarTindakLanjut: [
        {
          wargaId: 123,
          nomorAntrean: "A-001",
          namaWarga: "RAHASIA_TINDAK_LANJUT",
          sasaranIndividu: "Ibu Hamil",
          rujukManual: true,
          rujukOtomatis: true,
          tbcPositif: true,
          sumberRujukan: "KEDUANYA",
          formTerkait: ["Form Ibu Hamil"],
        },
      ],
    });

    const cardsMarkup = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: sensitiveK2,
        kluster3Operational: makeOperational(),
        isAudioMasterEnabled: true,
      })
    );

    const forbiddenTerms = [
      "TBC",
      "tbc",
      "Wajib Rujuk",
      "Rujuk Manual",
      "Rujuk Otomatis",
      "RAHASIA_PASIEN_KLINIS_K2",
      "RAHASIA_ANTRIAN_BERIKUTNYA_K2",
      "RAHASIA_TINDAK_LANJUT",
      "Form Ibu Hamil",
    ];
    for (const term of forbiddenTerms) {
      assert.ok(!cardsMarkup.includes(term), `PendaftaranOperationalCards dilarang menampilkan: ${term}`);
    }

    const categories: QueueCategorySnapshot[] = [
      {
        category: "KLUSTER_2",
        activeQueueNumber: 1,
        formattedActiveQueueNumber: "A-001",
        totalQueue: 5,
        waitingQueue: 2,
      },
      {
        category: "KLUSTER_3",
        activeQueueNumber: null,
        formattedActiveQueueNumber: null,
        totalQueue: 0,
        waitingQueue: 0,
      },
    ];

    const detailMarkup = renderToStaticMarkup(
      React.createElement(KartuRincianAntrean, {
        categories,
        kluster2Operational: sensitiveK2,
        kluster3Operational: makeOperational(),
      })
    );

    assert.ok(detailMarkup.includes("Antrean Berikutnya"));
    assert.ok(detailMarkup.includes("A-002"));
    assert.ok(detailMarkup.includes("—"));
    for (const term of forbiddenTerms) {
      assert.ok(!detailMarkup.includes(term), `KartuRincianAntrean dilarang menampilkan: ${term}`);
    }
  });

  await t.test("4. Backward-compatibility KartuRincianAntrean tanpa props operational", () => {
    const markup = renderToStaticMarkup(
      React.createElement(KartuRincianAntrean, {
        categories: [],
      })
    );

    assert.ok(markup.includes("Antrean Berikutnya"));
    assert.ok(markup.includes("Belum ada antrean menunggu"));
    assert.ok(markup.includes("—"));
  });

  await t.test("5. Kombinasi status Audio 1 (isTvAudioEnabled) & master pada badge kartu audio", () => {
    // Master ON, Audio 1 ON -> Aktif
    const markupTvOn = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: makeOperational(),
        kluster3Operational: makeOperational(),
        isAudioMasterEnabled: true,
        isTvAudioEnabled: true,
      })
    );
    assert.ok(markupTvOn.includes(">Aktif<"));
    assert.ok(markupTvOn.includes("Audio 1 (Layar Publik) aktif"));

    // Master ON, Audio 1 OFF (Audio 2 belum aktif / sebelum mount SSR) -> Nonaktif
    const markupTvOff = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: makeOperational(),
        kluster3Operational: makeOperational(),
        isAudioMasterEnabled: true,
        isTvAudioEnabled: false,
      })
    );
    assert.ok(markupTvOff.includes(">Nonaktif<"));
    assert.ok(markupTvOff.includes("Audio 1 &amp; Audio 2 sedang nonaktif"));

    // Master OFF, Audio 1 ON -> Nonaktif
    const markupMasterOff = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: makeOperational(),
        kluster3Operational: makeOperational(),
        isAudioMasterEnabled: false,
        isTvAudioEnabled: true,
      })
    );
    assert.ok(markupMasterOff.includes(">Nonaktif<"));

    // Fallback tanpa props audio sama sekali -> Memuat
    const markupLoading = renderToStaticMarkup(
      React.createElement(PendaftaranOperationalCards, {
        kluster2Operational: makeOperational(),
        kluster3Operational: makeOperational(),
      })
    );
    assert.ok(markupLoading.includes(">Memuat<"));
  });
});
