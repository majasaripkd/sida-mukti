import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import { sanitizeHeaderFilename } from "@/lib/security";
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
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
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
    const safeFilename = `${sanitizeHeaderFilename(filename.replace(/\.pdf$/i, ""), "Jadwal_Posyandu", 120)}.pdf`;

    if (format === "json") {
      return NextResponse.json(
        {
          success: true,
          filename: safeFilename,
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
          "Content-Disposition": `attachment; filename="${safeFilename}"`,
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
    console.error("[GET /api/bidan/layanan/jadwal/export-pdf] Error:", error);
    const errorMsg = error instanceof Error ? error.message : "";
    const isNoActiveJadwal = errorMsg.includes("Tidak terdapat jadwal aktif");

    return NextResponse.json(
      {
        success: false,
        error: isNoActiveJadwal
          ? errorMsg
          : "Terjadi kesalahan saat memproses ekspor PDF.",
      },
      {
        status: isNoActiveJadwal ? 400 : 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  }
}
