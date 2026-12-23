import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import { isValidScreeningFormName } from "@/lib/screening-form-definitions";
import {
  buildIndividualHasilSkriningExcelWorkbook,
  getIndividualFormAvailability,
} from "@/server/hasil-skrining";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function parseWargaIdParam(raw: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * GET /api/bidan/master-warga/hasil-skrining/individu/export?warga_id=<id>&kategori_form=<form>
 *
 * Menyusun dan mengirimkan file Excel (.xlsx) riwayat hasil skrining per-individu:
 *   - 5 form bulanan -> 1 sheet per tahun yang memiliki data, baris Januari–Desember
 *   - 3 form tahunan -> 1 sheet, baris per tahun
 * Validasi kelayakan dan keberadaan data dijalankan ulang di server.
 * Dilindungi oleh `requireBidanModule()`.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const sp = request.nextUrl.searchParams;
    const wargaId = parseWargaIdParam(sp.get("warga_id"));
    if (wargaId === null) {
      return NextResponse.json(
        { success: false, error: "Parameter warga_id tidak valid." },
        { status: 400 },
      );
    }

    const rawForm = sp.get("kategori_form")?.trim() ?? "";
    if (!rawForm || !isValidScreeningFormName(rawForm)) {
      return NextResponse.json(
        { success: false, error: `Jenis form skrining "${rawForm}" tidak valid.` },
        { status: 400 },
      );
    }

    const availability = await getIndividualFormAvailability(wargaId);
    if (!availability) {
      return NextResponse.json(
        { success: false, error: "Data warga tidak ditemukan." },
        { status: 404 },
      );
    }

    const formStatus = availability.forms.find((f) => f.canonical === rawForm);
    if (!formStatus || !formStatus.canExport) {
      const reason =
        formStatus?.disabledReason ||
        `Form ${rawForm} belum dapat diekspor untuk warga ini.`;
      const statusCode = formStatus && !formStatus.isEligible && !formStatus.hasHistory ? 403 : 404;
      return NextResponse.json(
        { success: false, error: reason },
        { status: statusCode },
      );
    }

    const { workbook, filename } = await buildIndividualHasilSkriningExcelWorkbook({
      wargaId,
      kategoriForm: rawForm,
    });

    const buffer = await workbook.xlsx.writeBuffer();

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/hasil-skrining/individu/export] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menyusun file Excel hasil skrining individu." },
      { status: 500 },
    );
  }
}
