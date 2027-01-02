// Mock server-only before loading server modules
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import assert from "node:assert/strict";

async function runTests() {
  console.log("=== Running Tests: PDF Foundation & Contract Phase 1 (§1, §2.1, §10, §10.1, §10.2) ===");

  // Import modul lib dan server
  const {
    UKURAN_KERTAS_PDF,
    STANDAR_DIMENSI_KERTAS_PDF,
    STANDAR_MARGIN_PDF,
    isValidUkuranKertasPdf,
    getMarginPdf,
    getMarginPdfPoints,
    NILAI_RW_VALID,
    isValidRw,
    resolveRwFromJadwalPosyandu,
    formatCanonicalPdfFilename,
    isCanonicalPdfFilename,
    parseCanonicalPdfFilename,
    assertCanonicalPdfFilenameFlow,
    KONTRAK_DEPENDENCY_DISTRIBUSI,
  } = await import("../src/lib/pdf");

  // ─── Test 1: §2.1 Standar Ukuran Kertas PDF (A4 dan A5) ─────────────────────
  console.log("Test 1: §2.1 — Standar Ukuran Kertas PDF (A4 dan A5)");
  assert.deepEqual(
    [...UKURAN_KERTAS_PDF],
    ["A4", "A5"],
    "Ukuran kertas yang diperbolehkan wajib tepat ['A4', 'A5'] (§2.1)",
  );

  assert.equal(isValidUkuranKertasPdf("A4"), true);
  assert.equal(isValidUkuranKertasPdf("A5"), true);
  assert.equal(isValidUkuranKertasPdf("A3"), false);
  assert.equal(isValidUkuranKertasPdf("Letter"), false);
  assert.equal(isValidUkuranKertasPdf(""), false);
  assert.equal(isValidUkuranKertasPdf(null), false);
  assert.equal(isValidUkuranKertasPdf(undefined), false);

  // Verifikasi dimensi standar
  assert.equal(STANDAR_DIMENSI_KERTAS_PDF.A4.widthMm, 210);
  assert.equal(STANDAR_DIMENSI_KERTAS_PDF.A4.heightMm, 297);
  assert.equal(STANDAR_DIMENSI_KERTAS_PDF.A5.widthMm, 148);
  assert.equal(STANDAR_DIMENSI_KERTAS_PDF.A5.heightMm, 210);
  console.log("  ✓ Test 1 passed: Standar ukuran kertas A4 & A5 valid");

  // ─── Test 2: §2.1 Standar Margin Dokumen PDF ──────────────────────────────
  console.log("Test 2: §2.1 — Standar Margin Dokumen PDF (A4: 20mm, A5: 15mm)");
  
  // A4 wajib 20 mm pada seluruh sisi
  const marginA4 = getMarginPdf("A4");
  assert.equal(marginA4.top, 20, "Margin top A4 wajib 20 mm");
  assert.equal(marginA4.right, 20, "Margin right A4 wajib 20 mm");
  assert.equal(marginA4.bottom, 20, "Margin bottom A4 wajib 20 mm");
  assert.equal(marginA4.left, 20, "Margin left A4 wajib 20 mm");
  assert.equal(marginA4.unit, "mm");

  // A5 wajib 15 mm pada seluruh sisi
  const marginA5 = getMarginPdf("A5");
  assert.equal(marginA5.top, 15, "Margin top A5 wajib 15 mm");
  assert.equal(marginA5.right, 15, "Margin right A5 wajib 15 mm");
  assert.equal(marginA5.bottom, 15, "Margin bottom A5 wajib 15 mm");
  assert.equal(marginA5.left, 15, "Margin left A5 wajib 15 mm");
  assert.equal(marginA5.unit, "mm");

  // Margin dalam satuan points
  const pointsA4 = getMarginPdfPoints("A4");
  assert.ok(Math.abs(pointsA4.top - 56.69) < 0.1, "Margin A4 points ~ 56.69 pt");
  const pointsA5 = getMarginPdfPoints("A5");
  assert.ok(Math.abs(pointsA5.top - 42.52) < 0.1, "Margin A5 points ~ 42.52 pt");

  assert.equal(STANDAR_MARGIN_PDF.A4.top, 20);
  assert.equal(STANDAR_MARGIN_PDF.A5.top, 15);

  // Rejection jika ukuran kertas tidak valid
  assert.throws(() => {
    getMarginPdf("B5" as unknown as typeof UKURAN_KERTAS_PDF[number]);
  }, /Ukuran kertas tidak valid/);

  console.log("  ✓ Test 2 passed: Standar margin 20mm (A4) dan 15mm (A5) pada seluruh sisi valid");

  // ─── Test 3: §10 Nilai RW Valid dari jadwal_posyandu.rw ───────────────────
  console.log("Test 3: §10 — Nilai RW Valid ('01', '02', '03', '04', '05')");
  assert.deepEqual(
    [...NILAI_RW_VALID],
    ["01", "02", "03", "04", "05"],
    "Nilai RW valid wajib 01, 02, 03, 04, atau 05 (§10)",
  );

  for (const rw of ["01", "02", "03", "04", "05"]) {
    assert.equal(isValidRw(rw), true, `RW ${rw} harus valid`);
    assert.equal(resolveRwFromJadwalPosyandu(rw), rw);
    assert.equal(resolveRwFromJadwalPosyandu({ rw }), rw);
  }

  // Normalisasi 1 digit ("1" -> "01", "5" -> "05")
  assert.equal(resolveRwFromJadwalPosyandu("1"), "01");
  assert.equal(resolveRwFromJadwalPosyandu("2"), "02");
  assert.equal(resolveRwFromJadwalPosyandu("5"), "05");

  // Mendukung RW dinamis 2 digit (01–99)
  for (const dynRw of ["06", "10", "99"]) {
    assert.equal(isValidRw(dynRw), true, `RW ${dynRw} harus valid secara dinamis`);
    assert.equal(resolveRwFromJadwalPosyandu(dynRw), dynRw);
  }

  // Rejection nilai RW tidak valid
  for (const invalidRw of ["00", "100", "rw01", ""]) {
    assert.equal(isValidRw(invalidRw), false, `RW ${invalidRw} harus tidak valid`);
    assert.throws(() => {
      resolveRwFromJadwalPosyandu(invalidRw);
    }, /tidak valid/);
  }

  console.log("  ✓ Test 3 passed: Nilai RW valid dan resolusi jadwal_posyandu.rw berhasil");

  // ─── Test 4: §10 Canonical Filename (Posyandu_Sida_Mukti_RW_{rw}.pdf) ─────
  console.log("Test 4: §10 — Canonical Filename (Posyandu_Sida_Mukti_RW_{rw}.pdf)");
  
  assert.equal(
    formatCanonicalPdfFilename("01"),
    "Posyandu_Sida_Mukti_RW_01.pdf",
  );
  assert.equal(
    formatCanonicalPdfFilename("02"),
    "Posyandu_Sida_Mukti_RW_02.pdf",
  );
  assert.equal(
    formatCanonicalPdfFilename("03"),
    "Posyandu_Sida_Mukti_RW_03.pdf",
  );
  assert.equal(
    formatCanonicalPdfFilename("04"),
    "Posyandu_Sida_Mukti_RW_04.pdf",
  );
  assert.equal(
    formatCanonicalPdfFilename("05"),
    "Posyandu_Sida_Mukti_RW_05.pdf",
  );

  // Dari objek jadwal_posyandu { rw: "03" }
  assert.equal(
    formatCanonicalPdfFilename({ rw: "03" }),
    "Posyandu_Sida_Mukti_RW_03.pdf",
  );

  // Pemeriksaan parser dan regex
  assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_01.pdf"), true);
  assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_05.pdf"), true);
  assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_06.pdf"), true);
  assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_00.pdf"), false);
  assert.equal(isCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_100.pdf"), false);
  assert.equal(isCanonicalPdfFilename("posyandu_sida_mukti_rw_01.pdf"), false);
  assert.equal(isCanonicalPdfFilename("Laporan_Posyandu.pdf"), false);
  assert.equal(isCanonicalPdfFilename("Posyandu_RW_01.pdf"), false);

  assert.deepEqual(
    parseCanonicalPdfFilename("Posyandu_Sida_Mukti_RW_04.pdf"),
    { rw: "04" },
  );
  assert.equal(parseCanonicalPdfFilename("Laporan_Acak.pdf"), null);

  console.log("  ✓ Test 4 passed: Format canonical filename akurat sesuai §10");

  // ─── Test 5: §10 Konsistensi Alur (generation → download → distribution) ──
  console.log("Test 5: §10 — Konsistensi Seluruh Alur & Larangan Mengganti Filename");
  
  const canonicalFile = "Posyandu_Sida_Mukti_RW_02.pdf";
  assert.doesNotThrow(() => {
    assertCanonicalPdfFilenameFlow(canonicalFile, "generation");
  });
  assert.doesNotThrow(() => {
    assertCanonicalPdfFilenameFlow(canonicalFile, "download");
  });
  assert.doesNotThrow(() => {
    assertCanonicalPdfFilenameFlow(canonicalFile, "distribution");
  });

  // Pelanggaran jika pola diganti pada download atau distribution
  assert.throws(() => {
    assertCanonicalPdfFilenameFlow("Download_Laporan_RW_02.pdf", "download");
  }, /Pelanggaran canonical filename pada alur 'download'/);

  assert.throws(() => {
    assertCanonicalPdfFilenameFlow("Share_WhatsApp_RW_02.pdf", "distribution");
  }, /Pelanggaran canonical filename pada alur 'distribution'/);

  console.log("  ✓ Test 5 passed: Konsistensi nama file pada alur ekspor diverifikasi ketat");

  // ─── Test 6: §10.2 Dependency Distribusi dan Fallback Contract ────────────
  console.log("Test 6: §10.2 — Dependency Distribusi & Fallback Contract");
  
  assert.equal(KONTRAK_DEPENDENCY_DISTRIBUSI.dependOnWebShareApi, true);
  assert.equal(KONTRAK_DEPENDENCY_DISTRIBUSI.rwDependencyField, "jadwal_posyandu.rw");
  assert.equal(KONTRAK_DEPENDENCY_DISTRIBUSI.canonicalPattern, "Posyandu_Sida_Mukti_RW_{rw}.pdf");
  assert.deepEqual(
    [...KONTRAK_DEPENDENCY_DISTRIBUSI.fallbackRequiredConditions],
    ["API_NOT_SUPPORTED", "SHARE_FAILED"],
  );

  console.log("  ✓ Test 6 passed: Kontrak dependency distribusi terdefinisi sesuai §10.2");

  // ─── Test 7: Server-side Resolver dengan Database Mocking ─────────────────
  console.log("Test 7: Server-side Resolver untuk jadwal_posyandu");
  const serverPdf = await import("../src/server/pdf");
  assert.equal(typeof serverPdf.getJadwalPosyanduRwById, "function");
  assert.equal(typeof serverPdf.resolveCanonicalPdfFilenameForJadwalId, "function");

  console.log("  ✓ Test 7 passed: Server module terhubung dengan benar");

  console.log("\n=== All Phase 1 PDF Foundation Tests Passed Successfully! ===");
}

runTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
