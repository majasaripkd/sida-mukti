// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import {
  STATUS_KEAKTIFAN_OPTIONS,
  getStatusKeaktifanLabel,
  formatHeaderSasaranPdf,
  buildFilename,
} from "../src/components/bidan/master-warga/download-sasaran-modal";

test("Master Warga – Download Sasaran Filter Status Keaktifan Suite", async (t) => {
  await t.test("1. Konfigurasi Opsi Status Keaktifan di Modal Download Sasaran", () => {
    // Memastikan 4 opsi: Aktif, Meninggal, Pindah, Semua Status
    const expectedValues = ["Semua", "Aktif", "Meninggal", "Pindah"];
    const actualValues = STATUS_KEAKTIFAN_OPTIONS.map((opt) => opt.value);
    assert.deepEqual(actualValues, expectedValues);

    const expectedLabels = ["Semua Status", "Aktif", "Meninggal", "Pindah"];
    const actualLabels = STATUS_KEAKTIFAN_OPTIONS.map((opt) => opt.label);
    assert.deepEqual(actualLabels, expectedLabels);

    // Memastikan setiap opsi memiliki icon dan deskripsi informatif
    for (const opt of STATUS_KEAKTIFAN_OPTIONS) {
      assert.ok(opt.icon, `Icon untuk status ${opt.value} wajib ada`);
      assert.ok(opt.description, `Deskripsi untuk status ${opt.value} wajib ada`);
    }
  });

  await t.test("2. Verifikasi Pemetaan Label Status Keaktifan (getStatusKeaktifanLabel)", () => {
    assert.equal(getStatusKeaktifanLabel("Semua"), "Semua Status");
    assert.equal(getStatusKeaktifanLabel("SEMUA"), "Semua Status");
    assert.equal(getStatusKeaktifanLabel("Aktif"), "Aktif");
    assert.equal(getStatusKeaktifanLabel("Meninggal"), "Meninggal");
    assert.equal(getStatusKeaktifanLabel("Pindah"), "Pindah");
    // Fallback unmapped
    assert.equal(getStatusKeaktifanLabel("Lainnya"), "Lainnya");
  });

  await t.test("3. Verifikasi Subheader PDF Mengandung Status Keaktifan yang Dipilih", () => {
    const fixedDate = new Date("2026-10-06T10:00:00+07:00");

    // Skenario 1: Aktif
    const headerAktif = formatHeaderSasaranPdf("SEMUA", "SEMUA", "Aktif", fixedDate);
    assert.equal(headerAktif, "Semua Sasaran | Semua RW | Aktif | 6 Oktober 2026");

    // Skenario 2: Pindah
    const headerPindah = formatHeaderSasaranPdf("Dewasa", "02", "Pindah", fixedDate);
    assert.equal(headerPindah, "Dewasa | RW 02 | Pindah | 6 Oktober 2026");

    // Skenario 3: Meninggal
    const headerMeninggal = formatHeaderSasaranPdf("Lansia", "01", "Meninggal", fixedDate);
    assert.equal(headerMeninggal, "Lansia | RW 01 | Meninggal | 6 Oktober 2026");

    // Skenario 4: Semua Status
    const headerSemua = formatHeaderSasaranPdf("SEMUA", "SEMUA", "Semua", fixedDate);
    assert.equal(headerSemua, "Semua Sasaran | Semua RW | Semua Status | 6 Oktober 2026");
  });

  await t.test("4. Verifikasi Pembentukan Subheader Excel dengan Status Keaktifan", () => {
    const formatExcelSubheader = (rw: string, sasaran: string, status: string, waktu: string) => {
      const rwLabel = rw === "SEMUA" ? "Semua RW" : `RW ${rw.padStart(2, "0")}`;
      const sasaranLabel = sasaran === "SEMUA" ? "Semua Sasaran" : sasaran;
      const statusLabel = getStatusKeaktifanLabel(status);
      return `Wilayah: ${rwLabel}  •  Sasaran: ${sasaranLabel}  •  Status Keaktifan: ${statusLabel}  •  Waktu Unduh: ${waktu}`;
    };

    const subheaderAktif = formatExcelSubheader("SEMUA", "SEMUA", "Aktif", "Oktober 2026");
    assert.equal(
      subheaderAktif,
      "Wilayah: Semua RW  •  Sasaran: Semua Sasaran  •  Status Keaktifan: Aktif  •  Waktu Unduh: Oktober 2026"
    );

    const subheaderSemua = formatExcelSubheader("01", "Balita", "Semua", "Oktober 2026");
    assert.equal(
      subheaderSemua,
      "Wilayah: RW 01  •  Sasaran: Balita  •  Status Keaktifan: Semua Status  •  Waktu Unduh: Oktober 2026"
    );

    const subheaderMeninggal = formatExcelSubheader("03", "Lansia", "Meninggal", "Oktober 2026");
    assert.equal(
      subheaderMeninggal,
      "Wilayah: RW 03  •  Sasaran: Lansia  •  Status Keaktifan: Meninggal  •  Waktu Unduh: Oktober 2026"
    );

    const subheaderPindah = formatExcelSubheader("SEMUA", "Remaja", "Pindah", "Oktober 2026");
    assert.equal(
      subheaderPindah,
      "Wilayah: Semua RW  •  Sasaran: Remaja  •  Status Keaktifan: Pindah  •  Waktu Unduh: Oktober 2026"
    );
  });

  await t.test("5. Verifikasi Penamaan File Berdasarkan Status Keaktifan (buildFilename)", () => {
    // Semua Status: tidak menambah suffix agar bersih
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "xlsx", "Semua"),
      "Data_Semua_Sasaran_Semua_RW.xlsx"
    );
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "pdf", "Semua"),
      "Data_Semua_Sasaran_Semua_RW.pdf"
    );

    // Status spesifik: menambah suffix status
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "xlsx", "Aktif"),
      "Data_Semua_Sasaran_Aktif_Semua_RW.xlsx"
    );
    assert.equal(
      buildFilename("Balita", "01", "xlsx", "Pindah"),
      "Data_Sasaran_Balita_Pindah_RW_01.xlsx"
    );
    assert.equal(
      buildFilename("Lansia", "03", "pdf", "Meninggal"),
      "Data_Sasaran_Lansia_Meninggal_RW_03.pdf"
    );
  });
});
