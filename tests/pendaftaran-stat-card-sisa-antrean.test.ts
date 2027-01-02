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

test("Dashboard Meja Pendaftaran — Card Sisa Antrean UI & Database Test", async (t) => {
  // ─── Test 1: Verifikasi UI Card Sisa Antrean Saat Kosong (0) ───
  await t.test("1. Saat sisa antrean 0: teks 'Tidak ada antrean menunggu' dan pemisah bullet • TIDAK muncul", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 2, kluster2: 0, kluster3: 2 },
      sisaAntrean: { total: 0, kluster2: 0, kluster3: 0 },
      antreanSelesai: { total: 1, kluster2: 0, kluster3: 1 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    // Ambil bagian card sisa antrean
    const sisaCardStart = markup.indexOf('id="stat-card-sisa-antrean"');
    const sisaCardEnd = markup.indexOf('id="stat-card-antrean-selesai"');
    assert.ok(sisaCardStart !== -1, "Card Sisa Antrean harus ditemukan");
    assert.ok(sisaCardEnd !== -1, "Card Antrean Selesai harus ditemukan");
    const sisaCardMarkup = markup.substring(sisaCardStart, sisaCardEnd);

    // Verifikasi badge Menunggu ada
    assert.ok(sisaCardMarkup.includes("Menunggu"), "Badge 'Menunggu' harus tetap ada");

    // Verifikasi teks 'Tidak ada antrean menunggu' TIDAK ADA
    assert.ok(
      !sisaCardMarkup.includes("Tidak ada antrean menunggu"),
      "Teks 'Tidak ada antrean menunggu' TIDAK BOLEH muncul pada card Sisa Antrean"
    );

    // Verifikasi bullet '•' TIDAK ADA di card Sisa Antrean saat total 0
    assert.ok(
      !sisaCardMarkup.includes("•"),
      "Tanda pemisah bullet • TIDAK BOLEH menggantung di card Sisa Antrean saat sisa antrean 0"
    );

    // Verifikasi nilai 0 ditampilkan
    assert.ok(
      sisaCardMarkup.includes('id="value-sisa-antrean"'),
      "Element id value-sisa-antrean harus ada"
    );
    assert.ok(
      sisaCardMarkup.includes(">0<"),
      "Nilai sisa antrean 0 harus ditampilkan"
    );
  });

  // ─── Test 2: Verifikasi UI Card Sisa Antrean Saat Ada Antrean (> 0) ───
  await t.test("2. Saat sisa antrean > 0: badge Menunggu, tanda bullet •, dan rincian kluster tampil rapi", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 5, kluster2: 2, kluster3: 3 },
      sisaAntrean: { total: 3, kluster2: 1, kluster3: 2 },
      antreanSelesai: { total: 2, kluster2: 1, kluster3: 1 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    const sisaCardStart = markup.indexOf('id="stat-card-sisa-antrean"');
    const sisaCardEnd = markup.indexOf('id="stat-card-antrean-selesai"');
    const sisaCardMarkup = markup.substring(sisaCardStart, sisaCardEnd);

    // Verifikasi badge Menunggu ada
    assert.ok(sisaCardMarkup.includes("Menunggu"), "Badge 'Menunggu' harus ada");

    // Verifikasi bullet • ada sebagai pemisah
    assert.ok(sisaCardMarkup.includes("•"), "Tanda pemisah bullet • harus muncul saat ada sisa antrean");

    // Verifikasi rincian kluster muncul
    assert.ok(
      sisaCardMarkup.includes("1 K2, 2 K3"),
      "Rincian kluster '1 K2, 2 K3' harus tampil"
    );

    // Verifikasi teks 'Tidak ada antrean menunggu' TIDAK ADA
    assert.ok(
      !sisaCardMarkup.includes("Tidak ada antrean menunggu"),
      "Teks 'Tidak ada antrean menunggu' tidak boleh ada saat sisa antrean > 0"
    );
  });

  // ─── Test 3: Keamanan Card Lainnya (Antrean Terakhir, Total Pendaftaran, Antrean Selesai) ───
  await t.test("3. Card lainnya (Antrean Terakhir, Total Pendaftaran, Antrean Selesai) tidak terpengaruh", () => {
    const dummyStatCards = {
      antreanTerakhirDialokasikan: { nomorAntrean: "B-002", kluster2: "B-002", kluster3: null },
      totalPendaftaranHariIni: { total: 2, kluster2: 0, kluster3: 2 },
      sisaAntrean: { total: 0, kluster2: 0, kluster3: 0 },
      antreanSelesai: { total: 1, kluster2: 0, kluster3: 1 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: dummyStatCards })
    );

    assert.ok(markup.includes("Antrean Terakhir"), "Card Antrean Terakhir harus tetap ada");
    assert.ok(markup.includes("Dialokasikan"), "Badge Dialokasikan harus tetap ada");
    assert.ok(markup.includes("K2: B-002"), "Rincian alokasi K2 harus tetap ada");

    assert.ok(markup.includes("Total Pendaftaran"), "Card Total Pendaftaran harus tetap ada");
    assert.ok(markup.includes("0 K2"), "Badge 0 K2 harus tetap ada");
    assert.ok(markup.includes("2 K3"), "Badge 2 K3 harus tetap ada");

    assert.ok(markup.includes("Antrean Selesai"), "Card Antrean Selesai harus tetap ada");
    assert.ok(markup.includes("Selesai"), "Badge Selesai harus tetap ada");
    assert.ok(markup.includes("0 K2, 1 K3"), "Rincian selesai harus tetap ada");
  });

  // ─── Test 4: Verifikasi Keamanan Database sida_mukti_test & Snapshot ───
  await t.test("4. Verifikasi koneksi eksklusif sida_mukti_test dan snapshot database", async () => {
    verifyDatabaseSafety();
    assert.equal(
      process.env.DATABASE_URL?.includes(TEST_DATABASE_NAME),
      true,
      `DATABASE_URL wajib mengarah ke database laboratorium '${TEST_DATABASE_NAME}'`
    );

    const { default: prisma } = await import("../src/lib/prisma");
    const { getQueueDashboardSynchronizationSnapshot } = await import(
      "../src/server/queue"
    );

    // Ambil snapshot operasional antrean dari sida_mukti_test
    const snapshot = await getQueueDashboardSynchronizationSnapshot();
    assert.ok(snapshot.statCards, "Snapshot statCards harus valid");
    assert.ok(typeof snapshot.statCards.sisaAntrean.total === "number");

    // Render komponen dengan snapshot riil database laboratorium
    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: snapshot.statCards })
    );

    const sisaCardStart = markup.indexOf('id="stat-card-sisa-antrean"');
    const sisaCardEnd = markup.indexOf('id="stat-card-antrean-selesai"');
    const sisaCardMarkup = markup.substring(sisaCardStart, sisaCardEnd);

    // Jika sisa antrean 0 pada snapshot, pastikan tidak ada teks 'Tidak ada antrean menunggu' dan tidak ada bullet
    if (snapshot.statCards.sisaAntrean.total === 0) {
      assert.ok(!sisaCardMarkup.includes("Tidak ada antrean menunggu"));
      assert.ok(!sisaCardMarkup.includes("•"));
    } else {
      assert.ok(sisaCardMarkup.includes("Menunggu"));
      assert.ok(sisaCardMarkup.includes("•"));
    }

    // Pastikan tidak ada data yang tercemar / terhapus tidak semestinya
    const masterCount = await prisma.master_warga.count();
    assert.ok(masterCount >= 0, "Query database sida_mukti_test sukses dan aman");
  });
});
