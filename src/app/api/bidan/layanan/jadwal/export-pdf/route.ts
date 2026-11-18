import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import {
  buildDokumenPdfDaftarJadwalPosyandu,
  generateHtmlDokumenPdf,
  generatePdfBinary,
  isValidUkuranKertasPdf,
  type UkuranKertasPdf,
} from "@/server/pdf";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/layanan/jadwal/export-pdf
 * Ekspor Dokumen PDF Jadwal Posyandu Aktif Sesuai Standar Dokumen PDF Posyandu
 * - _Spesifik/Bidan_Layanan.md §3.10
 * - _Global/06.md §1-§10
 * - _Global/02.md §12.6, §17.1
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
        error: "Hanya modul Bidan yang berhak mengakses ekspor PDF jadwal posyandu.",
      },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(req.url);
    const ukuranParam = searchParams.get("ukuran") || "A4";
    const format = searchParams.get("format") || "html";

    const ukuran_kertas: UkuranKertasPdf = isValidUkuranKertasPdf(ukuranParam)
      ? ukuranParam
      : "A4";

    const { doc, filename, totalItems } =
      await buildDokumenPdfDaftarJadwalPosyandu({
        ukuran_kertas,
      });

    const html = generateHtmlDokumenPdf(doc);

    if (format === "json") {
      return NextResponse.json({
        success: true,
        filename,
        html,
        totalItems,
      });
    }

    if (format === "download" || format === "pdf") {
      const pdfBytes = generatePdfBinary(doc);
      return new NextResponse(Buffer.from(pdfBytes), {
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${filename}"`,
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
      error instanceof Error ? error.message : "Terjadi kesalahan saat memproses ekspor PDF.";
    const isNoActiveJadwal =
      typeof errorMsg === "string" && errorMsg.includes("Tidak terdapat jadwal aktif");

    return NextResponse.json(
      {
        success: false,
        error: errorMsg,
      },
      { status: isNoActiveJadwal ? 400 : 500 }
    );
  }
}
