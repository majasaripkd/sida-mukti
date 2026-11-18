import { NextRequest, NextResponse } from "next/server";
import {
  parseAndValidateImportExcel,
  executeImportWarga,
  importWarga,
} from "@/server/warga";
import { MAX_IMPORT_FILE_SIZE_BYTES } from "@/lib/validations/schema";
import { requireBidanModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";
export const maxDuration = 300; // 5 menit runtime execution timeout untuk impor massal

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

  try {
    const contentType = req.headers.get("content-type") || "";

    // ─── Mode 2: Penyimpanan Data Terverifikasi (JSON Payload) ───
    if (contentType.includes("application/json")) {
      const body = await req.json();
      const { rows } = body;

      if (!rows || !Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json(
          {
            success: false,
            message: "Tidak ada baris data valid untuk disimpan.",
          },
          { status: 400 },
        );
      }

      const result = await executeImportWarga(rows);
      return NextResponse.json({
        success: true,
        count: result.count,
        message: `Berhasil mengimport ${result.count} data warga.`,
      });
    }

    // ─── Mode 1: Unggah Berkas & Validasi Preview (Multipart Form Data) ───
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;

      if (!file) {
        return NextResponse.json(
          {
            success: false,
            message: "Berkas Excel tidak ditemukan dalam permintaan.",
          },
          { status: 400 },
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
          { status: 400 },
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
          { status: 400 },
        );
      }

      const arrayBuffer = await file.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const validationResult = await parseAndValidateImportExcel(
        buffer,
        file.name,
      );

      return NextResponse.json({
        success: true,
        result: validationResult,
      });
    }

    return NextResponse.json(
      {
        success: false,
        message:
          "Content-Type tidak didukung. Gunakan multipart/form-data atau application/json.",
      },
      { status: 415 },
    );
  } catch (error) {
    console.error("[API Import Warga] Error:", error);
    return NextResponse.json(
      {
        success: false,
        message:
          error instanceof Error
            ? error.message
            : "Terjadi kesalahan internal pada server saat memproses import warga.",
      },
      { status: 500 },
    );
  }
}
