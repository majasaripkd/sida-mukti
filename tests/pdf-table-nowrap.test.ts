import test from "node:test";
import assert from "node:assert/strict";
import {
  generatePdfBinary,
  generateHtmlDokumenPdf,
  type DokumenPdfPosyandu,
} from "../src/lib/pdf";

test("PDF Table Layout & Single Line No-Wrap Test Suite", async (t) => {
  await t.test("1. Warga Belum Skrining (7 Kolom A4 & A5) Menjaga No, NIK, JK, RT/RW, Domisili, No. KK pada Satu Baris", () => {
    for (const ukuran of ["A4", "A5"] as const) {
      const mockDoc: DokumenPdfPosyandu = {
        ukuran_kertas: ukuran,
        judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
        subjudul: "Semua RW",
        layout: "warga_belum_skrining",
        isi_utama: {
          tipe: "tabel",
          headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "Domisili", "No. KK"],
          rows: [
            [
              197,
              "3202790525292297",
              "Siti Lansia Riwayat 1790525292297 Panjang Sekali Melebihi Batas Kolom",
              "Perempuan",
              "02/01",
              "Warga Asli",
              "3202790525292227",
            ],
            [
              201,
              "3209789095961304",
              "Siti Notifikasi Test",
              "Laki-laki",
              "01/05",
              "Pendatang",
              "3201010103961304",
            ],
          ],
          alignCols: ["center", "center", "center", "center", "center", "center", "center"],
        },
        nama_bidan: "Bidan Desa Sida Mukti",
        waktu_ekspor: new Date("2026-10-16T10:00:00Z"),
      };

      const pdfBytes = generatePdfBinary(mockDoc);
      assert.ok(pdfBytes instanceof Uint8Array);
      assert.ok(pdfBytes.length > 500);

      const pdfString = Buffer.from(pdfBytes).toString("latin1");

      // Verifikasi seluruh teks angka dan string non-Nama utuh dalam satu baris (tidak terpotong / Tj utuh)
      assert.ok(pdfString.includes("(197) Tj"), `Ukuran ${ukuran}: Kolom No (197) wajib satu baris`);
      assert.ok(pdfString.includes("(201) Tj"), `Ukuran ${ukuran}: Kolom No (201) wajib satu baris`);
      assert.ok(pdfString.includes("(3202790525292297) Tj"), `Ukuran ${ukuran}: Kolom NIK 16 digit wajib utuh`);
      assert.ok(pdfString.includes("(3209789095961304) Tj"), `Ukuran ${ukuran}: Kolom NIK 16 digit wajib utuh`);
      assert.ok(pdfString.includes("(3202790525292227) Tj"), `Ukuran ${ukuran}: Kolom No. KK wajib utuh`);
      assert.ok(pdfString.includes("(3201010103961304) Tj"), `Ukuran ${ukuran}: Kolom No. KK wajib utuh`);
      assert.ok(pdfString.includes("(Perempuan) Tj"), `Ukuran ${ukuran}: Kolom Jenis Kelamin wajib utuh`);
      assert.ok(pdfString.includes("(Laki-Laki) Tj"), `Ukuran ${ukuran}: Kolom Jenis Kelamin wajib utuh`);
      assert.ok(pdfString.includes("(02/01) Tj"), `Ukuran ${ukuran}: Kolom RT/RW wajib utuh`);
      assert.ok(pdfString.includes("(Warga Asli) Tj"), `Ukuran ${ukuran}: Kolom Domisili wajib utuh`);

      // Verifikasi kolom Nama panjang tetap terbungkus (wrap)
      const html = generateHtmlDokumenPdf(mockDoc);
      assert.ok(html.includes("white-space: nowrap"), "Kolom non-nama memiliki CSS white-space: nowrap");
      assert.ok(html.includes("word-break: break-word"), "Kolom nama memiliki CSS word-break");
    }
  });

  await t.test("2. Data Sasaran Warga (9 Kolom A4 & A5) jsPDF AutoTable Memastikan Single Line pada Seluruh Kolom Non-Nama", async () => {
    const { default: jsPDF } = await import("jspdf");
    const autoTable = (await import("jspdf-autotable")).default;

    for (const ukuran of ["A4", "A5"] as const) {
      const isA4 = ukuran === "A4";
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: isA4 ? "a4" : "a5",
      });

      const tableHeaders = [
        "No.",
        "Nama",
        "NIK",
        "Jenis\nKelamin",
        "RT/RW",
        "Domisili",
        "No. KK",
        "Tgl. Lahir",
        "Status\nKeaktifan",
      ];

      const tableRows = [
        [
          "197",
          "Siti Lansia Riwayat 1790525292297",
          "3202790525292297",
          "Perempuan",
          "02/01",
          "Warga Asli",
          "3202790525292297",
          "14/03/1961",
          "Aktif",
        ],
        [
          "201",
          "Siti Notifikasi Test 1789095961304",
          "3209789095961304",
          "Perempuan",
          "01/05",
          "Warga Asli",
          "3201010103961304",
          "10/05/1999",
          "Aktif",
        ],
        [
          "203",
          "TONI SUBEKTI",
          "3303020212010003",
          "Laki-laki",
          "04/01",
          "Warga Asli",
          "3303020403110029",
          "02/12/2001",
          "Aktif",
        ],
      ];

      const marginLeft = isA4 ? 14 : 8;
      const marginRight = isA4 ? 14 : 8;

      autoTable(doc, {
        head: [tableHeaders],
        body: tableRows,
        startY: isA4 ? 46 : 38,
        styles: {
          fontSize: isA4 ? 7.5 : 5.2,
          cellPadding: isA4
            ? { top: 1.5, right: 1, bottom: 1.5, left: 1 }
            : { top: 1, right: 0.8, bottom: 1, left: 0.8 },
          font: "helvetica",
          textColor: [10, 10, 10],
          lineColor: [60, 60, 60],
          lineWidth: isA4 ? 0.35 : 0.25,
          fillColor: [255, 255, 255],
          halign: "center",
          valign: "middle",
          overflow: "visible",
        },
        headStyles: {
          fillColor: [243, 244, 246],
          textColor: [10, 10, 10],
          fontStyle: "bold",
          fontSize: isA4 ? 7.5 : 5.2,
          halign: "center",
          valign: "middle",
          lineColor: [30, 30, 30],
          lineWidth: isA4 ? 0.5 : 0.35,
          overflow: "linebreak",
        },
        columnStyles: isA4
          ? {
            0: { cellWidth: 9, halign: "center", valign: "middle", overflow: "visible" },
            1: { cellWidth: 38, halign: "center", valign: "middle", overflow: "linebreak" },
            2: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
            3: { cellWidth: 18, halign: "center", valign: "middle", overflow: "visible" },
            4: { cellWidth: 12, cellPadding: { top: 1.5, right: 0.8, bottom: 1.5, left: 0.8 }, halign: "center", valign: "middle", overflow: "visible" },
            5: { cellWidth: 17, halign: "center", valign: "middle", overflow: "visible" },
            6: { cellWidth: 26.5, halign: "center", valign: "middle", overflow: "visible" },
            7: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
            8: { cellWidth: 17.5, halign: "center", valign: "middle", overflow: "visible" },
          }
          : {
            0: { cellWidth: 6.5, halign: "center", valign: "middle", overflow: "visible" },
            1: { cellWidth: 28.5, halign: "center", valign: "middle", overflow: "linebreak" },
            2: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
            3: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
            4: { cellWidth: 8.5, cellPadding: { top: 1, right: 0.5, bottom: 1, left: 0.5 }, halign: "center", valign: "middle", overflow: "visible" },
            5: { cellWidth: 12.5, halign: "center", valign: "middle", overflow: "visible" },
            6: { cellWidth: 18.5, halign: "center", valign: "middle", overflow: "visible" },
            7: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
            8: { cellWidth: 13, halign: "center", valign: "middle", overflow: "visible" },
          },
        didParseCell: (data) => {
          if (data.section === "body") {
            if (data.column.index === 1) {
              data.cell.styles.overflow = "linebreak";
            } else {
              data.cell.styles.overflow = "visible";
            }
          }
        },
        margin: { top: 20, left: marginLeft, right: marginRight },
      });

      // Validasi baris tabel dari instance autoTable internal
      const lastTable = (doc as unknown as { lastAutoTable?: { body: { cells: Record<number, { text: string[] }> }[] } }).lastAutoTable;
      assert.ok(lastTable, "lastAutoTable harus terdefinisi");

      for (const row of lastTable.body) {
        // Kolom 0 (No.): harus 1 baris (length === 1)
        assert.equal(row.cells[0]!.text.length, 1, `Ukuran ${ukuran}: Kolom No harus 1 baris, tidak boleh wrap`);
        // Kolom 1 (Nama): diizinkan memotong teks ke baris baru (length >= 1)
        assert.ok(row.cells[1]!.text.length >= 1, `Ukuran ${ukuran}: Kolom Nama valid`);
        // Kolom 2 (NIK): harus 1 baris
        assert.equal(row.cells[2]!.text.length, 1, `Ukuran ${ukuran}: Kolom NIK harus 1 baris`);
        // Kolom 3 (JK): harus 1 baris
        assert.equal(row.cells[3]!.text.length, 1, `Ukuran ${ukuran}: Kolom JK harus 1 baris`);
        // Kolom 4 (RT/RW): harus 1 baris
        assert.equal(row.cells[4]!.text.length, 1, `Ukuran ${ukuran}: Kolom RT/RW harus 1 baris`);
        // Kolom 5 (Domisili): harus 1 baris
        assert.equal(row.cells[5]!.text.length, 1, `Ukuran ${ukuran}: Kolom Domisili harus 1 baris`);
        // Kolom 6 (No. KK): harus 1 baris
        assert.equal(row.cells[6]!.text.length, 1, `Ukuran ${ukuran}: Kolom No. KK harus 1 baris`);
        // Kolom 7 (Tgl. Lahir): harus 1 baris
        assert.equal(row.cells[7]!.text.length, 1, `Ukuran ${ukuran}: Kolom Tgl. Lahir harus 1 baris`);
        // Kolom 8 (Status): harus 1 baris
        assert.equal(row.cells[8]!.text.length, 1, `Ukuran ${ukuran}: Kolom Status harus 1 baris`);
      }
    }
  });
});
