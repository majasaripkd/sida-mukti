import Module from "node:module";
import test from "node:test";
import assert from "node:assert/strict";
import React, { act } from "react";
import type { JadwalPosyanduItem } from "../src/lib/validations/schema";

(globalThis as { React?: typeof React }).React = React;

type JsdomWindow = Window & typeof globalThis;
type JsdomConstructor = new (
  html: string,
  options?: { url?: string },
) => { window: JsdomWindow };

const nodeModule = Module as unknown as {
  createRequire: typeof Module.createRequire;
};
const requireFromTest = nodeModule.createRequire(import.meta.url);
const { JSDOM } = requireFromTest("jsdom") as { JSDOM: JsdomConstructor };

async function flushAsync(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
  }
}

async function withJsdom(
  fn: (ctx: { dom: { window: JsdomWindow }; container: HTMLElement }) => Promise<void>,
) {
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: "http://localhost:3000/bidan/layanan",
  });

  const prev = {
    IS_REACT_ACT_ENVIRONMENT: (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean })
      .IS_REACT_ACT_ENVIRONMENT,
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLInputElement: globalThis.HTMLInputElement,
    Node: globalThis.Node,
    Event: globalThis.Event,
    KeyboardEvent: globalThis.KeyboardEvent,
    CustomEvent: globalThis.CustomEvent,
    localStorage: Object.getOwnPropertyDescriptor(globalThis, "localStorage"),
    navigator: Object.getOwnPropertyDescriptor(globalThis, "navigator"),
  };

  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLInputElement: dom.window.HTMLInputElement,
    Node: dom.window.Node,
    Event: dom.window.Event,
    KeyboardEvent: dom.window.KeyboardEvent,
    CustomEvent: dom.window.CustomEvent,
  });
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    writable: true,
    value: dom.window.localStorage,
  });
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: dom.window.navigator,
  });

  const container = dom.window.document.getElementById("root")!;
  try {
    await fn({ dom, container });
  } finally {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
      prev.IS_REACT_ACT_ENVIRONMENT;
    Object.assign(globalThis, {
      window: prev.window,
      document: prev.document,
      HTMLElement: prev.HTMLElement,
      HTMLInputElement: prev.HTMLInputElement,
      Node: prev.Node,
      Event: prev.Event,
      KeyboardEvent: prev.KeyboardEvent,
      CustomEvent: prev.CustomEvent,
    });
    if (prev.localStorage) {
      Object.defineProperty(globalThis, "localStorage", prev.localStorage);
    }
    if (prev.navigator) {
      Object.defineProperty(globalThis, "navigator", prev.navigator);
    }
    dom.window.close();
  }
}

function getNextMonthDateString(day = 15): { dateRaw: string; formatted: string; hari: string } {
  const now = new Date();
  const nextMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, day, 12, 0, 0));
  const dateRaw = nextMonth.toISOString().split("T")[0]!;
  const formatted = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  }).format(nextMonth);
  const rawHari = new Intl.DateTimeFormat("id-ID", {
    weekday: "long",
    timeZone: "Asia/Jakarta",
  }).format(nextMonth);
  const hari = rawHari.charAt(0).toUpperCase() + rawHari.slice(1).toLowerCase();
  return { dateRaw, formatted, hari };
}

function assertCleanSuccessModalStructure(
  doc: Document,
  expectedTitle: string,
  expectedDescriptionSnippet: string,
): HTMLButtonElement {
  const titleEl = doc.body.querySelector("#jadwal-notification-message") as HTMLElement | null;
  assert.ok(titleEl, `Judul pop-up "${expectedTitle}" wajib tampil`);
  assert.equal(titleEl.textContent?.trim(), expectedTitle);
  assert.ok(
    doc.body.textContent?.includes(expectedDescriptionSnippet),
    `Deskripsi pop-up wajib memuat "${expectedDescriptionSnippet}"`,
  );

  // Panel dialog: ukuran kompak max-w-xs, rata tengah, animasi GPU modal-confirm-pop-in tanpa animate-in
  const modalPanel = titleEl.closest('div[role="dialog"]') as HTMLElement | null;
  assert.ok(modalPanel, "Panel dialog pop-up wajib ditemukan");
  assert.ok(modalPanel.className.includes("max-w-xs"), "Ukuran modal wajib max-w-xs");
  assert.ok(modalPanel.className.includes("text-center"), "Perataan modal wajib text-center");
  assert.ok(
    modalPanel.className.includes("modal-confirm-pop-in"),
    "Panel dialog wajib memakai modal-confirm-pop-in",
  );
  assert.equal(
    modalPanel.className.includes("animate-in"),
    false,
    "Panel dialog tidak boleh menggabungkan animate-in dengan modal-confirm-pop-in",
  );

  // Backdrop blur & scroll lock
  const outerDialogWrapper = modalPanel.parentElement as HTMLElement | null;
  assert.ok(outerDialogWrapper, "Wrapper portal dialog wajib ditemukan");
  const backdrop = outerDialogWrapper.firstElementChild as HTMLElement | null;
  assert.ok(backdrop, "Elemen backdrop wajib ditemukan");
  assert.ok(backdrop.className.includes("bg-slate-900/50"), "Backdrop wajib memakai bg-slate-900/50");
  assert.ok(backdrop.className.includes("backdrop-blur-md"), "Backdrop wajib memakai backdrop-blur-md");
  assert.equal(doc.body.style.overflow, "hidden", "Scroll body wajib dikunci saat pop-up aktif");

  // Wrapper konten & badge ikon centang emerald dengan modal-confirm-icon-in tanpa animate-in ganda
  const contentWrapper = titleEl.parentElement?.parentElement as HTMLElement | null;
  assert.ok(contentWrapper, "Wrapper konten pop-up wajib ditemukan");
  assert.equal(
    contentWrapper.className.includes("animate-in"),
    false,
    "Wrapper konten tidak boleh memakai animate-in ganda",
  );

  const iconBadge = contentWrapper.firstElementChild as HTMLElement | null;
  assert.ok(iconBadge, "Badge ikon centang wajib ditemukan");
  assert.ok(
    iconBadge.className.includes("modal-confirm-icon-in"),
    "Badge ikon wajib memakai modal-confirm-icon-in",
  );
  assert.ok(iconBadge.className.includes("bg-emerald-50"), "Badge ikon wajib bernuansa emerald");
  assert.ok(iconBadge.className.includes("text-emerald-600"), "Ikon wajib berwarna emerald-600");
  assert.ok(iconBadge.className.includes("border-emerald-100"), "Badge ikon wajib memakai border-emerald-100");
  assert.equal(
    iconBadge.className.includes("animate-in"),
    false,
    "Badge ikon tidak boleh memakai animate-in ganda",
  );

  // Proteksi penutupan luar: tidak ada tombol silang X
  assert.equal(
    doc.body.querySelector('button[aria-label="Tutup modal"]'),
    null,
    "Tombol silang (X) harus disembunyikan",
  );

  // Tombol penutup tunggal selebar penuh berlabel "Tutup"
  const closeBtn = doc.body.querySelector("#btn-jadwal-notification-ok") as HTMLButtonElement | null;
  assert.ok(closeBtn, "Tombol Tutup wajib ditemukan");
  assert.equal(closeBtn.textContent?.trim(), "Tutup");
  assert.ok(closeBtn.className.includes("w-full"), "Tombol Tutup wajib selebar penuh (w-full)");

  return closeBtn;
}

test("Tab Jadwal Posyandu - Pop-up Konfirmasi Keberhasilan Tambah & Edit Jadwal", async (t) => {
  await t.test("1. Komponen JadwalNotificationModal: mode tambah, mode edit, proteksi penutupan luar, dan tombol Tutup", async () => {
    await withJsdom(async ({ dom, container }) => {
      const { JadwalNotificationModal } = await import(
        "../src/components/bidan/layanan/jadwal-notification-modal"
      );
      const { createRoot } = await import("react-dom/client");
      const root = createRoot(container);

      let closeCount = 0;

      // 1A. Kondisi tertutup: tidak merender portal
      await act(async () => {
        root.render(
          React.createElement(JadwalNotificationModal, {
            isOpen: false,
            actionType: "add",
            onClose: () => {
              closeCount += 1;
            },
          }),
        );
      });
      await flushAsync();
      assert.equal(dom.window.document.body.querySelector("#jadwal-notification-message"), null);
      assert.notEqual(dom.window.document.body.style.overflow, "hidden");

      // 1B. Kondisi terbuka setelah Tambah Jadwal
      await act(async () => {
        root.render(
          React.createElement(JadwalNotificationModal, {
            isOpen: true,
            actionType: "add",
            onClose: () => {
              closeCount += 1;
            },
          }),
        );
      });
      await flushAsync();

      const addCloseBtn = assertCleanSuccessModalStructure(
        dom.window.document,
        "Jadwal berhasil ditambahkan",
        "Jadwal posyandu baru telah berhasil disimpan dan disinkronkan ke halaman utama.",
      );

      // Proteksi klik backdrop & tombol Esc
      const addDialogPanel = dom.window.document.body
        .querySelector("#jadwal-notification-message")!
        .closest('div[role="dialog"]')!;
      const addBackdrop = addDialogPanel.parentElement!.firstElementChild as HTMLElement;

      await act(async () => {
        addBackdrop.click();
        dom.window.document.dispatchEvent(
          new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      });
      await flushAsync();
      assert.equal(closeCount, 0, "Klik backdrop dan tombol Esc tidak boleh menutup pop-up");

      // Tutup lewat tombol utama
      await act(async () => {
        addCloseBtn.click();
      });
      await flushAsync();
      assert.equal(closeCount, 1, "Klik tombol Tutup wajib memanggil onClose");

      // Tutup secara state dan pastikan scroll pulih
      await act(async () => {
        root.render(
          React.createElement(JadwalNotificationModal, {
            isOpen: false,
            actionType: "add",
            onClose: () => {},
          }),
        );
      });
      await flushAsync();
      assert.equal(dom.window.document.body.querySelector("#jadwal-notification-message"), null);
      assert.equal(dom.window.document.body.style.overflow, "");

      // 1C. Kondisi terbuka setelah Edit Jadwal
      let editCloseCount = 0;
      await act(async () => {
        root.render(
          React.createElement(JadwalNotificationModal, {
            isOpen: true,
            actionType: "edit",
            onClose: () => {
              editCloseCount += 1;
            },
          }),
        );
      });
      await flushAsync();

      const editCloseBtn = assertCleanSuccessModalStructure(
        dom.window.document,
        "Jadwal berhasil diperbarui",
        "Perubahan jadwal posyandu telah berhasil disimpan dan disinkronkan ke halaman utama.",
      );

      await act(async () => {
        editCloseBtn.click();
      });
      await flushAsync();
      assert.equal(editCloseCount, 1, "Klik tombol Tutup pada mode edit wajib memanggil onClose");

      await act(async () => {
        root.unmount();
      });
    });
  });

  await t.test("2. Integrasi JadwalPosyanduTab: Tambah Jadwal, Edit Jadwal, dan Gagal Simpan", async () => {
    const origFetch = globalThis.fetch;
    const future = getNextMonthDateString(15);

    const initialItem: JadwalPosyanduItem = {
      id: 101,
      tanggalRaw: future.dateRaw,
      tanggalFormatted: future.formatted,
      hari: future.hari,
      jamBuka: "08:00",
      jamTutup: "11:00",
      jamOperasional: "08:00 - 11:00 WIB",
      rw: "01",
      isToday: false,
      createdAt: "2026-01-01T00:00:00.000Z",
    };

    const addedItem: JadwalPosyanduItem = {
      id: 102,
      tanggalRaw: future.dateRaw,
      tanggalFormatted: future.formatted,
      hari: future.hari,
      jamBuka: "08:00",
      jamTutup: "11:30",
      jamOperasional: "08:00 - 11:30 WIB",
      rw: "02",
      isToday: false,
      createdAt: "2026-01-02T00:00:00.000Z",
    };

    const editedItem: JadwalPosyanduItem = {
      ...initialItem,
      rw: "04",
      jamOperasional: "08:00 - 11:00 WIB",
    };

    let shouldFailSave = false;
    let syncEventCount = 0;

    try {
      await withJsdom(async ({ dom, container }) => {
        const onSync = () => {
          syncEventCount += 1;
        };
        dom.window.addEventListener("sida_mukti_jadwal_updated", onSync);

        globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
          const method = (init?.method || "GET").toUpperCase();

          if (url.includes("/api/bidan/layanan/jadwal") && method === "GET") {
            return new Response(
              JSON.stringify({
                success: true,
                data: [initialItem],
                namaBidan: "Bidan Sida Mukti",
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }

          if (url.includes("/api/bidan/layanan/jadwal") && (method === "POST" || method === "PUT")) {
            if (shouldFailSave) {
              return new Response(
                JSON.stringify({
                  success: false,
                  error: "Simulasi gagal menyimpan ke server.",
                }),
                { status: 500, headers: { "Content-Type": "application/json" } },
              );
            }

            const payload = method === "POST" ? addedItem : editedItem;
            return new Response(
              JSON.stringify({
                success: true,
                data: payload,
              }),
              { status: 200, headers: { "Content-Type": "application/json" } },
            );
          }

          return new Response(JSON.stringify({ success: false }), { status: 404 });
        };

        const { JadwalPosyanduTab } = await import(
          "../src/components/bidan/layanan/jadwal-posyandu-tab"
        );
        const { createRoot } = await import("react-dom/client");
        const root = createRoot(container);

        try {
          await act(async () => {
            root.render(React.createElement(JadwalPosyanduTab));
          });
          await flushAsync();

          assert.ok(container.querySelector("#jadwal-card-101"), "Kartu jadwal awal wajib tampil");

          // ── 2A. Alur Tambah Jadwal Sukses ──
          const addBtn = container.querySelector("#btn-tambah-jadwal") as HTMLButtonElement | null;
          assert.ok(addBtn, "Tombol Tambah Jadwal wajib ada");
          await act(async () => {
            addBtn.click();
          });
          await flushAsync();

          // Pilih tanggal bulan depan agar selalu valid lintas jam pengujian
          const dateTrigger = container.querySelector("#jadwal-tanggal") as HTMLElement | null;
          assert.ok(dateTrigger, "Trigger DatepickerDMY wajib ada");
          await act(async () => {
            dateTrigger.click();
          });
          await flushAsync();

          const nextMonthBtn = container.querySelector(
            'button[aria-label="Bulan berikutnya"]',
          ) as HTMLButtonElement | null;
          assert.ok(nextMonthBtn, "Tombol bulan berikutnya wajib ada");
          await act(async () => {
            nextMonthBtn.click();
          });
          await flushAsync();

          const day15Btn = Array.from(container.querySelectorAll("button")).find(
            (btn) => btn.textContent?.trim() === "15",
          ) as HTMLButtonElement | undefined;
          assert.ok(day15Btn, "Tombol tanggal 15 wajib ada");
          await act(async () => {
            day15Btn.click();
          });
          await flushAsync();

          const confirmDateBtn = container.querySelector(
            'button[aria-label="Konfirmasi tanggal terpilih (Enter)"]',
          ) as HTMLButtonElement | null;
          assert.ok(confirmDateBtn, "Tombol Enter konfirmasi tanggal wajib ada");
          await act(async () => {
            confirmDateBtn.click();
          });
          await flushAsync();

          const saveBtn = container.querySelector("#jadwal-form-simpan-btn") as HTMLButtonElement | null;
          assert.ok(saveBtn, "Tombol Simpan Jadwal wajib ada");
          await act(async () => {
            saveBtn.click();
          });
          await flushAsync();

          // Daftar jadwal terupdate, kembali ke list view, sinkronisasi terpanggil, pop-up tambah tampil
          assert.equal(container.querySelector("#jadwal-form-simpan-btn"), null);
          assert.ok(container.querySelector("#jadwal-card-102"), "Kartu jadwal baru wajib muncul di daftar");
          assert.equal(syncEventCount, 1, "Event sinkronisasi landing page wajib dipicu setelah tambah");

          const addPopupCloseBtn = assertCleanSuccessModalStructure(
            dom.window.document,
            "Jadwal berhasil ditambahkan",
            "Jadwal posyandu baru telah berhasil disimpan dan disinkronkan ke halaman utama.",
          );
          await act(async () => {
            addPopupCloseBtn.click();
          });
          await flushAsync();
          assert.equal(dom.window.document.body.querySelector("#jadwal-notification-message"), null);

          // ── 2B. Alur Edit Jadwal Sukses ──
          const card101 = container.querySelector("#jadwal-card-101")!;
          const editBtn = card101.querySelector(
            'button[aria-label="Edit Jadwal"]',
          ) as HTMLButtonElement | null;
          assert.ok(editBtn, "Tombol Edit Jadwal wajib ada pada kartu");
          await act(async () => {
            editBtn.click();
          });
          await flushAsync();

          const saveEditBtn = container.querySelector(
            "#jadwal-form-simpan-btn",
          ) as HTMLButtonElement | null;
          assert.ok(saveEditBtn, "Tombol Simpan Jadwal mode edit wajib ada");
          await act(async () => {
            saveEditBtn.click();
          });
          await flushAsync();

          assert.equal(container.querySelector("#jadwal-form-simpan-btn"), null);
          assert.ok(
            container.querySelector("#jadwal-card-101")?.textContent?.includes("RW 04"),
            "Kartu jadwal hasil edit wajib terbarui",
          );
          assert.equal(syncEventCount, 2, "Event sinkronisasi landing page wajib dipicu setelah edit");

          const editPopupCloseBtn = assertCleanSuccessModalStructure(
            dom.window.document,
            "Jadwal berhasil diperbarui",
            "Perubahan jadwal posyandu telah berhasil disimpan dan disinkronkan ke halaman utama.",
          );
          await act(async () => {
            editPopupCloseBtn.click();
          });
          await flushAsync();
          assert.equal(dom.window.document.body.querySelector("#jadwal-notification-message"), null);

          // ── 2C. Alur Gagal Simpan: Form Tetap Terbuka & Pop-up Sukses Tidak Muncul ──
          shouldFailSave = true;
          const retryCard = container.querySelector("#jadwal-card-101")!;
          const retryEditBtn = retryCard.querySelector(
            'button[aria-label="Edit Jadwal"]',
          ) as HTMLButtonElement | null;
          assert.ok(retryEditBtn);
          await act(async () => {
            retryEditBtn.click();
          });
          await flushAsync();

          const failSaveBtn = container.querySelector(
            "#jadwal-form-simpan-btn",
          ) as HTMLButtonElement | null;
          assert.ok(failSaveBtn);
          await act(async () => {
            failSaveBtn.click();
          });
          await flushAsync();

          assert.ok(
            container.querySelector("#jadwal-form-simpan-btn"),
            "Form wajib bertahan saat simpan gagal",
          );
          assert.ok(
            container.textContent?.includes("Simulasi gagal menyimpan ke server."),
            "Pesan error ramah pengguna wajib tampil saat simpan gagal",
          );
          assert.equal(
            dom.window.document.body.querySelector("#jadwal-notification-message"),
            null,
            "Pop-up sukses dilarang muncul ketika simpan gagal",
          );
          assert.equal(syncEventCount, 2, "Sinkronisasi tidak boleh dipicu ketika simpan gagal");
        } finally {
          dom.window.removeEventListener("sida_mukti_jadwal_updated", onSync);
          await act(async () => {
            root.unmount();
          });
        }
      });
    } finally {
      globalThis.fetch = origFetch;
    }
  });
});
