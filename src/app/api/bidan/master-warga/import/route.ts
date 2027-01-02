import { NextRequest, NextResponse } from "next/server";
import {
  parseAndValidateImportExcel,
  executeImportWarga,
} from "@/server/warga";
import { MAX_IMPORT_FILE_SIZE_BYTES } from "@/lib/validations/schema";
import { requireBidanModule } from "@/app/api/_authorization";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import { isPlainObject, sanitizeClientErrorMessage } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";
export const maxDuration = 300; // 5 menit runtime execution timeout untuk impor massal

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const ALLOWED_IMPORT_ERROR_MESSAGES = [
  "Ukuran file melebihi batas maksimal 5 MB.",
  "Format file tidak valid. Hanya berkas berformat .xlsx yang diterima.",
  "Jumlah data melebihi batas maksimal 1.000 baris.",
  "File Excel tidak memiliki lembar kerja (worksheet).",
  "File Excel kosong atau struktur header tidak sesuai template resmi.",
  "Berkas Excel tidak valid atau melebihi batas keamanan ekstraksi.",
];

/**
 * Route Handler POST /api/bidan/master-warga/import
 *
 * Mendukung dua mode operasi:
 * 1. Validasi & Preview (Default): Menerima file .xlsx, mengembalikan hasil validasi All-or-Nothing
 * 2. Simpan (action === "save"): Menerima JSON rows yang telah divalidasi dan mengeksekusi penyimpanan atomik
 */
export async function POST(req: NextRequest): Promise<NextResponse> {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const rl = checkRateLimit(
    `bidan:${getClientRateLimitKey(req.headers)}`,
    { namespace: "warga-import", limit: 15, windowMs: 60_000 },
  );
  if (!rl.allowed) {
    return NextResponse.json(
      {
        success: false,
        message: "Terlalu banyak permintaan impor. Silakan tunggu sebentar.",
      },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rl.retryAfterSec),
        },
      },
    );
  }

  try {
    const contentType = req.headers.get("content-type") || "";

    // ─── Mode 2: Penyimpanan Data Terverifikasi (JSON Payload) ───
    if (contentType.includes("application/json")) {
      const body = await req.json().catch(() => null);
      if (!isPlainObject(body) || body.action !== "save") {
        return NextResponse.json(
          {
            success: false,
            message: "Aksi impor tidak valid. Sertakan action='save'.",
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      const { rows } = body;

      if (!rows || !Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Tidak ada baris data valid untuk disimpan.",
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      const result = await executeImportWarga(rows);
      return NextResponse.json(
        {
          success: true,
          count: result.count,
          message: `Berhasil mengimport ${result.count} data warga.`,
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    // ─── Mode 1: Unggah Berkas & Validasi Preview (Multipart Form Data) ───
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");

      if (!(file instanceof File)) {
        return NextResponse.json(
          {
            success: false,
            message: "Berkas Excel tidak ditemukan dalam permintaan.",
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      // §12.1 Batas ukuran file 5 MB
      if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
        return NextResponse.json(
          {
            success: false,
            message: "Ukuran file melebihi batas maksimal 5 MB.",
            result: {
              isValid: false,
              totalRows: 0,
              validCount: 0,
              errorCount: 1,
              rows: [],
              errors: [
                {
                  rowNumber: 0,
                  field: "file",
                  message: "Ukuran file melebihi batas maksimal 5 MB.",
                  severity: "danger",
                },
              ],
              fileStats: {
                filename: file.name,
                sizeBytes: file.size,
                rowCount: 0,
              },
            },
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      // §12.1 Format file harus .xlsx
      if (!file.name.toLowerCase().endsWith(".xlsx")) {
        return NextResponse.json(
          {
            success: false,
            message:
              "Format file tidak valid. Hanya berkas berformat .xlsx yang diterima.",
            result: {
              isValid: false,
              totalRows: 0,
              validCount: 0,
              errorCount: 1,
              rows: [],
              errors: [
                {
                  rowNumber: 0,
                  field: "file",
                  message:
                    "Format file tidak valid. Hanya berkas berformat .xlsx yang diterima.",
                  severity: "danger",
                },
              ],
              fileStats: {
                filename: file.name,
                sizeBytes: file.size,
                rowCount: 0,
              },
            },
          },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const validationResult = await parseAndValidateImportExcel(
        buffer,
        file.name,
      );

      return NextResponse.json(
        {
          success: true,
          result: validationResult,
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message:
          "Content-Type tidak didukung. Gunakan multipart/form-data atau application/json.",
      },
      { status: 415, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[API Import Warga] Error:", error);
    const safeMsg = sanitizeClientErrorMessage(
      error,
      "Terjadi kesalahan internal pada server saat memproses import warga.",
      ALLOWED_IMPORT_ERROR_MESSAGES,
    );
    return NextResponse.json(
      {
        success: false,
        message: safeMsg,
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
