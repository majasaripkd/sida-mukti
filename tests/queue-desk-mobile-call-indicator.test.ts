/* eslint-disable @typescript-eslint/no-explicit-any */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import React from "react";
(globalThis as unknown as { React: typeof React }).React = React;
import { renderToStaticMarkup } from "react-dom/server";
import { Button } from "../src/components/ui/button";
import { PhoneCall } from "lucide-react";

test("Queue Desk Mobile & Desktop Call Button Indicator Test Suite", async (t) => {
  await t.test(
    "1. Source code verification: queue-desk-panel.tsx eliminates loadingLabel, centers spinner via hidden label & gap-0, and maintains uniform square button dimensions",
    () => {
      const filePath = path.resolve(process.cwd(), "src/components/queue/queue-desk-panel.tsx");
      const code = fs.readFileSync(filePath, "utf-8");

      // Pastikan loadingLabel="Memanggil…" dan loadingLabelClassName="hidden sm:inline" telah dihilangkan
      assert.ok(
        !code.includes('loadingLabel="Memanggil…"'),
        "queue-desk-panel.tsx tidak boleh lagi menyematkan loadingLabel=\"Memanggil…\" pada tombol panggil warga"
      );
      assert.ok(
        !code.includes('loadingLabelClassName="hidden sm:inline"'),
        "queue-desk-panel.tsx tidak boleh lagi menyematkan loadingLabelClassName=\"hidden sm:inline\" pada tombol panggil warga"
      );

      // Pastikan loadingLabelClassName="hidden" dan gap-0 diterapkan agar spinner loading berada presisi di tengah tombol
      assert.ok(
        code.includes('loadingLabelClassName="hidden"'),
        "queue-desk-panel.tsx wajib menyematkan loadingLabelClassName=\"hidden\" agar span wrapper tidak memicu offset layout"
      );
      assert.ok(
        code.includes("gap-0"),
        "queue-desk-panel.tsx wajib menerapkan gap-0 agar flex gap bawaan tidak menggeser spinner dari titik tengah"
      );

      // Pastikan ikon PhoneCall disembunyikan saat pemanggilan berlangsung agar tidak bertabrakan dengan spinner loading
      assert.ok(
        code.includes("pendingQueueId !== queue.id &&") && code.includes("<PhoneCall"),
        "queue-desk-panel.tsx wajib menyembunyikan ikon PhoneCall saat pendingQueueId === queue.id agar hanya spinner yang tampil di dalam tombol"
      );

      // Pastikan tidak ada class pelebaran tombol desktop (sm:w-auto atau sm:px-3) saat loading
      assert.ok(
        !code.includes("sm:w-auto") && !code.includes("sm:px-3"),
        "queue-desk-panel.tsx tidak boleh lagi menerapkan class pelebaran sm:w-auto atau sm:px-3 pada tombol panggil saat loading"
      );

      // Pastikan tombol saat loading tetap mempertahankan ukuran bujur sangkar (h-8 w-8 sm:h-9 sm:w-9 p-0)
      assert.ok(
        code.includes("h-8 w-8 sm:h-9 sm:w-9 p-0"),
        "queue-desk-panel.tsx wajib mempertahankan ukuran bujur sangkar h-8 w-8 sm:h-9 sm:w-9 p-0 baik sebelum maupun saat loading"
      );

      // Pastikan aria-label adaptif untuk aksesibilitas screen reader saat proses panggil berlangsung
      assert.ok(
        code.includes('aria-label={pendingQueueId === queue.id ? "Memanggil…" : "Panggil Warga"}'),
        "queue-desk-panel.tsx wajib menyediakan aria-label yang dinamis demi aksesibilitas screen reader"
      );
    }
  );

  await t.test(
    "2. Button component renders ONLY spinner centered cleanly without PhoneCall icon or text during loading",
    () => {
      const isCalling = true;
      const markup = renderToStaticMarkup(
        React.createElement(
          Button,
          {
            id: "btn-call-test-queue",
            isLoading: isCalling,
            loadingLabelClassName: "hidden",
            "aria-label": "Memanggil…",
            className:
              "inline-flex items-center justify-center rounded-lg border-primary/40 text-primary h-8 w-8 sm:h-9 sm:w-9 p-0 gap-0",
          },
          !isCalling && React.createElement(PhoneCall, { className: "h-4 w-4" }),
          React.createElement("span", { className: "sr-only" }, "Panggil Warga")
        )
      );

      // 1. Loading spinner (animate-spin) wajib dirender
      assert.ok(markup.includes("animate-spin"), "Markup wajib memuat spinner animate-spin saat status loading");

      // 2. Ikon outline PhoneCall TIDAK boleh dirender saat loading (mencegah tabrakan visual 2 ikon dalam tombol kotak)
      assert.ok(
        !markup.includes("lucide-phone-call"),
        "Markup tidak boleh merender ikon PhoneCall saat loading agar hanya menampilkan animasi loading secara rapi"
      );

      // 3. Teks visual "Memanggil…" TIDAK boleh dirender di layar apa pun (mobile, tablet, maupun desktop)
      assert.ok(
        !markup.includes(">Memanggil…<"),
        "Markup tidak boleh merender teks visual 'Memanggil…' agar tombol tidak melebar pada tablet maupun desktop"
      );

      // 4. Class 'hidden sm:inline' dan pelebaran tombol tidak boleh ada lagi pada markup, serta wrapper span berstatus hidden dan gap-0
      assert.ok(
        !markup.includes("hidden sm:inline"),
        "Markup tidak boleh lagi menyematkan class hidden sm:inline"
      );
      assert.ok(
        markup.includes("hidden"),
        "Markup wajib menyematkan class hidden pada elemen pembungkus label agar posisi spinner di tengah"
      );
      assert.ok(
        markup.includes("gap-0"),
        "Markup wajib menyematkan class gap-0 agar flex gap tidak menggeser posisi spinner dari titik tengah"
      );
      assert.ok(!markup.includes("sm:w-auto"), "Markup tidak boleh memuat kelas pelebaran sm:w-auto");
      assert.ok(!markup.includes("sm:px-3"), "Markup tidak boleh memuat kelas pelebaran sm:px-3");

      // 5. Tombol mempertahankan ukuran bujur sangkar seragam tanpa pelebaran dimensi (layout shift)
      assert.ok(
        markup.includes("h-8 w-8 sm:h-9 sm:w-9 p-0"),
        "Markup wajib mempertahankan ukuran bujur sangkar h-8 w-8 sm:h-9 sm:w-9 p-0"
      );

      // 6. Aksesibilitas screen reader: status disabled, aria-busy, dan aria-label
      assert.ok(markup.includes('disabled=""'), "Tombol wajib berstatus disabled saat proses pemanggilan berlangsung");
      assert.ok(markup.includes('aria-busy="true"'), "Tombol wajib memiliki atribut aria-busy='true'");
      assert.ok(markup.includes('aria-label="Memanggil…"'), "Tombol wajib memiliki atribut aria-label='Memanggil…'");
    }
  );

  await t.test(
    "3. Button component renders PhoneCall icon cleanly when idle (not loading)",
    () => {
      const isCalling = false;
      const markup = renderToStaticMarkup(
        React.createElement(
          Button,
          {
            id: "btn-call-test-queue",
            isLoading: isCalling,
            loadingLabelClassName: "hidden",
            "aria-label": "Panggil Warga",
            className:
              "inline-flex items-center justify-center rounded-lg border-primary/40 text-primary h-8 w-8 sm:h-9 sm:w-9 p-0 gap-0",
          },
          !isCalling && React.createElement(PhoneCall, { className: "h-4 w-4" }),
          React.createElement("span", { className: "sr-only" }, "Panggil Warga")
        )
      );

      // 1. Ikon PhoneCall tampil saat normal
      assert.ok(markup.includes("lucide-phone-call"), "Markup normal wajib memuat ikon PhoneCall");

      // 2. Tidak ada spinner
      assert.ok(!markup.includes("animate-spin"), "Markup normal tidak boleh memuat spinner");

      // 3. Status tombol normal
      assert.ok(!markup.includes('disabled=""'), "Tombol normal tidak boleh memiliki atribut disabled");
      assert.ok(markup.includes('aria-busy="false"'), "Tombol normal wajib memiliki atribut aria-busy='false'");
      assert.ok(markup.includes('aria-label="Panggil Warga"'), "Tombol normal wajib memiliki atribut aria-label='Panggil Warga'");
    }
  );
});
