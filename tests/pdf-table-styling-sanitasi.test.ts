import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizeNik,
  wrapPdfText,
  generatePdfBinary,
  generateHtmlDokumenPdf,
  formatJenisKelaminPdf,
  type DokumenPdfPosyandu
} from "../src/lib/pdf";

test("PDF Styling, Auto-Wrap & Sanitasi NIK Test Suite", async (t) => {
  await t.test("1. Sanitasi String NIK ke Digit Angka Murni", () => {
    // Kasus baris 2-4: NIK dengan teks tambahan (NIK Sementara)
    assert.equal(sanitizeNik("9918002600000015 (NIK Sementara)"), "9918002600000015");
    assert.equal(sanitizeNik("9918002600000014 (NIK Sementara)"), "9918002600000014");
    assert.equal(sanitizeNik("0985770884864375 (NIK ...)"), "0985770884864375");

    // Kasus normal 16 digit
    assert.equal(sanitizeNik("3338092600000016"), "3338092600000016");
    assert.equal(sanitizeNik("3201957742433377"), "3201957742433377");

    // Kasus prefix khusus / angka non-string
    assert.equal(sanitizeNik("TEMP-3201010101010001"), "3201010101010001");
    assert.equal(sanitizeNik(3201010101010001), "3201010101010001");

    // Edge cases
    assert.equal(sanitizeNik("-"), "-");
    assert.equal(sanitizeNik(null), "-");
    assert.equal(sanitizeNik(undefined), "-");
    assert.equal(sanitizeNik(""), "-");
  });

  await t.test("2. Auto-Wrap dan Word-Break Teks Panjang Nama Warga", () => {
    // Kasus nama baris 19 yang sebelumnya melewati garis kolom
    const namaBaris19 = "Warga Dewasa AKS Guard 1789550676118";
    // Lebar kolom Nama pada A4 adalah ~150pt (maxCellWidth)
    const maxCellWidthA4 = 150;
    const lines = wrapPdfText(namaBaris19, maxCellWidthA4, 8.5, false);

    assert.ok(lines.length >= 2, "Nama panjang wajib di-wrap minimal menjadi 2 baris");
    assert.equal(lines[0], "Warga Dewasa AKS Guard");
    assert.equal(lines[1], "1789550676118");

    // Kasus kata tunggal sangat panjang tanpa spasi (word-break)
    const kataSuperPanjang = "WargaSangatPanjangSekaliTanpaPemisahSpasi12345678901234567890";
    const linesWordBreak = wrapPdfText(kataSuperPanjang, 80, 8.5, false);
    assert.ok(linesWordBreak.length > 1, "Kata super panjang harus dipecah dengan word-break");
  });

  await t.test("3. Generate Binary PDF dengan Data Warga Terwrap & NIK Bersih", () => {
    const mockDoc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3338092600000016", "Ujiii", "PEREMPUAN", "01/01", "1222222222222222"],
          [2, "9918002600000015 (NIK Sementara)", "Bayi Sukses Test", "LAKI_LAKI", "01/01", "3201010101010001"],
          [19, "7389789550676118", "Warga Dewasa AKS Guard 1789550676118", "LAKI_LAKI", "02/03", "7389789550676118"]
        ],
        alignCols: ["center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date()
    };

    const pdfBytes = generatePdfBinary(mockDoc);
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(pdfBytes.length > 100);

    const pdfString = Buffer.from(pdfBytes).toString("latin1");
    // Verifikasi NIK baris 2 ter-sanitasi menjadi digit angka murni
    assert.ok(pdfString.includes("9918002600000015"));
    assert.ok(!pdfString.includes("(NIK Sementara)"));
  });

  await t.test("4. HTML Layout Menggunakan Header Tengah, Sanitasi NIK, & Auto-Wrap", () => {
    const mockDoc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "9918002600000015 (NIK Sementara)", "Warga A", "LAKI_LAKI", "01/01", "-"]
        ],
        alignCols: ["center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date()
    };

    const html = generateHtmlDokumenPdf(mockDoc);
    // Verifikasi header tabel selalu terpusat
    assert.ok(html.includes("text-align: center"));
    // Verifikasi sanitasi NIK
    assert.ok(html.includes("9918002600000015"));
    assert.ok(!html.includes("(NIK Sementara)"));
    // Verifikasi CSS wrapping & proporsi kolom tabel print
    assert.ok(html.includes("table-layout: fixed"));
    assert.ok(html.includes("word-break: break-word"));
    assert.ok(html.includes("vertical-align: middle"));
    assert.ok(html.includes("width: 5.5%"), "Kolom No memiliki lebar proporsional 5.5%");
    assert.ok(html.includes("width: 19.5%"), "Kolom NIK dan No. KK memiliki lebar proporsional 19.5%");
    assert.ok(html.includes("width: 14.5%"), "Kolom Jenis Kelamin memiliki lebar 14.5% agar teks tidak terpotong");
    assert.ok(html.includes("white-space: nowrap"), "Kolom nomor/identitas dilindungi dengan white-space: nowrap");
    assert.ok(html.includes("@media print"), "Layout memiliki styling khusus print");
    assert.ok(html.includes("page-break-inside: avoid"), "Baris tabel dilindungi dari pemotongan halaman horizontal");
    assert.ok(html.includes("display: table-header-group"), "Header tabel berulang otomatis pada halaman berikutnya");
  });

  await t.test("5. Penamaan File PDF Daftar Warga Belum Melakukan Skrining", () => {
    const {
      formatFilenameWargaBelumSkrining,
      formatFilenameWargaBelumSkriningSemuaRw,
      isCanonicalPdfFilename,
      DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX
    } = require("../src/lib/pdf");

    const currentYear = new Intl.DateTimeFormat("id-ID", {
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

    // 1. Format Semua RW
    const fnSemua = formatFilenameWargaBelumSkriningSemuaRw();
    assert.equal(fnSemua, `Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_${currentYear}.pdf`);
    assert.ok(DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX.test(fnSemua));
    assert.ok(isCanonicalPdfFilename(fnSemua));

    // 2. Format RW Tertentu (mis. RW 05 dan RW 01)
    const fnRw05 = formatFilenameWargaBelumSkrining("05");
    assert.equal(fnRw05, `Daftar_Warga_Belum_Melakukan_Skrining_RW_05_${currentYear}.pdf`);
    assert.ok(DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX.test(fnRw05));
    assert.ok(isCanonicalPdfFilename(fnRw05));

    const fnRw01 = formatFilenameWargaBelumSkrining("RW 01");
    assert.equal(fnRw01, `Daftar_Warga_Belum_Melakukan_Skrining_RW_01_${currentYear}.pdf`);
    assert.ok(isCanonicalPdfFilename(fnRw01));

    // 3. Mendukung RW dinamis 2 digit (mis. RW 06) dan menolak format tidak valid (00, 100)
    const fnRw06 = formatFilenameWargaBelumSkrining("06");
    assert.equal(fnRw06, `Daftar_Warga_Belum_Melakukan_Skrining_RW_06_${currentYear}.pdf`);
    assert.ok(DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX.test(fnRw06));
    assert.throws(() => {
      formatFilenameWargaBelumSkrining("00");
    });
    assert.throws(() => {
      formatFilenameWargaBelumSkrining("100");
    });
  });

  await t.test("6. Kriteria Warga Belum Skrining: Inklusi Warga Belum Skrining & Eksklusi Warga Sudah Skrining", () => {
    // Simulasi data warga aktif
    const wargaA = { id: 101, nama: "Warga A", nik: "3201010101010001", rt_rw: "01/01" };
    const wargaB = { id: 102, nama: "Warga B", nik: "3201010101010002", rt_rw: "01/01" };
    const wargaAktifList = [wargaA, wargaB];

    // Skenario 1: Warga A dan Warga B belum melakukan skrining
    let wargaPernahSkriningSet = new Set<number>();
    let belumSkrining = wargaAktifList.filter((w) => !wargaPernahSkriningSet.has(w.id));
    assert.equal(belumSkrining.length, 2);
    assert.ok(belumSkrining.some((w) => w.id === wargaA.id), "Warga A wajib tercantum saat belum skrining");

    // Skenario 2: Warga A telah melakukan skrining (status selesai & tercatat di riwayat 1 tahun terakhir)
    wargaPernahSkriningSet.add(wargaA.id);
    belumSkrining = wargaAktifList.filter((w) => !wargaPernahSkriningSet.has(w.id));
    assert.equal(belumSkrining.length, 1);
    assert.ok(!belumSkrining.some((w) => w.id === wargaA.id), "Warga A wajib hilang/tidak tercantum setelah skrining");
    assert.ok(belumSkrining.some((w) => w.id === wargaB.id), "Warga B yang belum skrining tetap tercantum");
  });

  await t.test("7. Presisi Alignment Center Header Dokumen PDF (Sub-Pixel Center Alignment)", () => {
    const { getTextWidth, STANDAR_DIMENSI_KERTAS_PDF } = require("../src/lib/pdf");
    const pageWidthA4 = STANDAR_DIMENSI_KERTAS_PDF.A4.widthPt; // 595.28 pt

    const headerTexts = [
      { text: "POSYANDU SIDA MUKTI", fontSize: 18, isBold: true },
      { text: "Majasari, Bukateja, Purbalingga, 53382", fontSize: 10, isBold: false },
      { text: "DAFTAR WARGA BELUM MELAKUKAN SKRINING", fontSize: 13, isBold: true },
      { text: "September 2026", fontSize: 10, isBold: false },
      { text: "DAFTAR WARGA BELUM MELAKUKAN SKRINING - RW 05", fontSize: 13, isBold: true }
    ];

    for (const h of headerTexts) {
      const w = getTextWidth(h.text, h.fontSize, h.isBold);
      const x = (pageWidthA4 - w) / 2;
      const visualCenter = x + w / 2;
      // Perbedaan antara visual center teks dan titik tengah kertas wajib < 0.001 pt (sempurna rata tengah)
      assert.ok(
        Math.abs(visualCenter - pageWidthA4 / 2) < 0.001,
        `Teks '${h.text}' harus tepat di tengah halaman (error < 0.001 pt)`
      );
    }

    // Verifikasi pada output biner PDF
    const mockDoc: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      periode: "September 2026",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [[1, "3338092600000016", "Ujiii", "PEREMPUAN", "01/01", "1222222222222222"]],
        alignCols: ["center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date()
    };

    const pdfBytes = generatePdfBinary(mockDoc);
    const pdfStr = Buffer.from(pdfBytes).toString("latin1");

    // Periksa koordinat X dalam stream PDF: identitas "POSYANDU SIDA MUKTI"
    // w ≈ 212.00 pt, X = (595.28 - 212.00) / 2 ≈ 191.64 pt
    const identitasWidth = getTextWidth("POSYANDU SIDA MUKTI", 18, true);
    const expectedIdentitasX = ((pageWidthA4 - identitasWidth) / 2).toFixed(2);
    assert.ok(
      pdfStr.includes(`${expectedIdentitasX} `),
      `PDF binary harus memuat koordinat X ${expectedIdentitasX} untuk POSYANDU SIDA MUKTI`
    );

    // Judul "DAFTAR WARGA BELUM MELAKUKAN SKRINING"
    // w ≈ 311.96 pt, X = (595.28 - 311.96) / 2 ≈ 141.66 pt
    const judulWidth = getTextWidth("DAFTAR WARGA BELUM MELAKUKAN SKRINING", 13, true);
    const expectedJudulX = ((pageWidthA4 - judulWidth) / 2).toFixed(2);
    assert.ok(
      pdfStr.includes(`${expectedJudulX} `),
      `PDF binary harus memuat koordinat X ${expectedJudulX} untuk judul dokumen`
    );

    // Periode "September 2026"
    // w ≈ 73.93 pt, X = (595.28 - 73.93) / 2 ≈ 260.67 pt or 260.68 pt
    const periodeWidth = getTextWidth("September 2026", 10, false);
    const expectedPeriodeX = ((pageWidthA4 - periodeWidth) / 2).toFixed(2);
    assert.ok(
      pdfStr.includes(`${expectedPeriodeX} `),
      `PDF binary harus memuat koordinat X ${expectedPeriodeX} untuk periode dokumen`
    );
  });

  await t.test("8. Penyesuaian Layout Ekspor PDF Warga Belum Skrining (Subjudul Filter RW, Posisi Tanggal, Styling Header Tabel, Hapus Tanda Tangan)", () => {
    const {
      formatSubjudulRwWargaBelumSkrining,
      isWargaBelumSkriningDokumen,
      validateDokumenPdf
    } = require("../src/lib/pdf");

    // 1. Helper formatSubjudulRwWargaBelumSkrining
    assert.equal(formatSubjudulRwWargaBelumSkrining("SEMUA"), "Semua RW");
    assert.equal(formatSubjudulRwWargaBelumSkrining(""), "Semua RW");
    assert.equal(formatSubjudulRwWargaBelumSkrining(null), "Semua RW");
    assert.equal(formatSubjudulRwWargaBelumSkrining("RW 01"), "RW 01");
    assert.equal(formatSubjudulRwWargaBelumSkrining("RW 02"), "RW 02");
    assert.equal(formatSubjudulRwWargaBelumSkrining("RW 03"), "RW 03");
    assert.equal(formatSubjudulRwWargaBelumSkrining("RW 04"), "RW 04");
    assert.equal(formatSubjudulRwWargaBelumSkrining("RW 05"), "RW 05");
    assert.equal(formatSubjudulRwWargaBelumSkrining("05"), "RW 05");

    // 2. Normalisasi Judul & Subjudul pada validateDokumenPdf (backward compatibility)
    const legacyDoc = validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING - RW 01",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: []
      },
      nama_bidan: "Nanda Azahra",
      waktu_ekspor: new Date("2026-10-02T10:00:00Z")
    });
    assert.equal(legacyDoc.judul_dokumen, "DAFTAR WARGA BELUM MELAKUKAN SKRINING");
    assert.equal(legacyDoc.subjudul, "RW 01");

    // 3. Verifikasi Layout Dokumen Warga Belum Skrining RW 01
    const testDocRw01: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      subjudul: "RW 01",
      layout: "warga_belum_skrining",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3201957742433377", "Warga Uji 01", "LAKI_LAKI", "01/01", "3201010101010001"]
        ],
        alignCols: ["center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: "Nanda Azahra",
      waktu_ekspor: new Date("2026-10-02T10:00:00Z")
    };

    assert.ok(isWargaBelumSkriningDokumen(testDocRw01));

    // Verifikasi HTML
    const htmlRw01 = generateHtmlDokumenPdf(testDocRw01);

    const posJudul = htmlRw01.indexOf('id="judul-dokumen"');
    const posSubjudul = htmlRw01.indexOf('id="subjudul-dokumen"');
    const posTanggal = htmlRw01.indexOf('id="tempat-tanggal-ekspor"');
    const posIsi = htmlRw01.indexOf('id="isi-utama"');

    assert.ok(posJudul > 0, "Judul utama harus ada");
    assert.ok(posSubjudul > posJudul, "Subjudul RW harus tepat di bawah judul utama");
    assert.ok(posTanggal > posSubjudul, "Posisi tanggal harus di dalam/di bawah subjudul RW");
    assert.ok(posTanggal < posIsi, "Tanggal harus berada di atas tabel isi");

    // Verifikasi teks judul & subjudul 2 baris
    assert.ok(htmlRw01.includes(">DAFTAR WARGA BELUM MELAKUKAN SKRINING<"));
    assert.ok(htmlRw01.includes("RW 01 | "));
    assert.ok(htmlRw01.includes("2 Oktober 2026"));
    assert.ok(!htmlRw01.includes("Majasari, 2 Oktober 2026"));
    // Tidak boleh memuat teks periode lama "Oktober 2026" tanpa nama tempat
    assert.ok(!htmlRw01.includes('id="periode-dokumen"'));

    // Verifikasi styling header tabel abu-abu terang (#e5e7eb)
    assert.ok(htmlRw01.includes("background-color: #e5e7eb"));

    // Verifikasi tanda tangan bawah dihapus
    assert.ok(!htmlRw01.includes('id="informasi-ekspor-container"'), "Footer tanda tangan bawah harus dihapus");
    assert.ok(!htmlRw01.includes("Nanda Azahra"), "Nama bidan Nanda Azahra tidak boleh muncul di footer");

    // Verifikasi Biner PDF
    const pdfBytesRw01 = generatePdfBinary(testDocRw01);
    assert.ok(pdfBytesRw01 instanceof Uint8Array);
    const pdfStrRw01 = Buffer.from(pdfBytesRw01).toString("latin1");

    assert.ok(pdfStrRw01.includes("DAFTAR WARGA BELUM MELAKUKAN SKRINING"));
    assert.ok(pdfStrRw01.includes("RW 01 | 2 Oktober 2026"));
    assert.ok(!pdfStrRw01.includes("Majasari, 2 Oktober 2026"));
    assert.ok(pdfStrRw01.includes("0.90 0.91 0.92 rg"), "Header tabel harus memiliki fill abu-abu terang #e5e7eb");
    assert.ok(!pdfStrRw01.includes("Nanda Azahra"), "Biner PDF tidak boleh memuat 'Nanda Azahra' di footer");

    // 4. Verifikasi Layout Dokumen Warga Belum Skrining Semua RW
    const testDocSemua: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      subjudul: "Semua RW",
      layout: "warga_belum_skrining",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: []
      },
      nama_bidan: "Nanda Azahra",
      waktu_ekspor: new Date("2026-10-02T10:00:00Z")
    };

    const htmlSemua = generateHtmlDokumenPdf(testDocSemua);
    assert.ok(htmlSemua.includes(">DAFTAR WARGA BELUM MELAKUKAN SKRINING<"));
    assert.ok(htmlSemua.includes("Semua RW | "));
    assert.ok(htmlSemua.includes("2 Oktober 2026"));
    assert.ok(!htmlSemua.includes("Majasari, 2 Oktober 2026"));
    assert.ok(!htmlSemua.includes('id="informasi-ekspor-container"'));

    const pdfBytesSemua = generatePdfBinary(testDocSemua);
    const pdfStrSemua = Buffer.from(pdfBytesSemua).toString("latin1");
    assert.ok(pdfStrSemua.includes("Semua RW | 2 Oktober 2026"));
    assert.ok(!pdfStrSemua.includes("Nanda Azahra"));

    // 5. Verifikasi Subjudul Filter RW & Tanggal Menggunakan Bobot Normal (/F2) Baik A4 Maupun A5
    assert.ok(htmlRw01.includes(".header-subjudul"));
    assert.ok(htmlRw01.includes("font-weight: normal"));
    // A4: menggunakan font reguler /F2 ukuran 11pt dan warna abu-abu
    assert.ok(pdfStrSemua.includes("/F2 11 Tf 0.22 0.25 0.32 rg"), "Subjudul filter & tanggal A4 harus menggunakan /F2 (bobot normal)");
    assert.ok(!pdfStrSemua.includes("/F1 11 Tf 0.07 0.09 0.15 rg"), "Subjudul filter & tanggal tidak boleh bold (/F1)");

    // A5: menggunakan font reguler /F2 ukuran 9.5pt
    const testDocA5: DokumenPdfPosyandu = {
      ...testDocSemua,
      ukuran_kertas: "A5",
    };
    const pdfBytesA5 = generatePdfBinary(testDocA5);
    const pdfStrA5 = Buffer.from(pdfBytesA5).toString("latin1");
    assert.ok(pdfStrA5.includes("Semua RW | 2 Oktober 2026"));
    assert.ok(pdfStrA5.includes("/F2 9.5 Tf 0.22 0.25 0.32 rg"), "Subjudul filter & tanggal A5 harus menggunakan /F2 (bobot normal)");
    assert.ok(!pdfStrA5.includes("/F1 9.5 Tf"), "Subjudul A5 tidak boleh bold (/F1)");
  });

  await t.test("9. Pemformatan Teks Kolom Jenis Kelamin Menjadi Title Case (Perempuan & Laki-Laki)", () => {
    // 1. Verifikasi fungsi unit formatJenisKelaminPdf
    assert.equal(formatJenisKelaminPdf("PEREMPUAN"), "Perempuan");
    assert.equal(formatJenisKelaminPdf("Perempuan"), "Perempuan");
    assert.equal(formatJenisKelaminPdf("perempuan"), "Perempuan");
    assert.equal(formatJenisKelaminPdf("P"), "Perempuan");

    assert.equal(formatJenisKelaminPdf("LAKI_LAKI"), "Laki-Laki");
    assert.equal(formatJenisKelaminPdf("LAKI-LAKI"), "Laki-Laki");
    assert.equal(formatJenisKelaminPdf("Laki-laki"), "Laki-Laki");
    assert.equal(formatJenisKelaminPdf("Laki-Laki"), "Laki-Laki");
    assert.equal(formatJenisKelaminPdf("laki-laki"), "Laki-Laki");
    assert.equal(formatJenisKelaminPdf("L"), "Laki-Laki");

    assert.equal(formatJenisKelaminPdf(null), "-");
    assert.equal(formatJenisKelaminPdf(undefined), "-");
    assert.equal(formatJenisKelaminPdf(""), "-");
    assert.equal(formatJenisKelaminPdf("-"), "-");

    // 2. Verifikasi pada HTML generator
    const testDocJk: DokumenPdfPosyandu = {
      ukuran_kertas: "A4",
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      subjudul: "Semua RW",
      layout: "warga_belum_skrining",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "No. KK"],
        rows: [
          [1, "3201928882088702", "Anak Test 1", "PEREMPUAN", "01/01", "3201010101010012"],
          [2, "3201928882088703", "Anak Test 2", "LAKI_LAKI", "01/01", "3201010101010012"],
          [3, "3201928882088704", "Anak Test 3", "Laki-laki", "01/01", "3201010101010012"]
        ],
        alignCols: ["center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: "Bidan Desa Sida Mukti",
      waktu_ekspor: new Date("2026-10-03T10:00:00Z")
    };

    const html = generateHtmlDokumenPdf(testDocJk);
    assert.ok(html.includes(">Perempuan<"), "Teks PEREMPUAN harus diformat menjadi Perempuan");
    assert.ok(html.includes(">Laki-Laki<"), "Teks LAKI_LAKI harus diformat menjadi Laki-Laki");
    assert.ok(!html.includes(">PEREMPUAN<"), "Tidak boleh menampilkan huruf kapital PEREMPUAN");
    assert.ok(!html.includes(">LAKI_LAKI<"), "Tidak boleh menampilkan huruf kapital LAKI_LAKI");

    // 3. Verifikasi pada binary PDF
    const pdfBytes = generatePdfBinary(testDocJk);
    const pdfStr = Buffer.from(pdfBytes).toString("latin1");
    assert.ok(pdfStr.includes("(Perempuan)"), "PDF binary harus memuat string Perempuan");
    assert.ok(pdfStr.includes("(Laki-Laki)"), "PDF binary harus memuat string Laki-Laki");
    assert.ok(!pdfStr.includes("(PEREMPUAN)"), "PDF binary tidak boleh memuat (PEREMPUAN)");
    assert.ok(!pdfStr.includes("(LAKI_LAKI)"), "PDF binary tidak boleh memuat (LAKI_LAKI)");
  });
});


