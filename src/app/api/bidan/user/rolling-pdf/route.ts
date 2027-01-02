import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import { sanitizeHeaderFilename } from "@/lib/security";
import {
  buildDokumenPdfPenugasanKader,
  generateHtmlDokumenPdf,
  generatePdfBinary,
  isValidUkuranKertasPdf,
  type UkuranKertasPdf,
} from "@/server/pdf";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/user/rolling-pdf
 * Ekspor Dokumen PDF Penugasan Kader Aktif Sesuai Standar Dokumen PDF Posyandu
 * - _Spesifik/Bidan_User.md §3.11
 * - _Global/06.md §1-§10
 */
export async function GET(req: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const { searchParams } = new URL(req.url);
    const ukuranParam = searchParams.get("ukuran") || "A4";
    const format = searchParams.get("format") || "html";
    const rwParam = searchParams.get("rw");

    const ukuran_kertas: UkuranKertasPdf = isValidUkuranKertasPdf(ukuranParam)
      ? ukuranParam
      : "A4";

    const { doc, filename, canonicalFilename, totalItems } =
      await buildDokumenPdfPenugasanKader({
        ukuran_kertas,
        jadwalRw: rwParam || undefined,
        useCanonicalFilename: true,
      });

    const exportFilenameRaw = canonicalFilename || filename;
    const exportFilename = `${sanitizeHeaderFilename(exportFilenameRaw.replace(/\.pdf$/i, ""), "Tugas_Kader", 120)}.pdf`;
    const html = generateHtmlDokumenPdf(doc);

    if (format === "json") {
      return NextResponse.json(
        {
          success: true,
          filename: exportFilename,
          html,
          totalItems,
        },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    if (format === "download" || format === "pdf") {
      const pdfBytes = generatePdfBinary(doc);
      return new NextResponse(Buffer.from(pdfBytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${exportFilename}"`,
          "Cache-Control": "no-store, max-age=0",
        },
      });
    }

    // Default: render HTML untuk cetak / preview dokumen
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("[GET /api/bidan/user/rolling-pdf] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: "Terjadi kesalahan saat memproses ekspor PDF penugasan.",
      },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  }
}
