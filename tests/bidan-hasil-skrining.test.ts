/* eslint-disable @typescript-eslint/no-explicit-any */
import Module from "node:module";
const origLoad = (Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load;
(Module as unknown as { _load: (request: string, parent: unknown, isMain: boolean) => unknown })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === "server-only") return {};
  return origLoad.call(this, request, parent, isMain);
};

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { verifyDatabaseSafety } from "./safety-sensor";
import {
  ANNUAL_SCREENING_FORMS,
  HASIL_SKRINING_FORMS,
  MONTHLY_SCREENING_FORMS,
  extractScreeningFieldValue,
  getScreeningFormColumns,
} from "@/lib/screening-form-definitions";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function assertStandardDocumentHeaderAndNoBrokenFreeze(
  ws: ExcelJS.Worksheet,
  headerTier1Row: number,
  headerTier2Row: number,
  labelContext: string,
  expectRow4Info = true,
): void {
  // Tidak boleh ada freeze pane tak lengkap yang menimbulkan duplikasi kolom A-D
  assert.notEqual(
    ws.views[0]?.state,
    "frozen",
    `${labelContext}: worksheet tidak boleh menggunakan frozen pane tak lengkap`,
  );
  assert.equal(
    ws.views[0]?.showGridLines,
    true,
    `${labelContext}: showGridLines harus aktif seperti Rekapitulasi/Register`,
  );

  // Dua logo simetris (kiri logo_pemkab & kanan logo_posyandu)
  assert.equal(
    ws.getImages().length,
    2,
    `${labelContext}: wajib menyisipkan 2 logo simetris (kiri & kanan)`,
  );

  // Baris 1–3 header dokumen standar
  const c1 = ws.getCell(1, 2);
  const c2 = ws.getCell(2, 2);
  const c3 = ws.getCell(3, 2);

  assert.equal(c1.value, String(c1.value ?? "").toUpperCase(), `${labelContext}: baris 1 wajib huruf kapital`);
  assert.equal(c1.font?.size, 14, `${labelContext}: judul Calibri 14pt`);
  assert.equal(c1.font?.bold, true, `${labelContext}: judul wajib bold`);
  assert.equal(c1.alignment?.horizontal, "center");
  assert.equal(c1.alignment?.vertical, "middle");

  assert.equal(c2.value, "Posyandu Sida Mukti");
  assert.equal(c2.font?.size, 12);
  assert.equal(c2.font?.bold, true);
  assert.equal(c2.alignment?.horizontal, "center");
  assert.equal(c2.alignment?.vertical, "middle");

  assert.equal(c3.value, "Majasari, Bukateja, Purbalingga, 53382");
  assert.equal(c3.font?.size, 10);
  assert.equal(c3.alignment?.horizontal, "center");
  assert.equal(c3.alignment?.vertical, "middle");

  if (expectRow4Info) {
    const c4 = ws.getCell(4, 2);
    assert.equal(c4.font?.size, 10);
    assert.equal(c4.font?.bold, true);
    assert.equal(c4.alignment?.horizontal, "center");
    assert.equal(c4.alignment?.vertical, "middle");
  } else {
    // Dokumen individu: baris 4 adalah spacer tipis tanpa pengulangan nama warga
    const c4 = ws.getCell(4, 2);
    assert.ok(!c4.value, `${labelContext}: baris 4 tidak boleh mengulang identitas warga`);
    assert.equal(ws.getRow(4).height, 10, `${labelContext}: baris 4 wajib spacer tipis`);
  }

  // Header tabel bertingkat: fill #EFEFEF, Calibri bold 10pt hitam, center/middle, wrapText, border #BFBFBF
  for (const rNum of [headerTier1Row, headerTier2Row]) {
    const sampleCell = ws.getCell(rNum, 1);
    const fill = sampleCell.fill as ExcelJS.FillPattern | undefined;
    assert.equal(fill?.fgColor?.argb, "FFEFEFEF", `${labelContext}: header baris ${rNum} wajib fill #EFEFEF`);
    assert.equal(sampleCell.font?.name, "Calibri");
    assert.equal(sampleCell.font?.size, 10);
    assert.equal(sampleCell.font?.bold, true);
    assert.equal(sampleCell.alignment?.horizontal, "center");
    assert.equal(sampleCell.alignment?.vertical, "middle");
    assert.equal(sampleCell.alignment?.wrapText, true);
    assert.equal(sampleCell.border?.top?.color?.argb, "FFBFBFBF");
  }
}

function assertVerticalIndividualIdentityBlock(
  ws: ExcelJS.Worksheet,
  expected: {
    nama: string;
    nik: string;
    noKk: string;
    jenisKelamin: string;
    tanggalLahir: string;
    rtRw: string;
    domisili: string;
    periode: string;
  },
  labelContext: string,
): void {
  const rows: Array<{ row: number; label: string; value: string; isText?: boolean }> = [
    { row: 5, label: "Nama Warga:", value: expected.nama },
    { row: 6, label: "NIK:", value: expected.nik, isText: true },
    { row: 7, label: "No. KK:", value: expected.noKk, isText: true },
    { row: 8, label: "Jenis Kelamin:", value: expected.jenisKelamin },
    { row: 9, label: "Tanggal Lahir:", value: expected.tanggalLahir },
    { row: 10, label: "RT/RW:", value: expected.rtRw },
    { row: 11, label: "Domisili:", value: expected.domisili },
    { row: 12, label: "Periode:", value: expected.periode },
  ];

  for (const item of rows) {
    const labelCell = ws.getCell(item.row, 1);
    const valCell = ws.getCell(item.row, 2);

    assert.equal(labelCell.value, item.label, `${labelContext}: label baris ${item.row}`);
    assert.equal(labelCell.alignment?.horizontal, "left", `${labelContext}: label baris ${item.row} wajib rata kiri`);
    assert.equal(labelCell.font?.bold, true, `${labelContext}: label baris ${item.row} wajib bold`);
    assert.ok(!labelCell.border?.top, `${labelContext}: label baris ${item.row} tanpa border kotak berat`);
    const labelFill = labelCell.fill as ExcelJS.FillPattern | undefined;
    assert.ok(!labelFill?.fgColor?.argb, `${labelContext}: label baris ${item.row} tanpa fill abu-abu tabel`);

    assert.equal(valCell.value, item.value, `${labelContext}: nilai baris ${item.row}`);
    assert.equal(valCell.alignment?.horizontal, "left", `${labelContext}: nilai baris ${item.row} wajib rata kiri`);
    assert.ok(!valCell.border?.top, `${labelContext}: nilai baris ${item.row} tanpa border kotak berat`);
    const valFill = valCell.fill as ExcelJS.FillPattern | undefined;
    assert.ok(!valFill?.fgColor?.argb, `${labelContext}: nilai baris ${item.row} tanpa fill abu-abu tabel`);

    if (item.isText) {
      assert.equal(valCell.numFmt, "@", `${labelContext}: ${item.label} wajib berformat teks '@'`);
      assert.equal(typeof valCell.value, "string", `${labelContext}: ${item.label} wajib bertipe string`);
    }

    assert.equal(
      ws.getRow(item.row).height,
      18,
      `${labelContext}: tinggi baris ${item.row} (${item.label}) wajib seragam 18 untuk data 1 baris`,
    );
  }

  assert.ok(
    (ws.getColumn(1).width ?? 0) >= 19,
    `${labelContext}: lebar kolom A wajib cukup lebar agar 8 label identitas tidak membungkus`,
  );
  assert.equal(ws.getRow(13).height, 10, `${labelContext}: baris 13 wajib spacer sebelum header tabel`);
}

test("Submenu Hasil Skrining: sorting, ekspor massal & individu, header standar, dan UI", async (t) => {
  verifyDatabaseSafety();
  const { default: prisma } = await import("../src/lib/prisma");
  const {
    buildHasilSkriningExcelWorkbook,
    buildIndividualHasilSkriningExcelWorkbook,
    extractRwNumber,
    generateHasilSkriningFilename,
    generateIndividualHasilSkriningFilename,
    getIndividualFormAvailability,
    listHasilSkrining,
  } = await import("../src/server/hasil-skrining");

  await t.test("1. Verifikasi metadata murni 8 form skrining, guard dependsOn & ekstraksi RW", () => {
    assert.equal(HASIL_SKRINING_FORMS.length, 8);
    assert.equal(MONTHLY_SCREENING_FORMS.length, 5);
    assert.deepEqual([...ANNUAL_SCREENING_FORMS], [
      "Form AKS",
      "Form SKILAS",
      "Form Kesehatan Jiwa",
    ]);

    const kjCols = getScreeningFormColumns("Form Kesehatan Jiwa");
    const q1 = kjCols.find((c) => c.key === "q1");
    const q15 = kjCols.find((c) => c.key === "q15");
    assert.ok(q1 && q1.label.includes("Apakah Anda sering merasa sakit kepala?"));
    assert.ok(q15 && q15.label.includes("Pikiran Mengakhiri Hidup"));

    const edukasiYa = kjCols.find((c) => c.key === "edukasi_diberikan")!;
    const edukasiTidak = kjCols.find((c) => c.key === "alasan_edukasi_tidak_diberikan")!;
    const samplePayload = {
      edukasi: "Ya",
      keterangan_edukasi: "Istirahat cukup",
    };
    assert.equal(extractScreeningFieldValue(samplePayload, edukasiYa), "Istirahat cukup");
    assert.equal(extractScreeningFieldValue(samplePayload, edukasiTidak), undefined);

    // Pastikan RW diambil angka setelah "/", bukan RT atau teks mentah
    assert.equal(extractRwNumber("09/02"), 2);
    assert.equal(extractRwNumber("01/05"), 5);
    assert.equal(extractRwNumber("02/10"), 10);
    assert.equal(extractRwNumber(""), -1);
    assert.equal(extractRwNumber(null), -1);
  });

  await t.test("2. Verifikasi pemutusan Data Warga, urutan sidebar, guard API, dan perapihan UI", () => {
    const wargaCards = readRepoFile("src/components/bidan/master-warga/warga-cards-section.tsx");
    assert.ok(!wargaCards.includes("detail_skrining"), "Aksi detail_skrining harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("edit_skrining"), "Aksi edit_skrining harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("ModalDetailSkriningBidan"), "Import/render ModalDetailSkriningBidan harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("ModalEditSkriningBidan"), "Import/render ModalEditSkriningBidan harus dihapus dari Data Warga");
    assert.ok(!wargaCards.includes("hasil-skrining"), "Data Warga tidak boleh memiliki tautan silang ke Hasil Skrining");

    const layout = readRepoFile("src/app/bidan/layout.tsx");
    const idxSasaran = layout.indexOf('label: "Laporan Sasaran"');
    const idxHasil = layout.indexOf('label: "Hasil Skrining"');
    const idxLaporan = layout.indexOf('label: "Laporan"');
    assert.ok(idxSasaran > 0 && idxHasil > idxSasaran && idxLaporan > idxHasil);

    const listApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/route.ts");
    const exportApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/export/route.ts");
    const indStatusApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/individu/route.ts");
    const indExportApi = readRepoFile("src/app/api/bidan/master-warga/hasil-skrining/individu/export/route.ts");
    assert.ok(listApi.includes("requireBidanModule()"));
    assert.ok(exportApi.includes("requireBidanModule()"));
    assert.ok(indStatusApi.includes("requireBidanModule()"));
    assert.ok(indExportApi.includes("requireBidanModule()"));
    assert.ok(indExportApi.includes("getIndividualFormAvailability"), "Export individu wajib validasi ulang kelayakan di backend");
    assert.ok(indExportApi.includes("statusCode = formStatus && !formStatus.isEligible && !formStatus.hasHistory ? 403 : 404"));

    // UI Hasil Skrining Container (termasuk memoization & penundaan polling saat modal terbuka)
    const container = readRepoFile("src/components/bidan/master-warga/hasil-skrining-container.tsx");
    assert.ok(!container.includes("uppercase tracking-wider text-gray-500\">\n                Jenis Form Skrining"));
    assert.ok(container.includes("Jenis Form Skrining"));
    assert.ok(!container.includes("Kunjungan Rutin / Bulanan"), "Badge Kunjungan Rutin / Bulanan wajib dihapus");
    assert.ok(!container.includes("Form Tahunan (1× per Tahun Kalender)"), "Badge Form Tahunan wajib dihapus");
    assert.ok(!container.includes("1 Baris = 1 Kunjungan"), "Badge 1 Baris = 1 Kunjungan wajib dihapus");

    // Tombol ekspor massal wajib berada di dalam MenuHeaderCard.actions dengan label responsif & aria-label/title lengkap
    const headerStartIdx = container.indexOf("<MenuHeaderCard");
    const headerEndIdx = container.indexOf("\n        />", headerStartIdx);
    assert.ok(headerStartIdx !== -1 && headerEndIdx > headerStartIdx, "MenuHeaderCard wajib ditemukan");
    const headerBlock = container.slice(headerStartIdx, headerEndIdx + 11);
    assert.ok(headerBlock.includes("actions={"), "Tombol ekspor massal wajib ditempatkan pada prop actions MenuHeaderCard");
    assert.ok(headerBlock.includes('id="btn-ekspor-excel-hasil-skrining"'), "ID tombol ekspor massal wajib dipertahankan");
    assert.ok(headerBlock.includes("Ekspor Form Ini Untuk Semua Warga"), "Nama tombol ekspor massal lengkap wajib ada pada MenuHeaderCard");
    assert.ok(headerBlock.includes('aria-label="Ekspor Form Ini Untuk Semua Warga"'), "aria-label lengkap tombol ekspor massal wajib tersedia");
    assert.ok(headerBlock.includes('title="Ekspor Form Ini Untuk Semua Warga"'), "title lengkap tombol ekspor massal wajib tersedia");
    assert.ok(headerBlock.includes("Ekspor Excel"), "Label ringkas Ekspor Excel wajib tersedia untuk layar mobile/tablet");
    assert.ok(headerBlock.includes("xl:hidden") && headerBlock.includes("hidden xl:inline"), "Label tombol ekspor massal wajib adaptif pada breakpoint xl");

    // Dropdown Jenis Form Skrining (pengganti 8 tab pill)
    assert.ok(!container.includes("tab-form-"), "8 tombol tab pill lama tab-form-* wajib diganti menjadi dropdown");
    const formSectionStartIdx = container.indexOf('htmlFor="hs-filter-jenis-form"');
    const formSelectStartIdx = container.indexOf('id="hs-filter-jenis-form"');
    const formSelectEndIdx = container.indexOf("</select>", formSelectStartIdx);
    assert.ok(
      formSectionStartIdx !== -1 && formSelectStartIdx > formSectionStartIdx && formSelectEndIdx > formSelectStartIdx,
      "Dropdown Jenis Form Skrining wajib ditemukan",
    );
    const formTriggerBlock = container.slice(formSectionStartIdx, formSelectStartIdx);
    assert.ok(formTriggerBlock.includes("1×/thn"), "Trigger tertutup Jenis Form wajib menampilkan penanda 1×/thn untuk form tahunan");
    assert.ok(formTriggerBlock.includes("{isAnnual && ("), "Penanda 1×/thn pada trigger tertutup hanya muncul pada form tahunan");
    assert.ok(formTriggerBlock.includes("{activeFormCount}"), "Trigger tertutup Jenis Form wajib menampilkan pil jumlah angka");
    const formSelectBlock = container.slice(formSelectStartIdx, formSelectEndIdx + 9);
    assert.ok(formSelectBlock.includes('<optgroup label="Kluster 2"'), "Dropdown Jenis Form wajib memuat optgroup Kluster 2");
    assert.ok(formSelectBlock.includes('<optgroup label="Kluster 3"'), "Dropdown Jenis Form wajib memuat optgroup Kluster 3");
    assert.ok(formSelectBlock.includes("formCounts[f.canonical]"), "Opsi dropdown Jenis Form wajib menampilkan jumlah kunjungan formCounts");
    assert.ok(formSelectBlock.includes("1×/thn"), "Opsi dropdown Jenis Form wajib menandai form tahunan 1×/thn");
    assert.ok(formSelectBlock.includes("onChange={(e) => handleSelectForm(e.target.value)}"), "Dropdown Jenis Form wajib memanggil handleSelectForm");
    assert.ok(!formSelectBlock.includes("filter-select-options"), "Dropdown Jenis Form tidak boleh memakai filter-select-options agar optgroup tetap rata kiri");

    // Grid filter responsif (xl:grid-cols-4 agar tidak terpotong di 1024px) & bentang penuh Urutkan/Sasaran di mobile/tablet
    assert.ok(container.includes("grid grid-cols-2 xl:grid-cols-4 gap-3"), "Baris filter 4 kolom wajib memakai breakpoint xl:grid-cols-4");
    assert.ok(container.includes('showSasaranFilter ? "xl:grid-cols-4" : "xl:grid-cols-3"'), "Baris filter kedua wajib bebas celah kosong untuk 7 maupun 8 filter");
    const sasaranMarkerIdx = container.indexOf("{/* Sasaran Individu");
    const urutkanMarkerIdx = container.indexOf("{/* Urutkan */}");
    assert.ok(sasaranMarkerIdx !== -1 && urutkanMarkerIdx > sasaranMarkerIdx, "Blok filter Sasaran & Urutkan wajib ditemukan");
    const sasaranBlock = container.slice(sasaranMarkerIdx, urutkanMarkerIdx);
    const urutkanBlock = container.slice(urutkanMarkerIdx, urutkanMarkerIdx + 400);
    assert.ok(sasaranBlock.includes("col-span-2 xl:col-span-1"), "Filter Sasaran wajib membentang penuh di mobile/tablet dan 1 kolom di xl");
    assert.ok(urutkanBlock.includes("col-span-2 xl:col-span-1"), "Filter Urutkan wajib membentang penuh di mobile/tablet dan 1 kolom di xl");
    assert.ok(container.includes("flex flex-col items-center justify-center text-center"), "4 KPI card wajib rata tengah");
    assert.ok(!container.includes("md:max-w-lg"), "Search bar wajib melebar penuh hingga sisi kanan");
    assert.ok(container.includes("border-primary bg-primary/5"), "Pilihan cakupan periode aktif modal wajib memakai border-primary");
    assert.ok(container.includes("bg-primary/10 text-primary"), "Ikon hijau modal ekspor wajib selaras dengan primary");
    assert.ok(!container.includes("bg-green-600"), "Aksen aktif tidak boleh lagi memakai bg-green-600");
    assert.ok(!container.includes("border-green-600"), "Aksen aktif tidak boleh lagi memakai border-green-600");
    assert.ok(container.includes("useMemo(\n    () => (detailTarget ? toWargaWithDerived(detailTarget.warga) : null),"), "Objek warga modal detail wajib dimemoisasi");
    assert.ok(container.includes("useMemo(\n    () => (editTarget ? toWargaWithDerived(editTarget.warga) : null),"), "Objek warga modal edit wajib dimemoisasi");
    assert.ok(container.includes("useMemo(\n    () => (exportTarget ? toWargaWithDerived(exportTarget.warga) : null),"), "Objek warga modal ekspor individu wajib dimemoisasi");
    assert.ok(!container.includes("warga={toWargaWithDerived("), "Tidak boleh membentuk objek warga baru inline setiap render");
    assert.ok(!container.includes("exportingRowId"), "State unduh 1-form lama exportingRowId wajib dihapus dari container");
    assert.ok(!container.includes("handleExportIndividual"), "Fungsi unduh 1-form lama handleExportIndividual wajib dihapus dari container");
    assert.ok(container.includes("ModalEksporIndividuSkrining"), "Container wajib merender ModalEksporIndividuSkrining");
    assert.ok(container.includes("onExportRow={(row) => setExportTarget(row)}"), "Tombol Ekspor Form Individu wajib membuka pop-up baru");
    assert.ok(
      container.includes("detailTarget !== null || editTarget !== null || exportTarget !== null"),
      "Status isAnyModalOpen wajib mencakup ketiga modal (detail, edit, dan ekspor individu)",
    );
    assert.ok(container.includes("isAnyModalOpenRef"), "Polling wajib ditunda ketika modal detail/edit/ekspor individu terbuka");
    assert.ok(container.includes("if (isBackground && isAnyModalOpenRef.current)"), "fetchData background wajib melewati eksekusi saat modal terbuka");
    assert.ok(container.includes("if (isTabVisibleRef.current && !isAnyModalOpenRef.current)"), "Timer polling wajib menahan refresh saat modal terbuka");
    assert.ok(container.includes("onSaved={handleEditSaved}"), "Refresh tetap berjalan setelah perubahan disimpan");

    // UI Tabel Hasil Skrining (tanpa ketergantungan exportingRowId, tooltip portal seragam untuk 3 tombol kolom Aksi tanpa title bawaan)
    const table = readRepoFile("src/components/bidan/master-warga/hasil-skrining-table.tsx");
    assert.ok(!table.includes("exportingRowId"), "Tabel tidak boleh bergantung pada prop state unduh 1-form lama exportingRowId");
    assert.ok(table.includes("Ekspor Form Individu"), "Tooltip Ekspor Form Individu wajib ada");
    assert.ok(table.includes('"Lihat Rincian Skrining"'), "Tooltip Lihat Rincian Skrining wajib ada");
    assert.ok(table.includes('"Edit Hasil Skrining"'), "Tooltip Edit Hasil Skrining wajib ada");
    assert.ok(table.includes('"Lihat (Edit terkunci — periode bulan lalu)"'), "Tooltip Edit terkunci bulan lalu wajib ada");
    assert.ok(table.includes("createPortal"), "Tooltip tombol aksi wajib dirender via portal agar bebas stacking context & overflow");
    assert.ok(table.includes("z-[100]"), "Tooltip portal wajib berada di lapisan paling atas");
    assert.ok(table.includes("font-medium leading-snug text-white shadow-lg"), "Gaya font tooltip portal wajib seragam");
    assert.ok(!table.includes("title={tooltipText}"), "Tidak boleh ada tooltip ganda bawaan browser pada tombol ekspor individu");
    assert.ok(!table.includes('title="Lihat Rincian Skrining"'), "Tidak boleh ada atribut title bawaan browser pada tombol Lihat Rincian Skrining");
    assert.ok(!table.includes("title={\n                                isLockedPast"), "Tidak boleh ada atribut title bawaan browser pada tombol Edit Hasil Skrining");
    assert.ok(table.includes("action-tooltip-${activeTooltip.rowId}-${activeTooltip.action}"), "Tooltip portal wajib mendukung ketiga tombol aksi per baris");
    assert.ok(table.includes("aria-describedby={isViewTooltipActive ? viewTooltipId : undefined}"), "Tombol Lihat wajib memiliki aria-describedby");
    assert.ok(table.includes("aria-describedby={isEditTooltipActive ? editTooltipId : undefined}"), "Tombol Edit wajib memiliki aria-describedby");
    assert.ok(table.includes("aria-describedby={isExportTooltipActive ? exportTooltipId : undefined}"), "Tombol Ekspor wajib memiliki aria-describedby");
    assert.ok(table.includes("aria-label="), "Aksesibilitas aria-label wajib tetap ada");
    assert.ok(table.includes('addEventListener("scroll", hideTooltip, true)'), "Tooltip wajib otomatis hilang saat halaman/tabel digulir");
    assert.ok(table.includes('addEventListener("resize", hideTooltip)'), "Tooltip wajib otomatis hilang saat ukuran layar berubah");
    assert.ok(table.includes('e.key === "Escape"'), "Tooltip wajib otomatis hilang saat tombol Esc ditekan");
    assert.ok(table.includes("min-w-[136px]"), "Lebar kolom aksi harus cukup untuk 3 tombol ikon");
    assert.ok(!table.includes("• 1 baris = 1 kunjungan"), "Teks footer • 1 baris = 1 kunjungan wajib dihapus");
    const aksiMarker = "Kolom Aksi Kanan";
    const aksiIdx = table.indexOf(aksiMarker);
    assert.ok(aksiIdx !== -1, `Penanda "${aksiMarker}" wajib ditemukan pada hasil-skrining-table.tsx`);
    const aksiSection = table.slice(aksiIdx);
    assert.ok(!/\btitle=/.test(aksiSection), "Tidak boleh ada atribut title bawaan browser tersisa pada seluruh tombol di kolom Aksi");

    // UI Modal Detail Skrining Bidan (blok ekspor 8 form sudah dipindahkan, stabilisasi primitif tetap utuh)
    const modal = readRepoFile("src/components/bidan/master-warga/modal-detail-skrining-bidan.tsx");
    assert.ok(!modal.includes("Ekspor Excel Individu"), "Blok Ekspor Excel Individu wajib sudah dipindahkan dari modal detail");
    assert.ok(!modal.includes("fetchExportAvailability"), "Fungsi fetchExportAvailability wajib dipindahkan dari modal detail");
    assert.ok(!modal.includes("handleExportIndividualForm"), "Fungsi handleExportIndividualForm wajib dipindahkan dari modal detail");
    assert.ok(!modal.includes("HASIL_SKRINING_FORMS"), "Import HASIL_SKRINING_FORMS wajib dihapus dari modal detail");
    assert.ok(!modal.includes("IndividualFormAvailabilityItem"), "Import IndividualFormAvailabilityItem wajib dihapus dari modal detail");
    assert.ok(!modal.includes("availabilityAbortRef"), "Ref availabilityAbortRef wajib dihapus dari modal detail");
    assert.ok(
      modal.includes("[isOpen, wargaId, initialForm, initialHasilSkriningId, fetchFormHistory]"),
      "Modal Detail wajib memantau kunci primitif wargaId, bukan referensi objek warga",
    );

    // UI Modal Ekspor Excel Individu (pop-up baru tanpa tombol X, hanya tombol Kembali tengah bawah, saring 6 vs 8 form)
    const exportModal = readRepoFile("src/components/bidan/master-warga/modal-ekspor-individu-skrining.tsx");
    assert.ok(exportModal.includes("hideCloseButton"), "Pop-up ekspor individu wajib menyembunyikan tombol X");
    assert.ok(exportModal.includes("closeOnBackdropClick={false}"), "Pop-up ekspor individu tidak boleh ditutup dengan klik area luar");
    assert.ok(exportModal.includes("closeOnEsc={false}"), "Pop-up ekspor individu tidak boleh ditutup dengan tombol Esc");
    assert.ok(exportModal.includes("btn-kembali-ekspor-individu"), "Pop-up ekspor individu wajib memiliki tombol Kembali");
    assert.ok(exportModal.includes("disabled={isDownloading}"), "Tombol Kembali wajib dinonaktifkan selama file Excel sedang diunduh");
    assert.ok(exportModal.includes("flex justify-center"), "Tombol Kembali wajib diletakkan di tengah bawah");
    assert.ok(exportModal.includes("Ekspor Excel Individu ({visibleForms.length} Form Skrining)"), "Judul dinamis 6/8 form wajib sesuai spesifikasi");
    assert.ok(exportModal.includes('isSixForms ? "lg:grid-cols-3" : "lg:grid-cols-4"'), "Grid 6 form wajib 3 kolom dan 8 form wajib 4 kolom pada desktop");
    assert.ok(exportModal.includes("Memeriksa riwayat..."), "Indikator Memeriksa riwayat... wajib dipertahankan");
    assert.ok(exportModal.includes("NikSementaraBadge"), "Identitas singkat warga wajib mendukung badge NIK sementara");
    assert.ok(exportModal.includes("createPortal"), "Tooltip kartu ekspor individu wajib dirender via portal agar tidak terpotong batas pop-up");
    assert.ok(exportModal.includes("z-[100]"), "Tooltip portal pop-up ekspor individu wajib berada di lapisan paling atas");
    const exportCardsSection = exportModal.slice(exportModal.indexOf("Daftar Kartu Form Ekspor Excel Individu"));
    assert.ok(!/\btitle=/.test(exportCardsSection), "Kartu dan tombol pop-up ekspor individu tidak boleh memiliki atribut title bawaan browser");
    assert.ok(exportModal.includes("aria-describedby={isTooltipActive ? tooltipId : undefined}"), "Kartu ekspor individu wajib memiliki aria-describedby");
    assert.ok(exportModal.includes("aria-label="), "Kartu ekspor individu wajib memiliki aria-label");
    assert.ok(exportModal.includes('addEventListener("scroll", hideTooltip, true)'), "Tooltip kartu wajib hilang saat scroll");
    assert.ok(exportModal.includes('addEventListener("resize", hideTooltip)'), "Tooltip kartu wajib hilang saat resize");
    assert.ok(exportModal.includes('e.key === "Escape"'), "Tooltip kartu wajib hilang saat Esc (tanpa menutup pop-up)");
    assert.ok(
      exportModal.includes("[isOpen, wargaId, fetchExportAvailability, hideTooltip]"),
      "Pemicu pemuatan status ketersediaan wajib hanya bereaksi pada perubahan isOpen dan wargaId",
    );
    assert.ok(exportModal.includes("if (controller.signal.aborted) return;"), "Respons pemuatan lama yang sudah dibatalkan wajib diabaikan");

    // UI Modal Edit Skrining Bidan (stabilisasi primitif agar input tidak di-reset / berkedip)
    const editModal = readRepoFile("src/components/bidan/master-warga/modal-edit-skrining-bidan.tsx");
    assert.ok(
      editModal.includes("[isOpen, wargaId, initialForm, initialHasilSkriningId, fetchFormHistory]"),
      "Modal Edit wajib memantau kunci primitif wargaId, bukan referensi objek warga",
    );
    assert.ok(
      editModal.includes("if (controller.signal.aborted) return;"),
      "Modal Edit wajib mengabaikan respons fetch yang sudah dibatalkan",
    );
  });

  await t.test("2b. Verifikasi penyaringan 6 vs 8 form pada pop-up ekspor individu", async () => {
    const { getVisibleIndividualExportForms, shouldShowMaternalExportForms } = await import(
      "../src/components/bidan/master-warga/modal-ekspor-individu-skrining"
    );

    const expectedSixCanonicals = [
      "Form Bayi/Balita/Apras",
      "Form Anak/Remaja",
      "Form Dewasa/Lansia",
      "Form Kesehatan Jiwa",
      "Form SKILAS",
      "Form AKS",
    ];

    // Warga Laki-laki semua usia (dan variasi format jenis_kelamin) -> 6 form
    for (const [jk, usia] of [
      ["LAKI_LAKI", 0],
      ["Laki-Laki", 5],
      ["Laki-laki", 9],
      ["L", 10],
      ["LAKI_LAKI", 17],
      ["Laki-Laki", 35],
      ["LAKI_LAKI", 68],
    ] as const) {
      assert.equal(shouldShowMaternalExportForms({ jenis_kelamin: jk, usia }), false);
      const forms = getVisibleIndividualExportForms({ jenis_kelamin: jk, usia });
      assert.deepEqual(
        forms.map((f) => f.canonical),
        expectedSixCanonicals,
        `Laki-laki (${jk}, ${usia} thn) wajib hanya menampilkan 6 form`,
      );
    }

    // Warga Perempuan usia < 10 tahun -> 6 form
    for (const [jk, usia] of [
      ["PEREMPUAN", 0],
      ["Perempuan", 4],
      ["P", 6],
      ["PEREMPUAN", 9],
    ] as const) {
      assert.equal(shouldShowMaternalExportForms({ jenis_kelamin: jk, usia }), false);
      const forms = getVisibleIndividualExportForms({ jenis_kelamin: jk, usia });
      assert.deepEqual(
        forms.map((f) => f.canonical),
        expectedSixCanonicals,
        `Perempuan usia < 10 (${jk}, ${usia} thn) wajib hanya menampilkan 6 form`,
      );
    }

    // Warga Perempuan usia >= 10 tahun -> 8 form
    for (const [jk, usia] of [
      ["PEREMPUAN", 10],
      ["Perempuan", 15],
      ["P", 28],
      ["PEREMPUAN", 59],
      ["Perempuan", 60],
      ["PEREMPUAN", 75],
    ] as const) {
      assert.equal(shouldShowMaternalExportForms({ jenis_kelamin: jk, usia }), true);
      const forms = getVisibleIndividualExportForms({ jenis_kelamin: jk, usia });
      assert.equal(forms.length, 8, `Perempuan usia >= 10 (${jk}, ${usia} thn) wajib menampilkan 8 form`);
      assert.ok(forms.some((f) => f.canonical === "Form Ibu Hamil"));
      assert.ok(forms.some((f) => f.canonical === "Form Ibu Nifas/Menyusui"));
    }
  });

  await t.test("2c. Verifikasi regresi tampilan teks penuh header & sel teks panjang pada seluruh 8 form skrining", async () => {
    const React = (await import("react")).default;
    const { renderToStaticMarkup } = await import("react-dom/server");
    const { HasilSkriningTable } = await import(
      "../src/components/bidan/master-warga/hasil-skrining-table"
    );

    const tableSrc = readRepoFile("src/components/bidan/master-warga/hasil-skrining-table.tsx");
    assert.ok(!tableSrc.includes("{col.shortLabel}"), "Header tabel wajib memakai col.label penuh, bukan col.shortLabel");
    assert.ok(tableSrc.includes("{col.label}"), "Header tabel wajib merender teks pertanyaan penuh col.label");
    assert.ok(!tableSrc.includes("underline decoration-dotted"), "Indikator garis bawah titik-titik pemotongan header wajib dihapus");
    assert.ok(!tableSrc.includes("cursor-help"), "Kursor help akibat pemotongan header wajib dihapus");
    assert.ok(!tableSrc.includes("line-clamp-2"), "Pembatasan 2 baris (line-clamp-2) pada sel teks panjang wajib dihapus");
    assert.ok(tableSrc.includes("whitespace-pre-line"), "Isi sel textarea wajib menjaga baris baru (whitespace-pre-line)");
    assert.ok(tableSrc.includes("sticky top-0"), "Sticky vertikal header atas (thead) wajib tetap terjaga");
    assert.ok(!tableSrc.includes("sticky left-0"), "Sticky horizontal kolom No wajib sudah dilepas");
    assert.ok(!tableSrc.includes("sticky left-12"), "Sticky horizontal kolom Nama Warga / NIK wajib sudah dilepas");
    assert.ok(!tableSrc.includes("sticky right-0"), "Sticky horizontal kolom Aksi wajib sudah dilepas");
    assert.ok(!tableSrc.includes("shadow-[4px_0_8px_-4px_"), "Bayangan tepi beku kiri bekas sticky wajib sudah dihapus");
    assert.ok(!tableSrc.includes("shadow-[-4px_0_8px_-4px_"), "Bayangan tepi beku kanan bekas sticky wajib sudah dihapus");
    assert.ok(tableSrc.includes("← Geser kanan/kiri →"), "Petunjuk geser horizontal wajib tersedia");
    assert.ok(!tableSrc.includes("hidden sm:inline font-medium text-gray-600"), "Petunjuk geser horizontal wajib ikut terlihat di layar mobile");

    // Pastikan buildShortColumnLabel & aturan dependsOn Form Kesehatan Jiwa tidak berubah
    const kjAllCols = getScreeningFormColumns("Form Kesehatan Jiwa");
    const kjQ1 = kjAllCols.find((c) => c.key === "q1")!;
    const kjQ15 = kjAllCols.find((c) => c.key === "q15")!;
    assert.equal(kjQ1.shortLabel, "Q1", "Fungsi pemendek label tidak boleh diubah");
    assert.equal(kjQ15.shortLabel, "Q15", "Fungsi pemendek label tidak boleh diubah");

    const kjEdukasiYa = kjAllCols.find((c) => c.key === "edukasi_diberikan")!;
    const kjEdukasiTidak = kjAllCols.find((c) => c.key === "alasan_edukasi_tidak_diberikan")!;
    const kjRujukYa = kjAllCols.find((c) => c.key === "rujukan_diberikan")!;
    const kjRujukTidak = kjAllCols.find((c) => c.key === "alasan_rujukan_tidak_diberikan")!;
    const kjPayloadTidakYa = {
      edukasi: "Tidak",
      alasan_edukasi_tidak_diberikan: "Warga sedang terburu-buru.\nAkan dijadwalkan ulang bulan depan.",
      rujuk: "Ya",
      rujukan_diberikan: "Rujuk ke Puskesmas Bukateja\nBawa buku KIA dan kartu identitas.",
    };
    assert.equal(extractScreeningFieldValue(kjPayloadTidakYa, kjEdukasiYa), undefined);
    assert.equal(
      extractScreeningFieldValue(kjPayloadTidakYa, kjEdukasiTidak),
      "Warga sedang terburu-buru.\nAkan dijadwalkan ulang bulan depan.",
    );
    assert.equal(
      extractScreeningFieldValue(kjPayloadTidakYa, kjRujukYa),
      "Rujuk ke Puskesmas Bukateja\nBawa buku KIA dan kartu identitas.",
    );
    assert.equal(extractScreeningFieldValue(kjPayloadTidakYa, kjRujukTidak), undefined);

    const longEdukasiText =
      "Edukasi baris pertama mengenai pola makan seimbang dan hidrasi harian yang cukup.\nEdukasi baris kedua mengenai jadwal kontrol ulang dan tanda bahaya yang harus diwaspadai.";
    const longRujukText =
      "Rujukan baris pertama ke Puskesmas Bukateja untuk pemeriksaan lanjutan oleh dokter.\nRujukan baris kedua untuk membawa KTP, KK, serta catatan pemantauan Posyandu.";
    const longPmtText = "Bubur kacang hijau 1 mangkuk penuh\nTelur rebus 1 butir setiap pagi selama 14 hari.";
    const longGejalaText = "Demam ringan sejak 3 hari lalu disertai batuk kering.\nNafsu makan sedikit menurun saat malam hari.";

    const decodeHtml = (raw: string) =>
      raw
        .replaceAll("&amp;", "&")
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&quot;", '"')
        .replaceAll("&#x27;", "'");

    for (const formMeta of HASIL_SKRINING_FORMS) {
      const cols = getScreeningFormColumns(formMeta.canonical);
      const compactCols = cols.filter((c) => c.isCompact);

      // Mode Ringkas wajib memuat edukasi, keterangan/alasan edukasi, rujuk, dan keterangan/alasan rujukan
      assert.ok(compactCols.some((c) => c.key === "edukasi"), `${formMeta.canonical}: mode Ringkas wajib memuat kolom edukasi`);
      assert.ok(compactCols.some((c) => c.key === "rujuk"), `${formMeta.canonical}: mode Ringkas wajib memuat kolom rujuk`);

      if (formMeta.canonical === "Form Kesehatan Jiwa") {
        for (const key of [
          "edukasi_diberikan",
          "alasan_edukasi_tidak_diberikan",
          "rujukan_diberikan",
          "alasan_rujukan_tidak_diberikan",
        ]) {
          assert.ok(
            compactCols.some((c) => c.key === key),
            `Form Kesehatan Jiwa mode Ringkas wajib memuat ${key}`,
          );
        }
      } else if (formMeta.canonical === "Form Bayi/Balita/Apras") {
        assert.ok(compactCols.some((c) => c.key === "deskripsi_edukasi"));
        assert.ok(compactCols.some((c) => c.key === "deskripsi_rujuk"));
      } else {
        assert.ok(compactCols.some((c) => c.key === "keterangan_edukasi"));
        assert.ok(compactCols.some((c) => c.key === "keterangan_rujuk"));
      }

      const payload: Record<string, unknown> =
        formMeta.canonical === "Form Kesehatan Jiwa"
          ? {
              q1: 1,
              q15: 0,
              skor: 1,
              label_skor: "<=5",
              edukasi: "Ya",
              edukasi_diberikan: longEdukasiText,
              rujuk: "Tidak",
              alasan_rujukan_tidak_diberikan: longRujukText,
            }
          : formMeta.canonical === "Form Bayi/Balita/Apras"
            ? {
                mt_pangan_lokal: "Ya",
                gejala_sakit: "Ya",
                deskripsi_gejala_sakit: longGejalaText,
                edukasi: "Ya",
                deskripsi_edukasi: longEdukasiText,
                rujuk: "Ya",
                deskripsi_rujuk: longRujukText,
              }
            : formMeta.canonical === "Form Ibu Hamil"
              ? {
                  ibu_hamil_mendapatkan_pmt: "Ya",
                  komposisi_jumlah_porsi_pmt: longPmtText,
                  edukasi: "Ya",
                  keterangan_edukasi: longEdukasiText,
                  rujuk: "Ya",
                  keterangan_rujuk: longRujukText,
                }
              : formMeta.canonical === "Form AKS"
                ? {
                    total_skor: 16,
                    tingkat_ketergantungan: "Ringan (R=12-19)",
                    penggunaan_wc:
                      "Skor 1: Perlu pertolongan pada beberapa kegiatan tetapi dapat mengerjakan sendiri beberapa kegiatan yang lain",
                    edukasi: "Ya",
                    keterangan_edukasi: longEdukasiText,
                    rujuk: "Ya",
                    keterangan_rujuk: longRujukText,
                  }
                : {
                    edukasi: "Ya",
                    keterangan_edukasi: longEdukasiText,
                    rujuk: "Ya",
                    keterangan_rujuk: longRujukText,
                  };

      const dummyRow = {
        hasilSkriningId: 999999,
        riwayatPendaftaranId: 888888,
        tanggalKunjungan: "2026-12-23",
        waktuSelesai: null,
        kategoriFormSkrining: formMeta.canonical,
        kesimpulanRujukan: formMeta.canonical !== "Form Kesehatan Jiwa",
        indikatorTbcPositif: false,
        payloadJawaban: payload,
        sasaranSaatDaftar: formMeta.sasaranOptions[0] ?? "Dewasa",
        warga: {
          id: 777777,
          nama: "Warga Uji Tampilan",
          nik: "3303010101900001",
          no_kk: "3303010101900002",
          jenis_kelamin: "Perempuan",
          tanggal_lahir: "1990-01-01",
          usia: 36,
          rt_rw: "01/01",
          domisili: "Warga Asli",
          status_keaktifan_warga: "AKTIF",
          sasaran_individu: "Dewasa",
          is_nik_sementara: false,
        },
      };

      for (const mode of ["compact", "full"] as const) {
        const html = renderToStaticMarkup(
          React.createElement(HasilSkriningTable, {
            kategoriForm: formMeta.canonical,
            items: [dummyRow as any],
            total: 1,
            isLoading: false,
            isLoadingMore: false,
            hasMore: false,
            columnMode: mode,
            onColumnModeChange: () => {},
            onLoadMore: () => {},
            onViewRow: () => {},
            onEditRow: () => {},
            onExportRow: () => {},
          }),
        );
        const textHtml = decodeHtml(html);
        const expectedCols = mode === "compact" ? compactCols : cols;

        for (const col of expectedCols) {
          assert.ok(
            textHtml.includes(col.label),
            `${formMeta.canonical} (${mode}): header wajib menampilkan label penuh "${col.label}"`,
          );
          if (col.shortLabel !== col.label && col.shortLabel.endsWith("…")) {
            assert.ok(
              !textHtml.includes(`>${col.shortLabel}<`),
              `${formMeta.canonical} (${mode}): header tidak boleh menampilkan label terpotong "${col.shortLabel}"`,
            );
          }
          if (/^q\d{1,2}$/i.test(col.key)) {
            assert.ok(
              !textHtml.includes(`>${col.shortLabel}<`),
              `${formMeta.canonical} (${mode}): header SRQ-20 tidak boleh tampil sebagai kode "${col.shortLabel}"`,
            );
          }
        }

        // Pastikan teks keterangan edukasi & rujukan tampil penuh beserta baris barunya
        assert.ok(
          textHtml.includes(longEdukasiText),
          `${formMeta.canonical} (${mode}): teks edukasi multi-baris wajib tampil penuh`,
        );
        assert.ok(
          textHtml.includes(longRujukText),
          `${formMeta.canonical} (${mode}): teks rujukan multi-baris wajib tampil penuh`,
        );
        assert.ok(!html.includes("line-clamp-2"), `${formMeta.canonical} (${mode}): tidak boleh ada line-clamp-2`);

        if (mode === "full" && formMeta.canonical === "Form Ibu Hamil") {
          assert.ok(textHtml.includes(longPmtText), "Form Ibu Hamil (full): komposisi porsi PMT wajib tampil penuh");
        }
        if (mode === "full" && formMeta.canonical === "Form Bayi/Balita/Apras") {
          assert.ok(textHtml.includes(longGejalaText), "Form Bayi/Balita/Apras (full): deskripsi gejala sakit wajib tampil penuh");
        }
        if (mode === "full" && formMeta.canonical === "Form AKS") {
          assert.ok(
            textHtml.includes(
              "Skor 1: Perlu pertolongan pada beberapa kegiatan tetapi dapat mengerjakan sendiri beberapa kegiatan yang lain",
            ),
            "Form AKS (full): opsi panjang Barthel Index wajib tampil penuh",
          );
        }
      }
    }
  });

  await t.test("3. Pengujian penuh sorting, Excel massal, Excel individu (bulanan & tahunan), serta blokir/tooltip di sida_mukti_test", async () => {
    const suffix = String(Date.now()).slice(-6);
    const nikLansia = `3303990101${suffix}`;
    const nikRemaja = `3303990202${suffix}`;
    const nikIbu = `3303990303${suffix}`;
    const testNiks = [nikLansia, nikRemaja, nikIbu];
    const createdWargaIds: number[] = [];
    const createdPendaftaranIds: number[] = [];
    const createdSkriningIds: number[] = [];

    try {
      // 1. Warga Lansia laki-laki (65+ thn)
      const wargaLansia = await prisma.master_warga.create({
        data: {
          nik: nikLansia,
          nama: `ZZ_HS_TEST_BUDI_${suffix}`,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(1955, 4, 10)),
          no_kk: `3303880101${suffix}`,
          status_keluarga: "KEPALA_KELUARGA",
          status_pernikahan: "KAWIN",
          rt_rw: "01/05",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(wargaLansia.id);

      // 2. Warga Remaja (lahir 2014 -> usia 12 tahun di 2026) yang pernah punya riwayat Bayi/Balita/Apras
      const wargaRemaja = await prisma.master_warga.create({
        data: {
          nik: nikRemaja,
          nama: `ZZ_HS_TEST_ANDI_${suffix}`,
          jenis_kelamin: "LAKI_LAKI",
          tanggal_lahir: new Date(Date.UTC(2014, 2, 15)),
          no_kk: `3303880202${suffix}`,
          status_keluarga: "ANAK",
          status_pernikahan: "BELUM_KAWIN",
          rt_rw: "09/02",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(wargaRemaja.id);

      // 3. Warga Perempuan lansia (66 thn, Pindah) — uji riwayat tahunan & status pindah
      const wargaSiti = await prisma.master_warga.create({
        data: {
          nik: nikIbu,
          nama: `ZZ_HS_TEST_SITI_${suffix}`,
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date(Date.UTC(1960, 6, 20)),
          no_kk: `3303880303${suffix}`,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "02/03",
          domisili: "WARGA_LUAR",
          status_keaktifan_warga: "PINDAH",
        },
      });
      createdWargaIds.push(wargaSiti.id);

      // Pendaftaran untuk uji sorting descending: Tanggal -> RW (rt_rw_saat_daftar!) -> Waktu Selesai
      // Pada 2026-12-18 ada 4 kunjungan:
      //   - A: rt_rw_saat_daftar "01/05", waktu_selesai 10:30 WIB (harus #1)
      //   - B: rt_rw_saat_daftar "02/05", waktu_selesai 09:00 WIB (harus #2)
      //   - C: rt_rw_saat_daftar "03/05", waktu_selesai null (harus #3, fallback null di bawah non-null)
      //   - D: rt_rw_saat_daftar "09/02", waktu_selesai 11:59 WIB (harus #4 karena RW 02 < RW 05 meski RT 09 > RT 03!)
      const regSort1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaLansia.id,
          rt_rw_saat_daftar: "01/05",
          nomor_antrean: "K3-01",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 18)),
          waktu_selesai: new Date("2026-12-18T03:30:00.000Z"), // 10:30 WIB
        },
      });
      const regSort2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaSiti.id,
          rt_rw_saat_daftar: "02/05",
          nomor_antrean: "K3-02",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 18)),
          waktu_selesai: new Date("2026-12-18T02:00:00.000Z"), // 09:00 WIB
        },
      });
      const regSort3 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRemaja.id,
          rt_rw_saat_daftar: "03/05",
          nomor_antrean: "K3-03",
          sasaran_saat_daftar: "Remaja",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 18)),
          waktu_selesai: null,
        },
      });
      const regSort4 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaSiti.id,
          rt_rw_saat_daftar: "09/02",
          nomor_antrean: "K3-04",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 17)),
          waktu_selesai: new Date("2026-12-17T04:59:00.000Z"),
        },
      });
      const regNov2026 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaLansia.id,
          rt_rw_saat_daftar: "01/05",
          nomor_antrean: "K3-91",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 10, 15)),
        },
      });
      const reg2025 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaSiti.id,
          rt_rw_saat_daftar: "02/03",
          nomor_antrean: "K3-93",
          sasaran_saat_daftar: "Lansia",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2025, 9, 12)),
        },
      });
      // Riwayat historis Bayi/Balita/Apras untuk wargaRemaja (lintas tahun & >1 kunjungan di Maret 2020)
      const regBba2019 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRemaja.id,
          rt_rw_saat_daftar: "09/02",
          nomor_antrean: "K2-01",
          sasaran_saat_daftar: "Apras",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2019, 4, 10)),
        },
      });
      const regBba2020Mar1 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRemaja.id,
          rt_rw_saat_daftar: "09/02",
          nomor_antrean: "K2-02",
          sasaran_saat_daftar: "Apras",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2020, 2, 5)),
        },
      });
      const regBba2020Mar2 = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRemaja.id,
          rt_rw_saat_daftar: "09/02",
          nomor_antrean: "K2-03",
          sasaran_saat_daftar: "Apras",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2020, 2, 22)),
        },
      });
      createdPendaftaranIds.push(
        regSort1.id,
        regSort2.id,
        regSort3.id,
        regSort4.id,
        regNov2026.id,
        reg2025.id,
        regBba2019.id,
        regBba2020Mar1.id,
        regBba2020Mar2.id,
      );

      // ── Data Form Dewasa/Lansia untuk uji sorting (tanggal -> RW rt_rw_saat_daftar -> waktu_selesai) ──
      // Gunakan 3 warga pada tanggal sama 2026-12-18 (untuk mematuhi unique constraint per warga+tanggal+form)
      const hsDl1 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regSort1.id,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: {
            berat_badan: 71,
            tinggi_badan: 165,
            imt: 26.1,
            imt_klasifikasi: "Gemuk",
            batuk_terus_menerus: "Ya",
            demam_lebih_2_minggu: "Ya",
            rujuk: "Ya",
            keterangan_rujuk: "Puskesmas",
          },
          kesimpulan_rujukan: true,
          indikator_tbc_positif: true,
        },
      });
      const hsDl2 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regSort2.id,
          warga_id: wargaSiti.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 58, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsDl3 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regSort3.id,
          warga_id: wargaRemaja.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 45, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      // Buat 1 lagi kunjungan wargaSiti di tanggal 2026-12-17 dengan rt_rw_saat_daftar "09/02"
      const hsDl4 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regSort4.id,
          warga_id: wargaSiti.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 17)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 59, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      // Kunjungan lama wargaLansia di November 2026
      const hsDlNov = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regNov2026.id,
          warga_id: wargaLansia.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 10, 15)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 70, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      // Buat 1 tambahan warga sementara untuk menguji prioritas RW (09/02 vs 01/05) pada TANGGAL YANG SAMA (2026-12-18)
      const nikRwTest = `3303990404${suffix}`;
      testNiks.push(nikRwTest);
      const wargaRwTest = await prisma.master_warga.create({
        data: {
          nik: nikRwTest,
          nama: `ZZ_HS_TEST_RW_${suffix}`,
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date(Date.UTC(1985, 1, 1)),
          no_kk: `3303880404${suffix}`,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "09/02",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(wargaRwTest.id);
      const regRw02SameDay = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaRwTest.id,
          rt_rw_saat_daftar: "09/02", // RT lebih besar (09), RW lebih kecil (02)
          nomor_antrean: "K3-05",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 18)),
          waktu_selesai: new Date("2026-12-18T05:00:00.000Z"), // 12:00 WIB (paling siang!)
        },
      });
      createdPendaftaranIds.push(regRw02SameDay.id);
      const hsDlRw02 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regRw02SameDay.id,
          warga_id: wargaRwTest.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 52, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      // Form Tahunan Kesehatan Jiwa lintas 2 tahun untuk wargaSiti (2025 & 2026)
      const hsKj2025 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: reg2025.id,
          warga_id: wargaSiti.id,
          tanggal_kunjungan: new Date(Date.UTC(2025, 9, 12)),
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: {
            q1: 1,
            q15: 0,
            skor: 1,
            label_skor: "<=5",
            edukasi: "Ya",
            edukasi_diberikan: "Edukasi tidur cukup",
            rujuk: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsKj2026 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regSort2.id,
          warga_id: wargaSiti.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 18)),
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: {
            q1: 1,
            q2: 1,
            q15: 0,
            skor: 2,
            label_skor: "<=5",
            rujuk: "Tidak",
          },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      // Form Bulanan historis Bayi/Balita/Apras untuk wargaRemaja:
      // 1 kunjungan di 2019, 2 kunjungan di bulan Maret 2020
      const hsBba2019 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regBba2019.id,
          warga_id: wargaRemaja.id,
          tanggal_kunjungan: new Date(Date.UTC(2019, 4, 10)),
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 16.5, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsBba2020Mar1 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regBba2020Mar1.id,
          warga_id: wargaRemaja.id,
          tanggal_kunjungan: new Date(Date.UTC(2020, 2, 5)),
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 17.8, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      const hsBba2020Mar2 = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regBba2020Mar2.id,
          warga_id: wargaRemaja.id,
          tanggal_kunjungan: new Date(Date.UTC(2020, 2, 22)),
          kategori_form_skrining: "Form Bayi/Balita/Apras",
          payload_jawaban: { berat_badan: 18.2, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });

      createdSkriningIds.push(
        hsDl1.id,
        hsDl2.id,
        hsDl3.id,
        hsDl4.id,
        hsDlNov.id,
        hsDlRw02.id,
        hsKj2025.id,
        hsKj2026.id,
        hsBba2019.id,
        hsBba2020Mar1.id,
        hsBba2020Mar2.id,
      );

      // ── A. Verifikasi sorting tabel default (terbaru): Tanggal DESC -> RW (rt_rw_saat_daftar) DESC -> Waktu Selesai DESC ──
      const resSorted = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: "ZZ_HS_TEST_",
      });
      assert.deepEqual(
        resSorted.items.map((it) => it.hasilSkriningId),
        [hsDl1.id, hsDl2.id, hsDl3.id, hsDlRw02.id, hsDl4.id, hsDlNov.id],
        "Urutan default wajib: Tanggal DESC -> RW (rt_rw_saat_daftar) DESC -> Waktu Selesai DESC (null di bawah non-null)",
      );

      // Pastikan dropdown Urutkan manual (terlama & A-Z) tetap bekerja
      const resOldest = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: "ZZ_HS_TEST_",
        sort: "terlama",
      });
      assert.equal(resOldest.items[0]?.hasilSkriningId, hsDlNov.id);

      const resAz = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: "ZZ_HS_TEST_",
        sort: "az",
      });
      assert.equal(resAz.items[0]?.warga.id, wargaRemaja.id, "Nama ANDI harus paling awal pada sort A-Z");

      // Verifikasi KPI & 1 baris = 1 kunjungan untuk wargaLansia (2 kunjungan)
      const resLansia = await listHasilSkrining({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: `ZZ_HS_TEST_BUDI_${suffix}`,
      });
      assert.equal(resLansia.total, 2);
      assert.equal(resLansia.kpi.totalKunjungan, 2);
      assert.equal(resLansia.kpi.wargaUnik, 1);
      assert.equal(resLansia.kpi.perluRujukan, 1);
      assert.equal(resLansia.kpi.gejalaTbcPositif, 1);

      // ── B. Verifikasi Excel Massal: sorting, logo, header #EFEFEF, tanpa frozen pane duplikat kolom ──
      const dlExcel = await buildHasilSkriningExcelWorkbook({
        kategoriForm: "Form Dewasa/Lansia",
        tahun: 2026,
        bulan: "ALL",
        q: "ZZ_HS_TEST_",
      });
      assert.equal(dlExcel.sheetCount, 12);
      assert.equal(dlExcel.workbook.worksheets[0]?.name, "Januari");
      assert.equal(dlExcel.workbook.worksheets[11]?.name, "Desember");

      const bufDl = await dlExcel.workbook.xlsx.writeBuffer();
      const loadedDl = new ExcelJS.Workbook();
      await loadedDl.xlsx.load(bufDl);
      const decSheet = loadedDl.getWorksheet("Desember")!;
      assertStandardDocumentHeaderAndNoBrokenFreeze(decSheet, 6, 7, "Massal Dewasa/Lansia Desember");

      // Urutan baris di Excel Desember (baris 8–12) harus identik dengan tabel pratinjau!
      assert.equal(decSheet.getCell(8, 5).value, nikLansia); // 18 Des, RW 05, 10:30 WIB
      assert.equal(decSheet.getCell(8, 5).numFmt, "@");
      assert.equal(decSheet.getCell(9, 5).value, nikIbu); // 18 Des, RW 05, 09:00 WIB
      assert.equal(decSheet.getCell(10, 5).value, nikRemaja); // 18 Des, RW 05, null
      assert.equal(decSheet.getCell(11, 5).value, nikRwTest); // 18 Des, RW 02, 12:00 WIB
      assert.equal(decSheet.getCell(12, 5).value, nikIbu); // 17 Des, RW 02

      // Verifikasi Excel Tahunan Kesehatan Jiwa massal
      const kjExcel = await buildHasilSkriningExcelWorkbook({
        kategoriForm: "Form Kesehatan Jiwa",
        q: "ZZ_HS_TEST_",
      });
      const sheetNames = kjExcel.workbook.worksheets.map((ws) => ws.name);
      assert.ok(sheetNames.includes("2025") && sheetNames.includes("2026"));
      const sheet2025 = kjExcel.workbook.getWorksheet("2025")!;
      assertStandardDocumentHeaderAndNoBrokenFreeze(sheet2025, 6, 7, "Massal Kesehatan Jiwa 2025");

      const headerRow7Values = sheet2025.getRow(7).values as Array<unknown>;
      const headerTexts = headerRow7Values.map((v) => String(v ?? ""));
      assert.ok(headerTexts.some((h) => h.includes("Apakah Anda sering merasa sakit kepala?")));
      assert.ok(headerTexts.some((h) => h.includes("Apakah Anda mempunyai Pikiran Mengakhiri Hidup?")));
      assert.ok(!headerTexts.includes("Q1") && !headerTexts.includes("Q15"));
      assert.ok((sheet2025.getRow(7).height ?? 0) >= 38);

      assert.equal(
        generateHasilSkriningFilename({ kategoriForm: "Form AKS", rw: "01" }),
        "Hasil_Skrining_AKS_RW_01_Semua_Tahun.xlsx",
      );

      // ── C. Verifikasi Kelayakan & Tooltip Ramah (8 Form) ──
      const availLansia = (await getIndividualFormAvailability(wargaLansia.id))!;
      assert.equal(availLansia.forms.length, 8);
      const lansiaHamil = availLansia.forms.find((f) => f.canonical === "Form Ibu Hamil")!;
      const lansiaNifas = availLansia.forms.find((f) => f.canonical === "Form Ibu Nifas/Menyusui")!;
      const lansiaDl = availLansia.forms.find((f) => f.canonical === "Form Dewasa/Lansia")!;
      assert.equal(lansiaHamil.canExport, false);
      assert.ok(lansiaHamil.disabledReason?.toLowerCase().includes("laki-laki"));
      assert.equal(lansiaNifas.canExport, false);
      assert.ok(lansiaNifas.disabledReason?.toLowerCase().includes("laki-laki"));
      assert.equal(lansiaDl.canExport, true);
      assert.equal(lansiaDl.recordCount, 2);

      // Warga Remaja (12 thn) punya riwayat lama Form Bayi/Balita/Apras -> tetap boleh diunduh!
      const availRemaja = (await getIndividualFormAvailability(wargaRemaja.id))!;
      assert.equal(availRemaja.forms.length, 8);
      const remajaBba = availRemaja.forms.find((f) => f.canonical === "Form Bayi/Balita/Apras")!;
      const remajaKj = availRemaja.forms.find((f) => f.canonical === "Form Kesehatan Jiwa")!;
      const remajaSkilas = availRemaja.forms.find((f) => f.canonical === "Form SKILAS")!;
      const remajaAks = availRemaja.forms.find((f) => f.canonical === "Form AKS")!;
      const remajaAr = availRemaja.forms.find((f) => f.canonical === "Form Anak/Remaja")!;
      assert.equal(remajaBba.canExport, true, "Warga naik kelompok usia tetap boleh unduh riwayat form lamanya");
      assert.equal(remajaBba.recordCount, 3);
      assert.equal(remajaKj.canExport, false);
      assert.ok(remajaKj.disabledReason?.includes("18 tahun"));
      assert.equal(remajaSkilas.canExport, false);
      assert.ok(remajaSkilas.disabledReason?.includes("60 tahun"));
      assert.equal(remajaAks.canExport, false);
      assert.ok(remajaAks.disabledReason?.includes("60 tahun"));
      assert.equal(remajaAr.canExport, false);
      assert.ok(remajaAr.disabledReason?.toLowerCase().includes("belum memiliki riwayat"));

      // ── D. Verifikasi Ekspor Excel Individu BULANAN (1 sheet/tahun, 12 bulan Jan–Des, >1 kunjungan/bulan) ──
      const indBba = await buildIndividualHasilSkriningExcelWorkbook({
        wargaId: wargaRemaja.id,
        kategoriForm: "Form Bayi/Balita/Apras",
      });
      assert.equal(indBba.sheetCount, 2, "2 tahun riwayat (2019 & 2020) harus menjadi 2 tab");
      assert.deepEqual(
        indBba.workbook.worksheets.map((ws) => ws.name),
        ["2019", "2020"],
      );
      assert.equal(indBba.totalRows, 3);

      const bufIndBba = await indBba.workbook.xlsx.writeBuffer();
      const loadedIndBba = new ExcelJS.Workbook();
      await loadedIndBba.xlsx.load(bufIndBba);

      const ws2019 = loadedIndBba.getWorksheet("2019")!;
      assertStandardDocumentHeaderAndNoBrokenFreeze(ws2019, 14, 15, "Individu BBA 2019", false);
      assertVerticalIndividualIdentityBlock(
        ws2019,
        {
          nama: `ZZ_HS_TEST_ANDI_${suffix}`,
          nik: nikRemaja,
          noKk: `3303880202${suffix}`,
          jenisKelamin: "Laki-Laki",
          tanggalLahir: "15/03/2014",
          rtRw: "09/02",
          domisili: "Warga Asli",
          periode: "Tahun 2019",
        },
        "Individu BBA 2019",
      );
      const months2019 = Array.from({ length: 12 }, (_, i) => ws2019.getCell(16 + i, 1).value);
      assert.deepEqual(months2019, [
        "Januari", "Februari", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember",
      ]);

      // Cek sheet 2020: Maret punya 2 kunjungan berbeda tanggal (05/03/2020 & 22/03/2020) -> 13 baris total!
      const ws2020 = loadedIndBba.getWorksheet("2020")!;
      assertStandardDocumentHeaderAndNoBrokenFreeze(ws2020, 14, 15, "Individu BBA 2020", false);
      assertVerticalIndividualIdentityBlock(
        ws2020,
        {
          nama: `ZZ_HS_TEST_ANDI_${suffix}`,
          nik: nikRemaja,
          noKk: `3303880202${suffix}`,
          jenisKelamin: "Laki-Laki",
          tanggalLahir: "15/03/2014",
          rtRw: "09/02",
          domisili: "Warga Asli",
          periode: "Tahun 2020",
        },
        "Individu BBA 2020",
      );
      const col1Year2020: string[] = [];
      for (let r = 16; r <= 28; r += 1) {
        col1Year2020.push(String(ws2020.getCell(r, 1).value ?? ""));
      }
      assert.deepEqual(col1Year2020, [
        "Januari", "Februari", "Maret", "Maret", "April", "Mei", "Juni",
        "Juli", "Agustus", "September", "Oktober", "November", "Desember",
      ]);
      assert.equal(ws2020.getCell(18, 2).value, "05/03/2020");
      assert.equal(ws2020.getCell(19, 2).value, "22/03/2020");

      // ── E. Verifikasi Ekspor Excel Individu TAHUNAN (1 sheet, baris berupa tahun, pertanyaan penuh) ──
      const indKj = await buildIndividualHasilSkriningExcelWorkbook({
        wargaId: wargaSiti.id,
        kategoriForm: "Form Kesehatan Jiwa",
      });
      assert.equal(indKj.sheetCount, 1);
      assert.equal(indKj.workbook.worksheets[0]?.name, "Riwayat Tahunan");

      const bufIndKj = await indKj.workbook.xlsx.writeBuffer();
      const loadedIndKj = new ExcelJS.Workbook();
      await loadedIndKj.xlsx.load(bufIndKj);
      const wsKj = loadedIndKj.getWorksheet("Riwayat Tahunan")!;
      assertStandardDocumentHeaderAndNoBrokenFreeze(wsKj, 14, 15, "Individu Kesehatan Jiwa", false);
      assertVerticalIndividualIdentityBlock(
        wsKj,
        {
          nama: `ZZ_HS_TEST_SITI_${suffix}`,
          nik: nikIbu,
          noKk: `3303880303${suffix}`,
          jenisKelamin: "Perempuan",
          tanggalLahir: "20/07/1960",
          rtRw: "02/03",
          domisili: "Warga Luar",
          periode: "Semua Tahun (2025–2026)",
        },
        "Individu Kesehatan Jiwa",
      );
      assert.equal(wsKj.getCell(15, 1).value, "Tahun");
      assert.equal(wsKj.getCell(16, 1).value, 2025);
      assert.equal(wsKj.getCell(17, 1).value, 2026);
      const kjHeaderTexts = (wsKj.getRow(15).values as Array<unknown>).map((v) => String(v ?? ""));
      assert.ok(kjHeaderTexts.some((h) => h.includes("Apakah Anda sering merasa sakit kepala?")));
      assert.ok(kjHeaderTexts.some((h) => h.includes("Apakah Anda mempunyai Pikiran Mengakhiri Hidup?")));
      assert.ok(!kjHeaderTexts.includes("Q1") && !kjHeaderTexts.includes("Q15"));

      assert.equal(
        generateIndividualHasilSkriningFilename({
          kategoriForm: "Form Bayi/Balita/Apras",
          namaWarga: "Andi/Budi:*?\"<>|",
          years: [2019, 2020],
        }),
        "Hasil_Skrining_Individu_Bayi-Balita-Apras_Andi_Budi_2019-2020.xlsx",
      );
      assert.equal(
        generateIndividualHasilSkriningFilename({
          kategoriForm: "Form Kesehatan Jiwa",
          namaWarga: "Siti Aminah",
          years: [2025, 2026],
        }),
        "Hasil_Skrining_Individu_Kesehatan-Jiwa_Siti_Aminah_Tahunan_2025-2026.xlsx",
      );

      // ── F. Verifikasi nama warga sangat panjang tetap membesarkan baris Nama Warga otomatis tanpa terpotong ──
      const nikNamaPanjang = `3303990505${suffix}`;
      const namaPanjang = `ZZ_HS_TEST_NAMA_PANJANG_UJI_WRAP_OTOMATIS_TANPA_TERPOTONG_${suffix}_PANJANG_SEKALI`;
      testNiks.push(nikNamaPanjang);
      const wargaNamaPanjang = await prisma.master_warga.create({
        data: {
          nik: nikNamaPanjang,
          nama: namaPanjang,
          jenis_kelamin: "PEREMPUAN",
          tanggal_lahir: new Date(Date.UTC(1990, 0, 15)),
          no_kk: `3303880505${suffix}`,
          status_keluarga: "ISTRI",
          status_pernikahan: "KAWIN",
          rt_rw: "01/01",
          domisili: "WARGA_ASLI",
          status_keaktifan_warga: "AKTIF",
        },
      });
      createdWargaIds.push(wargaNamaPanjang.id);
      const regNamaPanjang = await prisma.riwayat_pendaftaran.create({
        data: {
          warga_id: wargaNamaPanjang.id,
          rt_rw_saat_daftar: "01/01",
          nomor_antrean: "K3-99",
          sasaran_saat_daftar: "Dewasa",
          status_antrean: "SELESAI",
          tanggal_pendaftaran: new Date(Date.UTC(2026, 11, 10)),
        },
      });
      createdPendaftaranIds.push(regNamaPanjang.id);
      const hsNamaPanjang = await prisma.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: regNamaPanjang.id,
          warga_id: wargaNamaPanjang.id,
          tanggal_kunjungan: new Date(Date.UTC(2026, 11, 10)),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: { berat_badan: 55, rujuk: "Tidak" },
          kesimpulan_rujukan: false,
          indikator_tbc_positif: false,
        },
      });
      createdSkriningIds.push(hsNamaPanjang.id);

      const indNamaPanjang = await buildIndividualHasilSkriningExcelWorkbook({
        wargaId: wargaNamaPanjang.id,
        kategoriForm: "Form Dewasa/Lansia",
      });
      const bufIndPanjang = await indNamaPanjang.workbook.xlsx.writeBuffer();
      const loadedIndPanjang = new ExcelJS.Workbook();
      await loadedIndPanjang.xlsx.load(bufIndPanjang);
      const wsPanjang = loadedIndPanjang.getWorksheet("2026")!;
      assert.ok(
        (wsPanjang.getRow(5).height ?? 0) > 18,
        "Baris Nama Warga yang sangat panjang wajib membesar otomatis agar teks tidak terpotong",
      );
      for (const rNum of [6, 7, 8, 9, 10, 11, 12]) {
        assert.equal(
          wsPanjang.getRow(rNum).height,
          18,
          `Baris identitas ${rNum} bernilai 1 baris wajib tetap seragam 18`,
        );
      }
    } finally {
      if (createdSkriningIds.length > 0) {
        await prisma.hasil_skrining.deleteMany({ where: { id: { in: createdSkriningIds } } });
      }
      if (createdPendaftaranIds.length > 0) {
        await prisma.riwayat_pendaftaran.deleteMany({ where: { id: { in: createdPendaftaranIds } } });
      }
      if (createdWargaIds.length > 0) {
        await prisma.master_warga.deleteMany({ where: { id: { in: createdWargaIds } } });
      }
      const leftover = await prisma.master_warga.count({
        where: { nik: { in: testNiks } },
      });
      assert.equal(leftover, 0, "Data testing wajib bersih total dari sida_mukti_test");
    }
  });
});
