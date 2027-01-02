import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { listWarga } from "@/server/warga";
import { requireBidanModule } from "@/app/api/_authorization";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import {
  neutralizeSpreadsheetFormula,
  sanitizeHeaderFilename,
} from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const ALLOWED_STATUS_VALUES = new Set(["Semua", "Aktif", "Pindah", "Meninggal"]);
const ALLOWED_DOMISILI_VALUES = new Set(["SEMUA", "Warga Asli", "Warga Luar"]);
const ALLOWED_SASARAN_VALUES = new Set([
  "SEMUA",
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Dewasa",
  "Lansia",
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
]);

/**
 * Route Handler GET /api/bidan/master-warga/download-sasaran
 *
 * Menghasilkan file Excel (.xlsx) berisi data warga ter-filter berdasarkan
 * sasaran individu dan wilayah RW.
 *
 * Query params:
 *   - sasaran : string sasaran individu | "SEMUA" (semua sasaran)
 *   - rw      : kode RW dinamis (mis. "01", "06") | "SEMUA" (semua RW)
 *   - rt      : kode RT dinamis (opsional, mis. "01") | "SEMUA" (semua RT)
 *   - format  : "xlsx" (untuk PDF gunakan client-side jsPDF)
 *
 * Struktur kolom identik dengan Template_Import_Warga.xlsx (§11.3).
 * Header dokumen: Judul + Subheading RW terpilih + waktu unduh real-time.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const rl = checkRateLimit(
    `bidan:${getClientRateLimitKey(request.headers)}`,
    { namespace: "download-sasaran", limit: 30, windowMs: 60_000 },
  );
  if (!rl.allowed) {
    return NextResponse.json(
      { success: false, error: "Terlalu banyak permintaan unduhan. Silakan tunggu sebentar." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store, max-age=0",
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  try {
    const searchParams = request.nextUrl.searchParams;
    const rawSasaran = searchParams.get("sasaran")?.trim() || "SEMUA";
    const rawRw = searchParams.get("rw")?.trim() || "SEMUA";
    const rawRt = searchParams.get("rt")?.trim() || "";
    const rawStatus =
      searchParams.get("status_keaktifan")?.trim() ||
      searchParams.get("status")?.trim() ||
      "Semua";
    const rawDomisili = searchParams.get("domisili")?.trim() || "SEMUA";
    const format = searchParams.get("format") || "xlsx";

    // Endpoint mendukung xlsx (file Excel langsung) dan json (untuk render PDF client-side)
    if (format !== "xlsx" && format !== "json") {
      return NextResponse.json(
        { success: false, error: "Format tidak didukung di endpoint ini. Gunakan format=xlsx atau format=json." },
        { status: 400 }
      );
    }

    // Normalisasi parameter filter & validasi allowlist
    const sasaranUpper = rawSasaran.toUpperCase();
    const isSemuaSasaran = sasaranUpper === "SEMUA" || sasaranUpper === "SEMUA SASARAN";
    const sasaran = isSemuaSasaran ? "SEMUA" : rawSasaran;
    if (!ALLOWED_SASARAN_VALUES.has(sasaran)) {
      return NextResponse.json(
        { success: false, error: "Parameter sasaran tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    const rwUpper = rawRw.toUpperCase();
    const isSemuaRw = rwUpper === "SEMUA" || rwUpper === "ALL" || rwUpper === "SEMUA RW";
    let rw = "SEMUA";
    if (!isSemuaRw) {
      const rwDigits = rawRw.replace(/^RW\s*/i, "").trim().padStart(2, "0");
      if (!/^(0[1-9]|[1-9]\d)$/.test(rwDigits)) {
        return NextResponse.json(
          { success: false, error: "Parameter RW tidak valid." },
          { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      }
      rw = rwDigits;
    }

    const rtUpper = rawRt.toUpperCase();
    let rt = "";
    if (rawRt && rtUpper !== "SEMUA" && rtUpper !== "ALL" && rtUpper !== "SEMUA RT") {
      const rtDigits = rawRt.replace(/^RT\s*/i, "").trim().padStart(2, "0");
      if (!/^(0[1-9]|[1-9]\d)$/.test(rtDigits)) {
        return NextResponse.json(
          { success: false, error: "Parameter RT tidak valid." },
          { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
        );
      }
      rt = rtDigits;
    }

    const statusUpper = rawStatus.toUpperCase();
    const isSemuaStatus = !rawStatus || statusUpper === "SEMUA" || statusUpper === "SEMUA STATUS";
    const statusKeaktifan = isSemuaStatus ? "Semua" : rawStatus;
    if (!ALLOWED_STATUS_VALUES.has(statusKeaktifan)) {
      return NextResponse.json(
        { success: false, error: "Parameter status keaktifan tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    const domisiliUpper = rawDomisili.toUpperCase();
    const isSemuaDomisili = !rawDomisili || domisiliUpper === "SEMUA" || domisiliUpper === "SEMUA DOMISILI";
    const domisili = isSemuaDomisili ? "SEMUA" : rawDomisili;
    if (!ALLOWED_DOMISILI_VALUES.has(domisili)) {
      return NextResponse.json(
        { success: false, error: "Parameter domisili tidak valid." },
        { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
      );
    }

    // ── Susun filter untuk listWarga (tanpa limit pagination agar data terambil penuh) ──
    const filter: Parameters<typeof listWarga>[0] = {
      status_keaktifan_warga: statusKeaktifan,
      sort: "a-z",
    };

    // Filter RW & RT presisi
    if (rw !== "SEMUA") {
      filter.rw = rw.replace(/^RW\s*/i, "").trim();
    }
    if (rt) {
      filter.rt = rt;
    }

    // Filter sasaran individu (derived attribute — diproses post-processing di listWarga)
    if (sasaran !== "SEMUA") {
      filter.sasaran_individu = sasaran;
    }

    // Filter domisili
    if (domisili !== "SEMUA") {
      filter.domisili = domisili;
    }

    const wargaList = await listWarga(filter);

    // Jika diminta format JSON (digunakan untuk pembentukan PDF secara presisi dari data riil)
    if (format === "json") {
      const mappedWargaList = wargaList.map((w) => ({
        ...w,
        jenis_kelamin:
          w.jenis_kelamin === "LAKI_LAKI" ||
            w.jenis_kelamin === "Laki-laki" ||
            w.jenis_kelamin === "Laki-Laki"
            ? "Laki-Laki"
            : w.jenis_kelamin === "PEREMPUAN" || w.jenis_kelamin === "Perempuan"
              ? "Perempuan"
              : w.jenis_kelamin,
      }));
      return NextResponse.json(
        {
          success: true,
          data: mappedWargaList,
          total: mappedWargaList.length,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    // ── Metadata Header Dokumen ───────────────────────────────────────────────
    const now = new Date();
    const bulanTahun = now.toLocaleDateString("id-ID", {
      timeZone: "Asia/Jakarta",
      month: "long",
      year: "numeric",
    });

    const rwLabelBase = rw === "SEMUA" ? "Semua RW" : `RW ${rw.padStart(2, "0")}`;
    const rwLabel = rt ? `${rwLabelBase} • RT ${rt}` : rwLabelBase;
    const sasaranLabel = sasaran === "SEMUA" ? "Semua Sasaran" : sasaran;
    const statusLabel =
      statusKeaktifan === "Semua" || statusKeaktifan === "SEMUA"
        ? "Semua Status"
        : statusKeaktifan;
    const domisiliLabel = domisili === "SEMUA" ? "Semua Domisili" : domisili;

    // ── Nama file sesuai ketentuan ─────────────────────────────────────────────
    // Pola: Data_Sasaran_[Sasaran]_[Status]_[Domisili]_[RW].xlsx
    const sasaranFile = sasaran === "SEMUA" ? "Semua_Sasaran" : `Sasaran_${sasaran.replace(/\s+/g, "_")}`;
    const rwFile = rw === "SEMUA" ? "Semua_RW" : `RW_${rw.padStart(2, "0")}`;
    const rtFile = rt ? `_RT_${rt}` : "";
    const statusFile =
      statusKeaktifan && statusKeaktifan !== "Semua" && statusKeaktifan !== "SEMUA"
        ? `_${statusKeaktifan}`
        : "";
    const domisiliFile =
      domisili && domisili !== "SEMUA" && domisili !== "Semua Domisili"
        ? `_${domisili.replace(/\s+/g, "_")}`
        : "";
    const filenameRaw = `Data_${sasaranFile}${statusFile}${domisiliFile}_${rwFile}${rtFile}`;
    const filename = `${sanitizeHeaderFilename(filenameRaw, "Data_Sasaran", 140)}.xlsx`;

    // ── Build Excel Workbook ──────────────────────────────────────────────────
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "SIPM Posyandu Sida Mukti";
    workbook.created = now;

    const ws = workbook.addWorksheet("Data Sasaran Warga", {
      views: [{ showGridLines: true }],
    });

    const TOTAL_COLS = 16;

    // Definisi kolom (width & key, tanpa header otomatis)
    ws.columns = [
      { key: "nama", width: 28 },
      { key: "nik", width: 22 },
      { key: "jenis_kelamin", width: 18 },
      { key: "rt_rw", width: 12 },
      { key: "domisili", width: 18 },
      { key: "no_kk", width: 22 },
      { key: "tanggal_lahir", width: 18 },
      { key: "status_keluarga", width: 22 },
      { key: "sasaran_individu", width: 24 },
      { key: "status_keaktifan_warga", width: 26 },
      { key: "status_pernikahan", width: 22 },
      { key: "no_hp", width: 18 },
      { key: "nama_ayah", width: 24 },
      { key: "nama_ibu", width: 24 },
      { key: "nama_pasangan", width: 24 },
      { key: "alamat", width: 28 },
    ];

    // Set alignment default pada setiap kolom agar rata tengah vertikal & horizontal
    ws.columns.forEach((col) => {
      col.alignment = {
        vertical: "middle",
        horizontal: "center",
      };
    });

    // ── Baris 1: Judul ────────────────────────────────────────────────────────
    ws.mergeCells(1, 1, 1, TOTAL_COLS);
    const r1 = ws.getCell(1, 1);
    r1.value = "Data Sasaran Warga Posyandu Sida Mukti";
    r1.font = { name: "Calibri", bold: true, size: 14, color: { argb: "FF111827" } };
    r1.alignment = { vertical: "middle", horizontal: "center" };
    r1.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFFFFF" },
    };
    r1.border = {
      top: { style: "thin", color: { argb: "FFD1D5DB" } },
      left: { style: "thin", color: { argb: "FFD1D5DB" } },
      bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
      right: { style: "thin", color: { argb: "FFD1D5DB" } },
    };
    ws.getRow(1).height = 36;

    // ── Baris 2: Subheading ───────────────────────────────────────────────────
    ws.mergeCells(2, 1, 2, TOTAL_COLS);
    const r2 = ws.getCell(2, 1);
    r2.value = `Wilayah: ${rwLabel}  •  Sasaran: ${sasaranLabel}  •  Status Keaktifan: ${statusLabel}  •  Domisili: ${domisiliLabel}  •  Waktu Unduh: ${bulanTahun}`;
    r2.font = { name: "Calibri", italic: true, size: 10, color: { argb: "FF4B5563" } };
    r2.alignment = { vertical: "middle", horizontal: "center" };
    r2.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFFFFF" },
    };
    r2.border = {
      top: { style: "thin", color: { argb: "FFD1D5DB" } },
      left: { style: "thin", color: { argb: "FFD1D5DB" } },
      bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
      right: { style: "thin", color: { argb: "FFD1D5DB" } },
    };
    ws.getRow(2).height = 22;

    // ── Baris 3: Header Kolom ─────────────────────────────────────────────────
    // Styling baris header disamakan persis dengan template:
    // Fill color putih (FFFFFFFF), Font Calibri Bold hitam (FF000000), border abu-abu (FFD1D5DB),
    // Judul kolom menggunakan format tampilan Title Case (Nama, NIK, Sasaran Individu, dst.).
    const COLUMN_KEYS = [
      "nama", "nik", "jenis_kelamin", "rt_rw", "domisili", "no_kk",
      "tanggal_lahir", "status_keluarga", "sasaran_individu",
      "status_keaktifan_warga", "status_pernikahan", "no_hp",
      "nama_ayah", "nama_ibu", "nama_pasangan", "alamat",
    ];

    const HEADER_DISPLAY_LABELS = [
      "Nama",
      "NIK",
      "Jenis Kelamin",
      "RT/RW",
      "Domisili",
      "No KK",
      "Tanggal Lahir",
      "Status Keluarga",
      "Sasaran Individu",
      "Status Keaktifan Warga",
      "Status Pernikahan",
      "No HP",
      "Nama Ayah",
      "Nama Ibu",
      "Nama Pasangan",
      "Alamat",
    ];

    const getHeaderFillColor = (colKey: string, cellVal: string): string => {
      const key = colKey.toLowerCase();
      const val = cellVal.toLowerCase().trim();
      if (key === "sasaran_individu" || val === "sasaran individu") {
        return "FFFFFF00"; // Kuning
      }
      if (
        key === "no_hp" || val === "no hp" ||
        key === "nama_ayah" || val === "nama ayah" ||
        key === "nama_ibu" || val === "nama ibu" ||
        key === "nama_pasangan" || val === "nama pasangan" ||
        key === "alamat" || val === "alamat"
      ) {
        return "FFFFC000"; // Oranye
      }
      return "FFFFFFFF"; // Putih
    };

    const headerRow = ws.addRow(HEADER_DISPLAY_LABELS);
    headerRow.eachCell((cell, colNumber) => {
      const colKey = COLUMN_KEYS[colNumber - 1] || "";
      const cellVal = String(cell.value || "");
      const fillColor = getHeaderFillColor(colKey, cellVal);

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: fillColor },
      } as ExcelJS.Fill;
      cell.font = {
        name: "Calibri",
        bold: true,
        color: { argb: "FF000000" },
        size: 11,
      } as Partial<ExcelJS.Font>;
      cell.alignment = {
        vertical: "middle",
        horizontal: "center",
        wrapText: true,
      } as Partial<ExcelJS.Alignment>;
      cell.border = {
        top: { style: "thin", color: { argb: "FFD1D5DB" } },
        left: { style: "thin", color: { argb: "FFD1D5DB" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FFD1D5DB" } },
      } as Partial<ExcelJS.Borders>;
    });
    headerRow.height = 32;

    // ── Baris Data (mulai baris ke-4) ─────────────────────────────────────────
    // Visual data disamakan persis dengan template master warga:
    // Rata tengah vertikal & horizontal, font Calibri 10 hitam, border abu-abu FFD1D5DB,
    // pewarnaan baris otomatis berselang-seling antar-keluarga (No KK), dan tanpa dropdown.
    const COLOR_GRAY_25 = "FFD9D9D9"; // Abu-abu 25%
    const COLOR_GRAY_5 = "FFF2F2F2";  // Abu-abu 5%
    const GROUP_COLORS = [COLOR_GRAY_25, COLOR_GRAY_5];

    // Helper ranking hierarki status keluarga dalam 1 KK (Kepala Keluarga -> Istri -> Anak -> Lainnya)
    const getStatusKeluargaRank = (status?: string | null): number => {
      if (!status) return 99;
      const s = status.trim().toUpperCase().replace(/\s+/g, "_");
      if (s.includes("KEPALA")) return 1;
      if (s.includes("ISTRI")) return 2;
      if (s.includes("ANAK")) return 3;
      if (s.includes("LAINNYA") || s.includes("FAMILI")) return 4;
      return 5;
    };

    // Pengurutan in-memory khusus sebelum baris Excel dibuat:
    // Mengelompokkan warga berdasarkan No KK, lalu hierarki status keluarga / nama
    const sortedWargaList = [...wargaList].sort((a, b) => {
      const aKk = (a.no_kk ?? "").trim();
      const bKk = (b.no_kk ?? "").trim();
      const aHasKk = aKk !== "" && aKk !== "-";
      const bHasKk = bKk !== "" && bKk !== "-";

      // 1. Warga yang memiliki No KK diletakkan terlebih dahulu
      if (aHasKk && !bHasKk) return -1;
      if (!aHasKk && bHasKk) return 1;

      // 2. Jika keduanya memiliki No KK
      if (aHasKk && bHasKk) {
        if (aKk !== bKk) {
          return aKk.localeCompare(bKk, "id", { numeric: true });
        }
        // Jika No KK sama -> urutkan berdasarkan hierarki status keluarga
        const rankDiff = getStatusKeluargaRank(a.status_keluarga) - getStatusKeluargaRank(b.status_keluarga);
        if (rankDiff !== 0) return rankDiff;

        // Jika status keluarga sama (misal sesama anak) -> urutkan berdasarkan nama
        return (a.nama || "").localeCompare(b.nama || "", "id");
      }

      // 3. Jika keduanya tidak memiliki No KK -> urutkan berdasarkan nama
      return (a.nama || "").localeCompare(b.nama || "", "id");
    });

    let currentGroupIndex = -1;
    let lastNoKk: string | null = null;

    for (let i = 0; i < sortedWargaList.length; i++) {
      const warga = sortedWargaList[i];
      if (!warga) continue;
      const isFirstRow = i === 0;

      // Tentukan kelompok No KK untuk pewarnaan berselang-seling (alternating group fill)
      const rawKk = (warga.no_kk ?? "").trim();
      const hasValidKk = rawKk !== "" && rawKk !== "-";

      if (hasValidKk) {
        if (rawKk !== lastNoKk) {
          currentGroupIndex++;
          lastNoKk = rawKk;
        }
      } else {
        // Warga tanpa No KK diperlakukan sebagai kelompok tersendiri agar warna tetap konsisten bergantian
        currentGroupIndex++;
        lastNoKk = null;
      }

      const rowBgColor = GROUP_COLORS[currentGroupIndex % 2];

      // Format tanggal lahir sebagai string YYYY-MM-DD
      const tglLahir = warga.tanggal_lahir instanceof Date
        ? warga.tanggal_lahir.toISOString().split("T")[0]
        : String(warga.tanggal_lahir ?? "");

      const jkFormatted =
        warga.jenis_kelamin === "LAKI_LAKI" ||
          warga.jenis_kelamin === "Laki-laki" ||
          warga.jenis_kelamin === "Laki-Laki"
          ? "Laki-Laki"
          : warga.jenis_kelamin === "PEREMPUAN" ||
            warga.jenis_kelamin === "Perempuan"
            ? "Perempuan"
            : warga.jenis_kelamin;

      const dataRow = ws.addRow([
        neutralizeSpreadsheetFormula(warga.nama),
        neutralizeSpreadsheetFormula(warga.nik),
        neutralizeSpreadsheetFormula(jkFormatted),
        neutralizeSpreadsheetFormula(warga.rt_rw),
        neutralizeSpreadsheetFormula(warga.domisili || "Warga Asli"),
        neutralizeSpreadsheetFormula(warga.no_kk),
        neutralizeSpreadsheetFormula(tglLahir),
        neutralizeSpreadsheetFormula(warga.status_keluarga),
        neutralizeSpreadsheetFormula(warga.sasaran_individu),
        neutralizeSpreadsheetFormula(warga.status_keaktifan_warga),
        neutralizeSpreadsheetFormula(warga.status_pernikahan),
        neutralizeSpreadsheetFormula(warga.no_hp ?? ""),
        neutralizeSpreadsheetFormula(warga.nama_ayah ?? ""),
        neutralizeSpreadsheetFormula(warga.nama_ibu ?? ""),
        neutralizeSpreadsheetFormula(warga.nama_pasangan ?? ""),
        neutralizeSpreadsheetFormula(warga.alamat ?? ""),
      ]);

      // Pewarnaan fill color mulai dari kolom ke-1 (Nama) hingga kolom ke-16 (Alamat)
      for (let colNum = 1; colNum <= TOTAL_COLS; colNum++) {
        const cell = dataRow.getCell(colNum);
        cell.font = {
          name: "Calibri",
          size: 10,
          color: { argb: "FF000000" },
        } as Partial<ExcelJS.Font>;
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: rowBgColor },
        } as ExcelJS.Fill;
        cell.alignment = {
          vertical: "middle",
          horizontal: "center",
        } as Partial<ExcelJS.Alignment>;
        cell.border = {
          top: { style: "thin", color: { argb: isFirstRow ? "FF000000" : "FFD1D5DB" } },
          left: { style: "thin", color: { argb: "FFD1D5DB" } },
          bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
          right: { style: "thin", color: { argb: "FFD1D5DB" } },
        } as Partial<ExcelJS.Borders>;
      }
      dataRow.height = 20;
    }

    // ── Format kolom teks dan tanggal agar presisi dan digit 0 terjaga ────────
    const TEXT_FORMAT_KEYS = ["nik", "no_kk", "no_hp", "rt_rw", "domisili", "sasaran_individu", "alamat"];
    const TOTAL_DATA_ROWS = sortedWargaList.length;
    const DATA_START_ROW = 4;
    const DATA_END_ROW = DATA_START_ROW + TOTAL_DATA_ROWS - 1;

    for (const key of TEXT_FORMAT_KEYS) {
      const colIndex = COLUMN_KEYS.indexOf(key) + 1;
      if (colIndex > 0) {
        ws.getColumn(colIndex).numFmt = "@";
      }
    }
    const tglColIndex = COLUMN_KEYS.indexOf("tanggal_lahir") + 1;
    if (tglColIndex > 0) {
      ws.getColumn(tglColIndex).numFmt = "yyyy-mm-dd";
    }

    if (TOTAL_DATA_ROWS > 0) {
      for (const key of TEXT_FORMAT_KEYS) {
        const colIndex = COLUMN_KEYS.indexOf(key) + 1;
        if (colIndex > 0) {
          for (let rowNum = DATA_START_ROW; rowNum <= DATA_END_ROW; rowNum++) {
            ws.getCell(rowNum, colIndex).numFmt = "@";
          }
        }
      }
      if (tglColIndex > 0) {
        for (let rowNum = DATA_START_ROW; rowNum <= DATA_END_ROW; rowNum++) {
          ws.getCell(rowNum, tglColIndex).numFmt = "yyyy-mm-dd";
        }
      }
    }

    // ── Generate Buffer ───────────────────────────────────────────────────────
    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/download-sasaran] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal membuat file unduhan data sasaran.",
      },
      { status: 500 }
    );
  }
}
