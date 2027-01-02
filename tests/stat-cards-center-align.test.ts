/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";

import { BidanStatCards } from "../src/components/bidan/dashboard/bidan-stat-cards";
import { PendaftaranStatCards } from "../src/components/pendaftaran/pendaftaran-stat-cards";
import { KlusterDuaStatCards } from "../src/components/queue/kluster-dua-stat-cards";
import { KlusterTigaStatCards } from "../src/components/queue/kluster-tiga-stat-cards";

test("Dashboard Stat Cards - Verifikasi Rata Tengah Horizontal & Vertikal (Center & Middle Align)", async (t) => {
  await t.test("1. Dashboard Bidan: 4 Card memiliki layout rata tengah horizontal dan vertikal", () => {
    const mockStatistik = {
      totalWarga: { total: 413, k2Count: 200, k3Count: 213, k2Percent: 48, k3Percent: 52 },
      skriningWarga: {
        totalWarga: 413,
        telahSkriningCount: 8,
        belumSkriningCount: 405,
        persentaseTelahSkrining: 2,
        persentaseBelumSkrining: 98,
        semuaWargaTelahSkrining: false,
      },
      wargaSehat: { total: 5, k2Count: 3, k3Count: 2, k2Percent: 60, k3Percent: 40 },
      sasaranDirujuk: { total: 2 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(BidanStatCards, { statistik: mockStatistik as any })
    );

    // Semua article card memiliki class centering
    const articles = markup.split("<article").slice(1);
    assert.equal(articles.length, 4, "Harus terdapat 4 card statistik pada Dashboard Bidan");

    for (const article of articles) {
      assert.ok(
        article.includes("flex flex-col items-center justify-center text-center"),
        "Setiap card wajib memiliki kelas flex flex-col items-center justify-center text-center"
      );
      assert.ok(
        article.includes("mb-2.5"),
        "Kotak outline icon wajib memiliki margin-bottom proporsional (mb-2.5)"
      );
      assert.ok(
        article.includes("text-center"),
        "Teks judul dan angka wajib memiliki alignment text-center"
      );
      assert.ok(
        article.includes("justify-center"),
        "Kontainer lencana/badge status wajib menggunakan justify-center"
      );
    }
  });

  await t.test("2. Dashboard Meja Pendaftaran: 4 Card memiliki layout rata tengah horizontal dan vertikal", () => {
    const mockStatCards = {
      antreanTerakhirDialokasikan: {
        nomorAntrean: "B-001",
        kluster2: "A-001",
        kluster3: "B-001",
      },
      totalPendaftaranHariIni: { total: 2, kluster2: 1, kluster3: 1 },
      sisaAntrean: { total: 0, kluster2: 0, kluster3: 0 },
      antreanSelesai: { total: 0, kluster2: 0, kluster3: 0 },
    };

    const markup = renderToStaticMarkup(
      React.createElement(PendaftaranStatCards, { statCards: mockStatCards as any })
    );

    const articles = markup.split("<article").slice(1);
    assert.equal(articles.length, 4, "Harus terdapat 4 card statistik pada Dashboard Meja Pendaftaran");

    for (const article of articles) {
      assert.ok(
        article.includes("flex flex-col items-center justify-center text-center"),
        "Setiap card wajib memiliki kelas flex flex-col items-center justify-center text-center"
      );
      assert.ok(
        article.includes("mb-2.5"),
        "Kotak outline icon wajib memiliki margin-bottom proporsional (mb-2.5)"
      );
      assert.ok(
        article.includes("text-center"),
        "Teks judul dan angka wajib memiliki alignment text-center"
      );
      assert.ok(
        article.includes("justify-center"),
        "Kontainer lencana/badge status wajib menggunakan justify-center"
      );
    }
  });

  await t.test("3. Dashboard Meja Kluster 2: 4 Card memiliki layout rata tengah horizontal dan vertikal", () => {
    const mockStatCards = {
      totalAntrean: 1,
      sisaAntrean: 0,
      wajibDirujuk: 0,
      skriningTbcPositif: 0,
    };

    const markup = renderToStaticMarkup(
      React.createElement(KlusterDuaStatCards, { statCards: mockStatCards as any })
    );

    const articles = markup.split("<article").slice(1);
    assert.equal(articles.length, 4, "Harus terdapat 4 card statistik pada Dashboard Meja Kluster 2");

    for (const article of articles) {
      assert.ok(
        article.includes("flex flex-col items-center justify-center text-center"),
        "Setiap card wajib memiliki kelas flex flex-col items-center justify-center text-center"
      );
      assert.ok(
        article.includes("mb-2.5"),
        "Kotak outline icon wajib memiliki margin-bottom proporsional (mb-2.5)"
      );
      assert.ok(
        article.includes("text-center"),
        "Teks judul dan angka wajib memiliki alignment text-center"
      );
      assert.ok(
        article.includes("justify-center"),
        "Kontainer lencana/badge status wajib menggunakan justify-center"
      );
    }
  });

  await t.test("4. Dashboard Meja Kluster 3: 4 Card memiliki layout rata tengah horizontal dan vertikal", () => {
    const mockStatCards = {
      totalAntrean: 1,
      sisaAntrean: 0,
      wajibDirujuk: 0,
      skriningTbcPositif: 0,
    };

    const markup = renderToStaticMarkup(
      React.createElement(KlusterTigaStatCards, { statCards: mockStatCards as any })
    );

    const articles = markup.split("<article").slice(1);
    assert.equal(articles.length, 4, "Harus terdapat 4 card statistik pada Dashboard Meja Kluster 3");

    for (const article of articles) {
      assert.ok(
        article.includes("flex flex-col items-center justify-center text-center"),
        "Setiap card wajib memiliki kelas flex flex-col items-center justify-center text-center"
      );
      assert.ok(
        article.includes("mb-2.5"),
        "Kotak outline icon wajib memiliki margin-bottom proporsional (mb-2.5)"
      );
      assert.ok(
        article.includes("text-center"),
        "Teks judul dan angka wajib memiliki alignment text-center"
      );
      assert.ok(
        article.includes("justify-center"),
        "Kontainer lencana/badge status wajib menggunakan justify-center"
      );
    }
  });
});

