import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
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
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak mengakses ekspor PDF penugasan kader.",
      },
      { status: 403 }
    );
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

    const exportFilename = canonicalFilename || filename;
    const html = generateHtmlDokumenPdf(doc);

    if (format === "json") {
      return NextResponse.json({
        success: true,
        filename: exportFilename,
        html,
        totalItems,
      });
    }

    if (format === "download" || format === "pdf") {
      const pdfBytes = generatePdfBinary(doc);
      return new NextResponse(Buffer.from(pdfBytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${exportFilename}"`,
        },
      });
    }


    // Default: render HTML untuk cetak / preview dokumen
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
      },
    });
  } catch (error) {
    const errorMsg =
      error instanceof Error ? error.message : "Terjadi kesalahan saat memproses ekspor PDF penugasan.";

    return NextResponse.json(
      {
        success: false,
        error: errorMsg,
      },
      { status: 500 }
    );
  }
}
