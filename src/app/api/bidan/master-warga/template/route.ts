import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requireBidanModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/master-warga/template
 *
 * Menghasilkan file Template_Import_Warga.xlsx untuk proses Import Warga.
 *
 * Sesuai §11 Bidan_Master_Warga:
 *   §11.1 — Nama file baku: Template_Import_Warga.xlsx
 *   §11.2 — Template standar untuk proses Import Warga, meminimalkan kesalahan
 *   §11.3 — Baris ke-1 = header baku 14 kolom (urutan canonical)
 *            Kolom sasaran_individu = informatif; tidak diisi oleh pengguna
 *   §11.4 — Kolom status_medis TIDAK disediakan pada template
 *   §11.5 — Kolom ENUM dilengkapi Dropdown List bawaan Excel:
 *            jenis_kelamin, status_keluarga, status_keaktifan_warga, status_pernikahan
 *   §11.6 — Format kolom:
 *            nik, no_kk, no_hp, rt_rw → Text (agar digit awal 0 dipertahankan)
 *            tanggal_lahir → Date (YYYY-MM-DD)
 *   §11.7 — Baris data di bawah judul kosong tanpa data contoh
 */
export async function GET(): Promise<NextResponse> {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = "SIPM Posyandu Sida Mukti";
    workbook.created = new Date();

    const worksheet = workbook.addWorksheet("Template Import Warga", {
      views: [{ showGridLines: true }],
    });

    // ─── §11.3 — Definisi Kolom (14 kolom, urutan canonical) ─────────────────
    //
    // Urutan kolom sesuai §11.3 Bidan_Master_Warga:
    // nama, nik, jenis_kelamin, rt_rw, no_kk, tanggal_lahir, status_keluarga,
    // sasaran_individu (informatif), status_keaktifan_warga, status_pernikahan,
    // no_hp, nama_ayah, nama_ibu, nama_pasangan
    // ─── §11.3 — Definisi Kolom (14 kolom, format tampilan Excel) ───────────
    //
    // Judul kolom pada file Excel ditampilkan dalam format teks yang ramah pengguna
    // (Title Case / format standar: Nama, NIK, Jenis Kelamin, RT/RW, No KK, dst.),
    // sementara key internal tetap kanonikal untuk pemetaan data.
    worksheet.columns = [
      { header: "Nama", key: "nama", width: 28 },
      { header: "NIK", key: "nik", width: 22 },
      { header: "Jenis Kelamin", key: "jenis_kelamin", width: 18 },
      { header: "RT/RW", key: "rt_rw", width: 12 },
      { header: "Domisili", key: "domisili", width: 18 },
      { header: "No KK", key: "no_kk", width: 22 },
      { header: "Tanggal Lahir", key: "tanggal_lahir", width: 18 },
      { header: "Status Keluarga", key: "status_keluarga", width: 22 },
      { header: "Sasaran Individu", key: "sasaran_individu", width: 24 },
      {
        header: "Status Keaktifan Warga",
        key: "status_keaktifan_warga",
        width: 26,
      },
      { header: "Status Pernikahan", key: "status_pernikahan", width: 22 },
      { header: "No HP", key: "no_hp", width: 18 },
      { header: "Nama Ayah", key: "nama_ayah", width: 24 },
      { header: "Nama Ibu", key: "nama_ibu", width: 24 },
      { header: "Nama Pasangan", key: "nama_pasangan", width: 24 },
      { header: "Alamat", key: "alamat", width: 28 },
    ];

    // Set alignment default pada setiap kolom agar input baru selalu rata tengah
    worksheet.columns.forEach((col) => {
      col.alignment = {
        vertical: "middle",
        horizontal: "center",
      };
    });

    // ─── Styling Baris Header (baris ke-1) ───────────────────────────────────
    // Fill color:
    // - Sasaran Individu: Kuning (FFFFFF00)
    // - No HP, Nama Ayah, Nama Ibu, Nama Pasangan, Alamat: Oranye (FFFFC000)
    // - Kolom lainnya: Putih (FFFFFFFF)
    // Font: Calibri, Bold, Hitam (FF000000)
    // Border: Thin abu-abu dengan garis pemisah bawah hitam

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

    const headerRow = worksheet.getRow(1);
    headerRow.eachCell((cell, colNumber) => {
      const col = worksheet.getColumn(colNumber);
      const colKey = (col && col.key) ? String(col.key) : "";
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

    // ─── §11.6 — Format Kolom & Alignment Data Excel ─────────────────────────
    //
    // Seluruh sel kolom (baris 2 s.d. 1001) diatur center & middle align.
    // nik, no_kk, no_hp, rt_rw → numFmt "@" (Text) agar digit awal 0 dipertahankan
    // tanggal_lahir             → numFmt "yyyy-mm-dd" (Date YYYY-MM-DD)
    // sasaran_individu          → numFmt "@" (Text, kolom informatif)
    //
    // Rentang: baris 2 s.d. 1001 (mendukung hingga 1.000 data per §12.1)

    for (let colIdx = 1; colIdx <= 16; colIdx++) {
      for (let rowNum = 2; rowNum <= 1001; rowNum++) {
        worksheet.getCell(rowNum, colIdx).alignment = {
          vertical: "middle",
          horizontal: "center",
        };
      }
    }

    const TEXT_FORMAT_COLS = [
      "nik",
      "no_kk",
      "no_hp",
      "rt_rw",
      "domisili",
      "sasaran_individu",
      "alamat",
    ];

    for (const colKey of TEXT_FORMAT_COLS) {
      const col = worksheet.getColumn(colKey);
      for (let rowNum = 2; rowNum <= 1001; rowNum++) {
        worksheet.getCell(rowNum, col.number).numFmt = "@";
      }
    }

    const tanggalCol = worksheet.getColumn("tanggal_lahir");
    for (let rowNum = 2; rowNum <= 1001; rowNum++) {
      worksheet.getCell(rowNum, tanggalCol.number).numFmt = "yyyy-mm-dd";
    }

    // ─── §11.5 — Dropdown List ENUM bawaan Excel ─────────────────────────────
    //
    // Kolom bertipe ENUM yang wajib dropdown:
    //   jenis_kelamin         → 'Laki-Laki', 'Perempuan'          (§1.4 _02.md)
    //   domisili              → 'Warga Asli', 'Warga Luar'
    //   status_keluarga       → 'Kepala Keluarga','Istri','Anak','Lainnya' (§1.9)
    //   status_keaktifan_warga → 'Aktif','Pindah','Meninggal'     (§1.18)
    //   status_pernikahan     → 'Belum Kawin','Kawin','Cerai Hidup','Cerai Mati' (§1.10)

    const ENUM_DROPDOWN: Record<string, string> = {
      jenis_kelamin: '"Laki-Laki,Perempuan"',
      domisili: '"Warga Asli,Warga Luar"',
      status_keluarga: '"Kepala Keluarga,Istri,Anak,Lainnya"',
      status_keaktifan_warga: '"Aktif,Pindah,Meninggal"',
      status_pernikahan: '"Belum Kawin,Kawin,Cerai Hidup,Cerai Mati"',
    };

    for (const [colKey, formulae] of Object.entries(ENUM_DROPDOWN)) {
      const col = worksheet.getColumn(colKey);
      for (let rowNum = 2; rowNum <= 1001; rowNum++) {
        worksheet.getCell(rowNum, col.number).dataValidation = {
          type: "list",
          allowBlank: true,
          formulae: [formulae],
          showErrorMessage: true,
          errorStyle: "stop",
          errorTitle: "Nilai tidak valid",
          error: `Silakan pilih nilai yang tersedia dari dropdown untuk kolom "${colKey}".`,
          showInputMessage: true,
          promptTitle: colKey,
          prompt: `Pilih nilai ${colKey} dari daftar yang tersedia.`,
        };
      }
    }

    // ─── Generate Buffer dan Return Response ──────────────────────────────────

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(buffer as ArrayBuffer, {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition":
          'attachment; filename="Template_Import_Warga.xlsx"',
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/template] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Gagal membuat template import warga.",
      },
      { status: 500 }
    );
  }
}
