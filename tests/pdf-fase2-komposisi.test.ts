// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";

async function runTests() {
  console.log("=== Running Tests: PDF Komposisi dan Layout Dokumen Fase 2 (§3, §4, §5) ===");

  // Import modul lib PDF
  const {
    URUTAN_ELEMEN_BAGIAN_ATAS,
    IDENTITAS_INSTANSI,
    ALAMAT_INSTANSI,
    STANDAR_HEADER_PDF,
    STANDAR_TABEL_PDF,
    POSISI_INFORMASI_EKSPOR,
    formatTanggalEkspor,
    formatBarisTempatTanggalEkspor,
    createInformasiEkspor,
    validateDokumenPdf,
    generateHtmlDokumenPdf,
  } = await import("../src/lib/pdf");

  // ─── Test 1: §3.1 Urutan Elemen Bagian Atas ─────────────────────────────────
  console.log("Test 1: §3.1 — Urutan Elemen Bagian Atas Dokumen");
  assert.deepEqual(
    [...URUTAN_ELEMEN_BAGIAN_ATAS],
    [
      "identitas_instansi",
      "alamat_instansi",
      "garis_pemisah",
      "judul_dokumen",
    ],
    "Urutan elemen bagian atas wajib: 1. Identitas instansi, 2. Alamat instansi, 3. Garis pemisah, 4. Judul dokumen dinamis (§3.1)",
  );
  console.log("  ✓ Test 1 passed: Urutan elemen bagian atas valid sesuai §3.1");

  // ─── Test 2: §3.2 Identitas Instansi ────────────────────────────────────────
  console.log("Test 2: §3.2 — Identitas Instansi (POSYANDU SIDA MUKTI, Besar, Roboto Bold, Rata Tengah)");
  assert.equal(
    IDENTITAS_INSTANSI,
    "POSYANDU SIDA MUKTI",
    "Teks identitas instansi wajib: 'POSYANDU SIDA MUKTI' (§3.2)",
  );
  assert.equal(STANDAR_HEADER_PDF.identitas.teks, "POSYANDU SIDA MUKTI");
  assert.equal(STANDAR_HEADER_PDF.identitas.ukuran, "besar");
  assert.equal(STANDAR_HEADER_PDF.identitas.fontFamily, "Roboto");
  assert.equal(STANDAR_HEADER_PDF.identitas.fontWeight, "bold");
  assert.equal(STANDAR_HEADER_PDF.identitas.textAlign, "center");
  console.log("  ✓ Test 2 passed: Identitas instansi memenuhi seluruh spesifikasi §3.2");

  // ─── Test 3: §3.3 Alamat Instansi ───────────────────────────────────────────
  console.log("Test 3: §3.3 — Alamat Instansi (Majasari, Bukateja, Purbalingga, 53382, Rata Tengah)");
  assert.equal(
    ALAMAT_INSTANSI,
    "Majasari, Bukateja, Purbalingga, 53382",
    "Teks alamat instansi wajib: 'Majasari, Bukateja, Purbalingga, 53382' (§3.3)",
  );
  assert.equal(STANDAR_HEADER_PDF.alamat.teks, "Majasari, Bukateja, Purbalingga, 53382");
  assert.equal(STANDAR_HEADER_PDF.alamat.textAlign, "center");
  console.log("  ✓ Test 3 passed: Alamat instansi memenuhi seluruh spesifikasi §3.3");

  // ─── Test 4: §3.4 Garis Pemisah ─────────────────────────────────────────────
  console.log("Test 4: §3.4 — Garis Pemisah (Batas Identitas & Judul)");
  assert.equal(
    STANDAR_HEADER_PDF.garis_pemisah.posisi,
    "di bawah alamat instansi",
  );
  assert.equal(
    STANDAR_HEADER_PDF.garis_pemisah.fungsi,
    "batas antara bagian identitas instansi dan bagian judul dokumen",
  );
  console.log("  ✓ Test 4 passed: Garis pemisah memenuhi spesifikasi §3.4");

  // ─── Test 5: §3.5 Judul Dokumen Dinamis ─────────────────────────────────────
  console.log("Test 5: §3.5 — Judul Dokumen (Dinamis, Ukuran Sedang, Roboto Bold, Rata Tengah)");
  assert.equal(STANDAR_HEADER_PDF.judul.ukuran, "sedang");
  assert.equal(STANDAR_HEADER_PDF.judul.fontFamily, "Roboto");
  assert.equal(STANDAR_HEADER_PDF.judul.fontWeight, "bold");
  assert.equal(STANDAR_HEADER_PDF.judul.textAlign, "center");
  assert.equal(STANDAR_HEADER_PDF.judul.posisi, "di bawah garis pemisah");

  // Pengujian contoh judul resmi dari Dokumen Sumber §3.5
  const contohJudulResmi = [
    "Jadwal Posyandu",
    "Data Warga Belum Skrining 1 Tahun",
    "Daftar pembagian tugas kader",
  ];
  for (const judul of contohJudulResmi) {
    const doc = validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: judul,
      isi_utama: { tipe: "teks", konten: "Isi contoh" },
      nama_bidan: "Bidan Siti",
    });
    assert.equal(doc.judul_dokumen, judul);
  }

  // Rejection jika judul kosong
  assert.throws(() => {
    validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: "   ",
      isi_utama: { tipe: "teks", konten: "Isi" },
      nama_bidan: "Bidan Siti",
    });
  }, /Judul dokumen wajib berupa teks non-kosong/);

  console.log("  ✓ Test 5 passed: Judul dokumen dinamis dan contoh resmi terverifikasi §3.5");

  // ─── Test 6: §4.1 Struktur Isi Utama (Teks, Daftar, Tabel) ──────────────────
  console.log("Test 6: §4.1 — Fleksibilitas Struktur Isi Utama (Teks, Daftar, Tabel)");
  
  // Tipe teks
  const docTeks = validateDokumenPdf({
    ukuran_kertas: "A4",
    judul_dokumen: "Pengumuman",
    isi_utama: { tipe: "teks", konten: ["Paragraf 1", "Paragraf 2"] },
    nama_bidan: "Bidan Siti",
  });
  assert.equal(docTeks.isi_utama.tipe, "teks");

  // Tipe daftar
  const docDaftar = validateDokumenPdf({
    ukuran_kertas: "A5",
    judul_dokumen: "Daftar Perlengkapan",
    isi_utama: { tipe: "daftar", items: ["Alat ukur tinggi", "Timbangan"], jenis: "bullet" },
    nama_bidan: "Bidan Siti",
  });
  assert.equal(docDaftar.isi_utama.tipe, "daftar");

  // Tipe tabel
  const docTabel = validateDokumenPdf({
    ukuran_kertas: "A4",
    judul_dokumen: "Jadwal Posyandu",
    isi_utama: {
      tipe: "tabel",
      headers: ["No", "Hari", "Tanggal", "Lokasi RW"],
      rows: [["1", "Senin", "9 September 2026", "RW 01"]],
    },
    nama_bidan: "Bidan Siti",
  });
  assert.equal(docTabel.isi_utama.tipe, "tabel");

  // Rejection tipe tidak valid
  assert.throws(() => {
    validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: "Test",
      isi_utama: { tipe: "gambar" },
      nama_bidan: "Bidan Siti",
    });
  }, /Tipe isi utama.*tidak didukung/);

  console.log("  ✓ Test 6 passed: Tiga variasi struktur isi utama didukung penuh §4.1");

  // ─── Test 7: §4.2 Ketentuan Tabel ───────────────────────────────────────────
  console.log("Test 7: §4.2 — Ketentuan Tabel (Border Tunggal 1px Gelap & Header Tebal)");
  assert.equal(STANDAR_TABEL_PDF.borderStyle, "tunggal");
  assert.equal(STANDAR_TABEL_PDF.borderWidth, "1px");
  assert.equal(STANDAR_TABEL_PDF.borderColor, "#1f2937");
  assert.equal(STANDAR_TABEL_PDF.headerFontWeight, "bold");
  assert.ok(STANDAR_TABEL_PDF.headerBackground.length > 0);

  // Validasi tabel tanpa header ditolak
  assert.throws(() => {
    validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: "Tabel Error",
      isi_utama: {
        tipe: "tabel",
        headers: [],
        rows: [],
      },
      nama_bidan: "Bidan Siti",
    });
  }, /Tabel wajib memiliki setidaknya satu header kolom/);

  console.log("  ✓ Test 7 passed: Ketentuan tabel border 1px gelap dan header tebal valid §4.2");

  // ─── Test 8: §5.1 & §5.2 Informasi Tempat, Tanggal, dan Nama Bidan ──────────
  console.log("Test 8: §5.1 & §5.2 — Informasi Ekspor Tempat, Tanggal, & Nama Bidan");
  assert.equal(POSISI_INFORMASI_EKSPOR, "bawah_kanan");

  // Format baris: "Majasari, [Tanggal menyesuaikan waktu ekspor]"
  const waktuUji = new Date(2026, 8, 9, 10, 0, 0); // 9 September 2026
  const tanggalFormat = formatTanggalEkspor(waktuUji);
  assert.equal(tanggalFormat, "9 September 2026");

  const barisFormat = formatBarisTempatTanggalEkspor(waktuUji);
  assert.equal(barisFormat, "Majasari, 9 September 2026");

  // Struktur informasi ekspor lengkap
  const infoEkspor = createInformasiEkspor("Bidan Siti Aminah, Amd.Keb", waktuUji);
  assert.equal(infoEkspor.posisi, "bawah_kanan");
  assert.equal(infoEkspor.baris_tempat_tanggal, "Majasari, 9 September 2026");
  assert.equal(infoEkspor.nama_bidan, "Bidan Siti Aminah, Amd.Keb");

  // Rejection jika nama_bidan kosong
  assert.throws(() => {
    createInformasiEkspor("", waktuUji);
  }, /nama_bidan wajib disertakan/);

  assert.throws(() => {
    validateDokumenPdf({
      ukuran_kertas: "A4",
      judul_dokumen: "Test",
      isi_utama: { tipe: "teks", konten: "halo" },
      nama_bidan: "",
    });
  }, /nama_bidan wajib bersifat dinamis/);

  console.log("  ✓ Test 8 passed: Format 'Majasari, [Tanggal]' dan nama_bidan bawah kanan valid §5.1 & §5.2");

  // ─── Test 9: HTML Layout Generator Output Conformance ───────────────────────
  console.log("Test 9: Verifikasi Generator HTML Layout Dokumen PDF");
  const htmlDoc = generateHtmlDokumenPdf({
    ukuran_kertas: "A4",
    judul_dokumen: "Data Warga Belum Skrining 1 Tahun",
    isi_utama: {
      tipe: "tabel",
      headers: ["NIK", "Nama Warga", "Alamat RT/RW", "Status"],
      rows: [
        ["3303011234560001", "Budi Santoso", "RT 01/RW 02", "Belum Skrining"],
        ["3303011234560002", "Siti Rahayu", "RT 02/RW 02", "Belum Skrining"],
      ],
      alignCols: ["left", "left", "center", "center"],
    },
    nama_bidan: "Bidan Anisa, S.Tr.Keb",
    waktu_ekspor: waktuUji,
  });

  // Verifikasi isi HTML mencakup seluruh elemen §3, §4, §5:
  assert.ok(htmlDoc.includes("POSYANDU SIDA MUKTI"), "Harus memuat identitas instansi");
  assert.ok(htmlDoc.includes("Majasari, Bukateja, Purbalingga, 53382"), "Harus memuat alamat instansi");
  assert.ok(htmlDoc.includes("garis-pemisah"), "Harus memuat garis pemisah");
  assert.ok(htmlDoc.includes("Data Warga Belum Skrining 1 Tahun"), "Harus memuat judul dokumen dinamis");
  assert.ok(htmlDoc.includes("Roboto:wght@400;700"), "Harus memuat font Roboto Bold");
  assert.ok(htmlDoc.includes("text-align: center"), "Header harus rata tengah");
  assert.ok(htmlDoc.includes("border-collapse: collapse"), "Tabel harus border tunggal");
  assert.ok(htmlDoc.includes("1px solid #1f2937"), "Tabel harus border 1px warna gelap");
  assert.ok(htmlDoc.includes("font-weight: 700"), "Header tabel harus tebal");
  assert.ok(htmlDoc.includes("Majasari, 9 September 2026"), "Tempat dan tanggal ekspor harus valid");
  assert.ok(htmlDoc.includes("Bidan Anisa, S.Tr.Keb"), "Harus memuat nama_bidan");
  assert.ok(htmlDoc.includes("justify-content: flex-end"), "Informasi ekspor harus di bawah kanan");

  // Verifikasi urutan elemen atas pada markup HTML:
  const idxIdentitas = htmlDoc.indexOf('id="identitas-instansi"');
  const idxAlamat = htmlDoc.indexOf('id="alamat-instansi"');
  const idxGaris = htmlDoc.indexOf('id="garis-pemisah"');
  const idxJudul = htmlDoc.indexOf('id="judul-dokumen"');
  const idxIsi = htmlDoc.indexOf('id="isi-utama"');
  const idxFooter = htmlDoc.indexOf('id="informasi-ekspor-container"');

  assert.ok(idxIdentitas < idxAlamat, "Identitas harus sebelum Alamat (§3.1)");
  assert.ok(idxAlamat < idxGaris, "Alamat harus sebelum Garis Pemisah (§3.1)");
  assert.ok(idxGaris < idxJudul, "Garis Pemisah harus sebelum Judul Dokumen (§3.1)");
  assert.ok(idxJudul < idxIsi, "Judul harus sebelum Isi Utama");
  assert.ok(idxIsi < idxFooter, "Isi Utama harus sebelum Informasi Ekspor Bawah Kanan");

  console.log("  ✓ Test 9 passed: HTML layout generator mematuhi seluruh struktur dan urutan elemen");

  // ─── Test 10: Server-side Document Builder & Database Resolver ──────────────
  console.log("Test 10: Server-side Resolvers & Document Builders");
  const serverPdf = await import("../src/server/pdf");

  assert.equal(typeof serverPdf.getNamaBidanAktif, "function");
  assert.equal(typeof serverPdf.buildDokumenPdfJadwalPosyandu, "function");
  assert.equal(typeof serverPdf.buildDokumenPdfCustom, "function");
  assert.equal(typeof serverPdf.renderDokumenPdfHtml, "function");

  // Tes buildDokumenPdfCustom dengan parameter eksplisit
  const customDoc = await serverPdf.buildDokumenPdfCustom({
    judul_dokumen: "Daftar pembagian tugas kader",
    isi_utama: {
      tipe: "daftar",
      items: ["Meja Pendaftaran: Kader A", "Meja Pemeriksaan: Kader B"],
    },
    ukuran_kertas: "A5",
    nama_bidan: "Bidan Siti Khodijah",
    waktu_ekspor: waktuUji,
  });

  assert.equal(customDoc.judul_dokumen, "Daftar pembagian tugas kader");
  assert.equal(customDoc.ukuran_kertas, "A5");
  assert.equal(customDoc.nama_bidan, "Bidan Siti Khodijah");
  assert.equal(customDoc.isi_utama.tipe, "daftar");

  const renderedHtml = await serverPdf.renderDokumenPdfHtml(customDoc);
  assert.ok(renderedHtml.includes("Daftar pembagian tugas kader"));
  assert.ok(renderedHtml.includes("Majasari, 9 September 2026"));
  assert.ok(renderedHtml.includes("Bidan Siti Khodijah"));

  console.log("  ✓ Test 10 passed: Server document builder dan renderer berfungsi sempurna");

  console.log("\n=== All Phase 2 PDF Composition & Layout Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
