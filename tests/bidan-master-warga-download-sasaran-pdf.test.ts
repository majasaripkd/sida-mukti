import test from "node:test";
import assert from "node:assert/strict";
import {
  getSasaranLabel,
  getRwLabel,
  getStatusKeaktifanLabel,
  formatHeaderSasaranPdf,
  buildFilename,
} from "../src/components/bidan/master-warga/download-sasaran-modal";

test("Master Warga – Download Sasaran PDF Header Suite", async (t) => {
  await t.test("1. Verifikasi Pemetaan Label Sasaran (getSasaranLabel)", () => {
    assert.equal(getSasaranLabel("SEMUA"), "Semua Sasaran");
    assert.equal(getSasaranLabel("Bayi"), "Bayi");
    assert.equal(getSasaranLabel("Balita"), "Balita");
    assert.equal(getSasaranLabel("Apras"), "Apras");
    assert.equal(getSasaranLabel("Anak"), "Anak");
    assert.equal(getSasaranLabel("Remaja"), "Remaja");
    assert.equal(getSasaranLabel("Dewasa"), "Dewasa");
    assert.equal(getSasaranLabel("Lansia"), "Lansia");
    assert.equal(getSasaranLabel("Ibu Hamil"), "Ibu Hamil");
    assert.equal(getSasaranLabel("Ibu Nifas"), "Ibu Nifas");
    assert.equal(getSasaranLabel("Ibu Menyusui"), "Ibu Menyusui");
    // Fallback jika nilai tidak terdaftar
    assert.equal(getSasaranLabel("KategoriBaru"), "KategoriBaru");
  });

  await t.test("2. Verifikasi Pemetaan Label RW (getRwLabel)", () => {
    assert.equal(getRwLabel("SEMUA"), "Semua RW");
    assert.equal(getRwLabel("01"), "RW 01");
    assert.equal(getRwLabel("02"), "RW 02");
    assert.equal(getRwLabel("03"), "RW 03");
    assert.equal(getRwLabel("04"), "RW 04");
    assert.equal(getRwLabel("05"), "RW 05");
    // Fallback unpadded string
    assert.equal(getRwLabel("5"), "RW 05");
  });

  await t.test("3. Verifikasi Pemetaan Label Status Keaktifan (getStatusKeaktifanLabel)", () => {
    assert.equal(getStatusKeaktifanLabel("Semua"), "Semua Status");
    assert.equal(getStatusKeaktifanLabel("SEMUA"), "Semua Status");
    assert.equal(getStatusKeaktifanLabel("Aktif"), "Aktif");
    assert.equal(getStatusKeaktifanLabel("Meninggal"), "Meninggal");
    assert.equal(getStatusKeaktifanLabel("Pindah"), "Pindah");
  });

  await t.test("4. Format Teks Header: [Pilihan Sasaran] | [Pilihan RW] | [Tanggal Dinamis] (Backward Compatible)", () => {
    // Skenario 1: Lansia | Semua RW | 3 Oktober 2026
    const fixedDate = new Date("2026-10-03T12:00:00+07:00");
    const header1 = formatHeaderSasaranPdf("Lansia", "SEMUA", fixedDate);
    assert.equal(header1, "Lansia | Semua RW | 3 Oktober 2026");

    // Skenario 2: Semua Sasaran | RW 05 | 3 Oktober 2026
    const header2 = formatHeaderSasaranPdf("SEMUA", "05", fixedDate);
    assert.equal(header2, "Semua Sasaran | RW 05 | 3 Oktober 2026");

    // Skenario 3: Semua Sasaran | Semua RW | 3 Oktober 2026
    const header3 = formatHeaderSasaranPdf("SEMUA", "SEMUA", fixedDate);
    assert.equal(header3, "Semua Sasaran | Semua RW | 3 Oktober 2026");

    // Skenario 4: Kategori medis Ibu Hamil | RW 02 | 3 Oktober 2026
    const header4 = formatHeaderSasaranPdf("Ibu Hamil", "02", fixedDate);
    assert.equal(header4, "Ibu Hamil | RW 02 | 3 Oktober 2026");
  });

  await t.test("5. Format Teks Header Baru dengan Status Keaktifan: [Sasaran] | [RW] | [Status] | [Tanggal]", () => {
    const fixedDate = new Date("2026-10-03T12:00:00+07:00");
    assert.equal(
      formatHeaderSasaranPdf("Lansia", "SEMUA", "Aktif", fixedDate),
      "Lansia | Semua RW | Aktif | 3 Oktober 2026"
    );
    assert.equal(
      formatHeaderSasaranPdf("SEMUA", "SEMUA", "Semua", fixedDate),
      "Semua Sasaran | Semua RW | Semua Status | 3 Oktober 2026"
    );
    assert.equal(
      formatHeaderSasaranPdf("Balita", "01", "Meninggal", fixedDate),
      "Balita | RW 01 | Meninggal | 3 Oktober 2026"
    );
    assert.equal(
      formatHeaderSasaranPdf("Dewasa", "02", "Pindah", fixedDate),
      "Dewasa | RW 02 | Pindah | 3 Oktober 2026"
    );
  });

  await t.test("6. Tanggal Dinamis Real-Time Mengikuti Waktu Saat Ini", () => {
    const headerDynamic = formatHeaderSasaranPdf("Lansia", "01");
    const todayExpected = new Date().toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    assert.equal(headerDynamic, `Lansia | RW 01 | ${todayExpected}`);
  });

  await t.test("7. Penamaan Berkas PDF Selaras dengan Pilihan Filter (buildFilename)", () => {
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "pdf"),
      "Data_Semua_Sasaran_Semua_RW.pdf"
    );
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "pdf", "Semua"),
      "Data_Semua_Sasaran_Semua_RW.pdf"
    );
    assert.equal(
      buildFilename("SEMUA", "SEMUA", "pdf", "Aktif"),
      "Data_Semua_Sasaran_Aktif_Semua_RW.pdf"
    );
    assert.equal(
      buildFilename("Lansia", "SEMUA", "pdf"),
      "Data_Sasaran_Lansia_Semua_RW.pdf"
    );
    assert.equal(
      buildFilename("Lansia", "01", "pdf", "Meninggal"),
      "Data_Sasaran_Lansia_Meninggal_RW_01.pdf"
    );
    assert.equal(
      buildFilename("SEMUA", "05", "pdf"),
      "Data_Semua_Sasaran_RW_05.pdf"
    );
    assert.equal(
      buildFilename("Ibu Hamil", "03", "pdf", "Pindah"),
      "Data_Sasaran_Ibu_Hamil_Pindah_RW_03.pdf"
    );
  });

  await t.test("6. Dukungan Layout A4 dan A5 serta Kompatibilitas jsPDF", async () => {
    const { default: jsPDF } = await import("jspdf");

    // Ukuran A4
    const docA4 = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a4",
    });
    const widthA4 = docA4.internal.pageSize.getWidth();
    assert.equal(Math.round(widthA4), 210);

    const subheaderA4 = formatHeaderSasaranPdf("Lansia", "SEMUA", new Date("2026-10-03T12:00:00+07:00"));
    docA4.setFont("helvetica", "normal");
    docA4.setFontSize(9.5);
    docA4.setTextColor(75, 85, 99);
    docA4.text(subheaderA4, widthA4 / 2, 40, { align: "center" });

    // Ukuran A5
    const docA5 = new jsPDF({
      orientation: "portrait",
      unit: "mm",
      format: "a5",
    });
    const widthA5 = docA5.internal.pageSize.getWidth();
    assert.equal(Math.round(widthA5), 148);

    const subheaderA5 = formatHeaderSasaranPdf("Semua Sasaran", "05", new Date("2026-10-03T12:00:00+07:00"));
    docA5.setFont("helvetica", "normal");
    docA5.setFontSize(8);
    docA5.setTextColor(75, 85, 99);
    docA5.text(subheaderA5, widthA5 / 2, 33, { align: "center" });

    // Pastikan output buffer / string PDF valid
    const pdfOutputA4 = docA4.output("arraybuffer");
    const pdfOutputA5 = docA5.output("arraybuffer");
    assert.ok(pdfOutputA4.byteLength > 0);
    assert.ok(pdfOutputA5.byteLength > 0);
  });
});
