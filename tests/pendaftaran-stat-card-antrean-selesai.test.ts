/* eslint-disable @typescript-eslint/no-explicit-any */
// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { PendaftaranStatCards } from "../src/components/pendaftaran/pendaftaran-stat-cards";
import { verifyDatabaseSafety, TEST_DATABASE_NAME } from "./safety-sensor";

test("Dashboard Meja Pendaftaran — Card Antrean Selesai UI & Alignment Test", async (t) => {
  // ─── Test 1: Verifikasi UI Card Antrean Selesai Saat Kosong (0) ───
  await t.test("1. Saat antrean selesai 0: teks 'Belum ada antrean selesai' dan pemisah bullet • TIDAK muncul", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 2, kluster2: 0, kluster3: 2 },
      sisaAntrean: { total: 2, kluster2: 0, kluster3: 2 },
      antreanSelesai: { total: 0, kluster2: 0, kluster3: 0 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    // Ambil bagian card antrean selesai
    const selesaiCardStart = markup.indexOf('id="stat-card-antrean-selesai"');
    assert.ok(selesaiCardStart !== -1, "Card Antrean Selesai harus ditemukan");
    const selesaiCardMarkup = markup.substring(selesaiCardStart);

    // Verifikasi badge Selesai ada
    assert.ok(selesaiCardMarkup.includes("Selesai"), "Badge 'Selesai' harus tetap ada");

    // Verifikasi teks 'Belum ada antrean selesai' TIDAK ADA
    assert.ok(
      !selesaiCardMarkup.includes("Belum ada antrean selesai"),
      "Teks 'Belum ada antrean selesai' TIDAK BOLEH muncul pada card Antrean Selesai"
    );

    // Verifikasi bullet '•' TIDAK ADA di card Antrean Selesai saat total 0
    assert.ok(
      !selesaiCardMarkup.includes("•"),
      "Tanda pemisah bullet • TIDAK BOLEH muncul menggantung saat antrean selesai 0"
    );

    // Verifikasi nilai 0 ditampilkan
    assert.ok(
      selesaiCardMarkup.includes('id="value-antrean-selesai"'),
      "Element id value-antrean-selesai harus ada"
    );
    assert.ok(
      selesaiCardMarkup.includes(">0<"),
      "Nilai antrean selesai 0 harus ditampilkan"
    );

    // Verifikasi tata letak center & middle align
    assert.ok(
      selesaiCardMarkup.includes("flex flex-col items-center justify-center text-center"),
      "Card Antrean Selesai harus memiliki layout center dan middle align"
    );
  });

  // ─── Test 2: Verifikasi UI Card Antrean Selesai Saat Ada Antrean Selesai (> 0) ───
  await t.test("2. Saat antrean selesai > 0: badge Selesai, tanda bullet •, dan rincian kluster tampil rapi", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 5, kluster2: 2, kluster3: 3 },
      sisaAntrean: { total: 1, kluster2: 1, kluster3: 0 },
      antreanSelesai: { total: 4, kluster2: 1, kluster3: 3 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    const selesaiCardStart = markup.indexOf('id="stat-card-antrean-selesai"');
    const selesaiCardMarkup = markup.substring(selesaiCardStart);

    // Verifikasi badge Selesai ada
    assert.ok(selesaiCardMarkup.includes("Selesai"), "Badge 'Selesai' harus ada");

    // Verifikasi bullet • ada sebagai pemisah rincian
    assert.ok(selesaiCardMarkup.includes("•"), "Tanda pemisah bullet • harus muncul saat ada antrean selesai");

    // Verifikasi rincian kluster muncul
    assert.ok(
      selesaiCardMarkup.includes("1 K2, 3 K3"),
      "Rincian kluster '1 K2, 3 K3' harus tampil"
    );

    // Verifikasi teks 'Belum ada antrean selesai' TIDAK ADA
    assert.ok(
      !selesaiCardMarkup.includes("Belum ada antrean selesai"),
      "Teks 'Belum ada antrean selesai' tidak boleh ada saat antrean selesai > 0"
    );
  });

  // ─── Test 3: Keamanan Card Lainnya ───
  await t.test("3. Card lainnya (Antrean Terakhir, Total Pendaftaran, Sisa Antrean) tidak terpengaruh", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 2, kluster2: 0, kluster3: 2 },
      sisaAntrean: { total: 0, kluster2: 0, kluster3: 0 },
      antreanSelesai: { total: 0, kluster2: 0, kluster3: 0 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    assert.ok(markup.includes("Antrean Terakhir"), "Card Antrean Terakhir harus tetap ada");
    assert.ok(markup.includes("Total Pendaftaran"), "Card Total Pendaftaran harus tetap ada");
    assert.ok(markup.includes("Sisa Antrean"), "Card Sisa Antrean harus tetap ada");
    assert.ok(markup.includes("Menunggu"), "Badge Menunggu harus tetap ada pada Sisa Antrean");
  });

  // ─── Test 4: Verifikasi Keamanan Database Laboratorium sida_mukti_test ───
  await t.test("4. Verifikasi koneksi eksklusif sida_mukti_test dan snapshot database", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
    );

    const { getQueueDashboardSynchronizationSnapshot } = await import(
      "../src/server/queue"
    );

    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot.statCards, "Snapshot statCards harus valid");
    assert.ok(typeof snapshot.statCards.antreanSelesai.total === "number");

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: snapshot.statCards })
    );

    const selesaiCardStart = markup.indexOf('id="stat-card-antrean-selesai"');
    const selesaiCardMarkup = markup.substring(selesaiCardStart);

    if (snapshot.statCards.antreanSelesai.total === 0) {
      assert.ok(!selesaiCardMarkup.includes("Belum ada antrean selesai"));
      assert.ok(!selesaiCardMarkup.includes("•"));
    } else {
      assert.ok(selesaiCardMarkup.includes("Selesai"));
    }
  });
});

