import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  DEFAULT_HASIL_SKRINING_FORM,
  buildHasilSkriningExcelWorkbook,
  type HasilSkriningStatusFilter,
} from "@/server/hasil-skrining";
import { isValidScreeningFormName } from "@/lib/screening-form-definitions";
import { sanitizeHeaderFilename } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function parseTahunParam(raw: string | null): number | "ALL" | undefined {
  if (!raw) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === "ALL" || upper === "SEMUA") return "ALL";
  const parsed = parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 2000 && parsed <= 2100 ? parsed : undefined;
}

function parseBulanParam(raw: string | null): number | "ALL" | undefined {
  if (!raw) return undefined;
  const upper = raw.trim().toUpperCase();
  if (upper === "ALL" || upper === "SEMUA") return "ALL";
  const parsed = parseInt(raw, 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 12 ? parsed : undefined;
}

function parseStatusParam(raw: string | null): HasilSkriningStatusFilter {
  const upper = (raw ?? "ALL").trim().toUpperCase();
  if (upper === "RUJUK" || upper === "TBC" || upper === "NORMAL") return upper;
  return "ALL";
}

/**
 * GET /api/bidan/master-warga/hasil-skrining/export
 *
 * Mengunduh file Excel (.xlsx) Multi-Sheet (Opsi B) untuk 1 Jenis Form Skrining:
 *   - 5 form rutin/bulanan -> 1 tab per bulan
 *   - 3 form tahunan (AKS, SKILAS, Kesehatan Jiwa) -> 1 tab per tahun (default: semua tahun tersedia)
 *   - Header kolom pertanyaan panjang wajib menggunakan teks pertanyaan penuh.
 * Dilindungi oleh `requireBidanModule()`.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const sp = request.nextUrl.searchParams;
    const rawForm = sp.get("kategori_form")?.trim() || DEFAULT_HASIL_SKRINING_FORM;

    if (!isValidScreeningFormName(rawForm)) {
      return NextResponse.json(
        { success: false, error: `Jenis form skrining "${rawForm}" tidak valid.` },
        { status: 400 },
      );
    }

    const { workbook, filename } = await buildHasilSkriningExcelWorkbook({
      kategoriForm: rawForm,
      tahun: parseTahunParam(sp.get("tahun")),
      bulan: parseBulanParam(sp.get("bulan")),
      rw: sp.get("rw") ?? undefined,
      rt: sp.get("rt") ?? undefined,
      domisili: sp.get("domisili") ?? undefined,
      status: parseStatusParam(sp.get("status")),
      sasaran: sp.get("sasaran") ?? undefined,
      q: sp.get("q") ?? undefined,
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const safeFilename = `${sanitizeHeaderFilename(filename.replace(/\.xlsx$/i, ""), "Hasil_Skrining", 140)}.xlsx`;

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${safeFilename}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/hasil-skrining/export] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menyusun file Excel hasil skrining." },
      { status: 500 },
    );
  }
}
