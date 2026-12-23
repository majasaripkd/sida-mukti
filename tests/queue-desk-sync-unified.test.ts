/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as any).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { QueueDeskPanel } from "../src/components/queue/queue-desk-panel";

test("Queue Desk Panel & Dashboard Unified Sync Test Suite", async (t) => {
  await t.test("1. QueueDeskPanel renders clean header without 'Muat Ulang' button or dead space", () => {
    const mockRouter: any = {
      back: () => {},
      forward: () => {},
      refresh: () => {},
      push: () => {},
      replace: () => {},
      prefetch: () => {},
    };

    const markup = renderToStaticMarkup(
      React.createElement(
        AppRouterContext.Provider,
        { value: mockRouter },
        React.createElement(QueueDeskPanel, {
          category: "KLUSTER_2",
          syncVersion: "test-ver-1",
          manualSyncTrigger: 0,
        })
      )
    );

    // 1. Tombol 'Muat Ulang' tidak ada
    assert.ok(!markup.includes("Muat Ulang"), "Tombol teks 'Muat Ulang' tidak boleh muncul di kartu Antrean Hari Ini");
    assert.ok(!markup.includes("RotateCw"), "Icon RotateCw tidak boleh ada di markup");

    // 2. Judul tertata rapi tanpa subjudul deskripsi
    assert.ok(markup.includes("Antrean Hari Ini"), "Judul 'Antrean Hari Ini' wajib tampil");
    assert.ok(
      !markup.includes("Daftar antrean warga terdaftar untuk pelayanan meja ini hari ini."),
      "Subjudul teks deskripsi antrean wajib dihilangkan agar tata letak rapi dan proporsional"
    );

    // 3. Container header menggunakan div border-b tanpa flex justify-between
    assert.ok(
      markup.includes('class="border-b border-border/60 pb-3"'),
      "Header Antrean Hari Ini wajib menggunakan wrapper border-b border-border/60 pb-3 tanpa flex justify-between"
    );
    assert.ok(
      !markup.includes("flex flex-wrap items-center justify-between gap-3 border-b border-border/60 pb-3"),
      "Container fleksibel lama dengan pemisahan kanan-kiri harus sudah digantikan"
    );
  });

  await t.test("2. Source code verification: QueueDeskPanel clean imports and manualSyncTrigger implementation", () => {
    const deskCode = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/queue-desk-panel.tsx"),
      "utf-8"
    );

    // RotateCw tidak diimpor
    assert.ok(!deskCode.includes("RotateCw"), "RotateCw wajib dihapus dari queue-desk-panel.tsx");

    // Prop manualSyncTrigger ada dalam definisi fungsi dan tipe
    assert.ok(
      deskCode.includes("manualSyncTrigger?: number"),
      "QueueDeskPanel wajib mendefinisikan prop manualSyncTrigger?: number"
    );
    assert.ok(
      deskCode.includes("manualSyncTrigger,"),
      "QueueDeskPanel wajib menerima prop manualSyncTrigger"
    );

    // Efek sinkronisasi manual saat manualSyncTrigger > 0
    assert.ok(
      deskCode.includes("manualSyncTrigger !== undefined && manualSyncTrigger > 0"),
      "QueueDeskPanel wajib memiliki useEffect yang mendeteksi manualSyncTrigger > 0"
    );
    assert.ok(
      deskCode.includes("void refresh()"),
      "QueueDeskPanel memanggil void refresh() saat sinkronisasi manual dipicu"
    );
  });

  await t.test("3. Source code verification: Kluster 2 & Kluster 3 unified refresh handler and prop forwarding", () => {
    const k2Code = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/kluster-dua-dashboard-sync.tsx"),
      "utf-8"
    );
    const k3Code = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/queue/kluster-tiga-dashboard-sync.tsx"),
      "utf-8"
    );

    for (const [klusterName, code] of [["Kluster 2", k2Code], ["Kluster 3", k3Code]]) {
      if (!code) throw new Error("code is missing");
      // State manualSyncTrigger
      assert.ok(
        code.includes("const [manualSyncTrigger, setManualSyncTrigger] = useState(0);"),
        `${klusterName} wajib mendeklarasikan state manualSyncTrigger`
      );

      // Handler handleManualRefresh
      assert.ok(
        code.includes("const handleManualRefresh = useCallback(() => {"),
        `${klusterName} wajib mendefinisikan useCallback handleManualRefresh`
      );
      assert.ok(
        code.includes("setManualSyncTrigger((prev) => prev + 1);"),
        `${klusterName} wajib menginkrementasi manualSyncTrigger di handleManualRefresh`
      );

      // Koneksi ke navbar melalui useRegisterHeaderSync
      assert.ok(
        code.includes("useRegisterHeaderSync"),
        `${klusterName} wajib mendaftarkan kontrol sync ke navbar via useRegisterHeaderSync`
      );
      assert.ok(
        code.includes("onRefresh: handleManualRefresh"),
        `${klusterName} wajib meneruskan handleManualRefresh ke onRefresh useRegisterHeaderSync`
      );
      assert.ok(
        !code.includes("titleSuffix="),
        `${klusterName} tidak boleh lagi memakai titleSuffix di MenuPage`
      );

      // Penerusan prop ke QueueDeskPanel
      assert.ok(
        code.includes("manualSyncTrigger={manualSyncTrigger}"),
        `${klusterName} wajib meneruskan manualSyncTrigger ke QueueDeskPanel`
      );
    }
  });
});
