/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { KlusterDuaStatCards } from "../src/components/queue/kluster-dua-stat-cards";
import { KlusterTigaStatCards } from "../src/components/queue/kluster-tiga-stat-cards";

test("Dashboard Stat Cards - Verifikasi Badge TBC 'Risiko TBC' dan Layout Sejajar Satu Baris", async (t) => {
  const dummyStatCardsK2 = {
    totalAntrean: 4,
    sisaAntrean: 1,
    wajibDirujuk: 0,
    skriningTbcPositif: 0,
  };

  const dummyStatCardsK3 = {
    totalAntrean: 2,
    sisaAntrean: 2,
    wajibDirujuk: 0,
    skriningTbcPositif: 0,
  };

  await t.test("Meja Kluster 2: Badge TBC menampilkan 'Risiko TBC' dan bukan 'Gejala / Risiko TBC'", () => {
    const markup = renderToStaticMarkup(
      React.createElement(KlusterDuaStatCards, { statCards: dummyStatCardsK2 })
    );

    assert.ok(
      markup.includes("Risiko TBC"),
      "Badge pada card SKRINING TBC POSITIF Kluster 2 harus menampilkan 'Risiko TBC'"
    );
    assert.ok(
      !markup.includes("Gejala / Risiko TBC"),
      "Teks 'Gejala / Risiko TBC' tidak boleh ada lagi pada Kluster 2"
    );
    assert.ok(
      markup.includes("Terdeteksi"),
      "Teks pendamping 'Terdeteksi' harus tetap ada"
    );
    assert.ok(
      markup.includes("Wajib Rujuk"),
      "Judul kartu 'Wajib Rujuk' harus hadir pada Kluster 2"
    );
    assert.ok(
      markup.includes("TBC Positif"),
      "Judul kartu 'TBC Positif' harus hadir pada Kluster 2"
    );
  });

  await t.test("Meja Kluster 3: Badge TBC menampilkan 'Risiko TBC' dan bukan 'Gejala / Risiko TBC'", () => {
    const markup = renderToStaticMarkup(
      React.createElement(KlusterTigaStatCards, { statCards: dummyStatCardsK3 })
    );

    assert.ok(
      markup.includes("Risiko TBC"),
      "Badge pada card SKRINING TBC POSITIF Kluster 3 harus menampilkan 'Risiko TBC'"
    );
    assert.ok(
      !markup.includes("Gejala / Risiko TBC"),
      "Teks 'Gejala / Risiko TBC' tidak boleh ada lagi pada Kluster 3"
    );
    assert.ok(
      markup.includes("Terdeteksi"),
      "Teks pendamping 'Terdeteksi' harus tetap ada"
    );
    assert.ok(
      markup.includes("Wajib Rujuk"),
      "Judul kartu 'Wajib Rujuk' harus hadir pada Kluster 3"
    );
    assert.ok(
      markup.includes("TBC Positif"),
      "Judul kartu 'TBC Positif' harus hadir pada Kluster 3"
    );
  });
});
