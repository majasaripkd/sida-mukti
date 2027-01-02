import { NextRequest, NextResponse } from "next/server";
import { getBidanDashboardSnapshot } from "@/server/bidan-dashboard";
import { matchesRtRwFilter } from "@/lib/wilayah-config";
import { requireBidanModule } from "../../../_authorization";
import {
  generateHtmlDokumenPdf,
  generatePdfBinary,
  formatFilenameWargaBelumSkrining,
  formatFilenameWargaBelumSkriningSemuaRw,
  formatSubjudulRwWargaBelumSkrining,
  resolveRwFromJadwalPosyandu,
  type DokumenPdfPosyandu,
  type UkuranKertasPdf,
  isValidUkuranKertasPdf,
  type NilaiRwValid,
  sanitizeNik,
  formatJenisKelaminPdf
} from "@/lib/pdf";

import { sanitizeHeaderFilename } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const { searchParams } = new URL(req.url);
    const domisiliParam = searchParams.get("domisili") || "SEMUA";
    const rwParam = searchParams.get("rw") || "SEMUA";
    const rtParam = searchParams.get("rt") || "SEMUA";
    const ukuranParam = searchParams.get("ukuran") || "A4";
    const qParam = searchParams.get("q") || "";
    const sortParam = searchParams.get("sort") || "A-Z";
    const format = searchParams.get("format") || "html";

    const ukuran_kertas: UkuranKertasPdf = isValidUkuranKertasPdf(ukuranParam) ? ukuranParam : "A4";

    const snapshot = await getBidanDashboardSnapshot();
    let wargaList = [...snapshot.daftarWargaBelumSkrining];

    // 0. Filter Domisili
    if (domisiliParam !== "SEMUA" && domisiliParam !== "Semua Domisili") {
      wargaList = wargaList.filter((w) => (w.domisili || "Warga Asli") === domisiliParam);
    }

    // 1. Filter RW & RT secara presisi (bukan pencocokan substring longgar)
    if (rwParam !== "SEMUA" || rtParam !== "SEMUA") {
      wargaList = wargaList.filter((w) =>
        matchesRtRwFilter(w.rt_rw, rwParam, rtParam),
      );
    }

    // 2. Prefix Search (starts with, case-insensitive) nama / NIK / no_kk (§11.1)
    if (qParam.trim()) {
      const q = qParam.trim().toLowerCase();
      wargaList = wargaList.filter(
        (w) =>
          w.nama.toLowerCase().startsWith(q) ||
          w.nik.toLowerCase().startsWith(q) ||
          Boolean(w.no_kk && w.no_kk.toLowerCase().startsWith(q))
      );
    }

    // 3. Sorting deterministik (§11.3)
    wargaList.sort((a, b) => {
      if (sortParam === "A-Z") {
        return a.nama.localeCompare(b.nama, "id") || a.id - b.id;
      }
      if (sortParam === "Z-A") {
        return b.nama.localeCompare(a.nama, "id") || b.id - a.id;
      }
      if (sortParam === "Baru-Lama") {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime() || b.id - a.id;
      }
      if (sortParam === "Lama-Baru") {
        return new Date(a.created_at).getTime() - new Date(b.created_at).getTime() || a.id - b.id;
      }
      return a.id - b.id;
    });

    const currentYear = new Intl.DateTimeFormat("id-ID", {
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

    let filename: string;
    if (!rwParam || rwParam === "SEMUA") {
      filename = formatFilenameWargaBelumSkriningSemuaRw(currentYear);
    } else {
      let rwVal: NilaiRwValid = "01";
      try {
        const rwClean = rwParam.replace(/\D/g, "").padStart(2, "0");
        rwVal = resolveRwFromJadwalPosyandu(rwClean);
      } catch {
        rwVal = "01";
      }
      filename = formatFilenameWargaBelumSkrining(rwVal, currentYear);
    }

    let subjudulRw = formatSubjudulRwWargaBelumSkrining(rwParam);
    if (rtParam && !["SEMUA", "ALL", "SEMUA RT"].includes(rtParam.trim().toUpperCase())) {
      const rtDigits = rtParam.replace(/\D/g, "").padStart(2, "0");
      if (/^(0[1-9]|[1-9]\d)$/.test(rtDigits)) {
        subjudulRw = `${subjudulRw} • RT ${rtDigits}`;
      }
    }
    if (domisiliParam !== "SEMUA" && domisiliParam !== "Semua Domisili") {
      subjudulRw = `${subjudulRw} • ${domisiliParam}`;
    }

    // Bangun dokumen sesuai Standar Dokumen PDF Posyandu (Dokumen Sumber §3, §4, §5)
    const doc: DokumenPdfPosyandu = {
      ukuran_kertas,
      judul_dokumen: "DAFTAR WARGA BELUM MELAKUKAN SKRINING",
      subjudul: subjudulRw,
      layout: "warga_belum_skrining",
      isi_utama: {
        tipe: "tabel",
        headers: ["No", "NIK", "Nama", "Jenis Kelamin", "RT/RW", "Domisili", "No. KK"],
        rows: wargaList.map((w, idx) => [
          idx + 1,
          sanitizeNik(w.nik),
          w.nama,
          formatJenisKelaminPdf(w.jenis_kelamin),
          w.rt_rw,
          w.domisili || "Warga Asli",
          w.no_kk || "-"
        ]),
        alignCols: ["center", "center", "center", "center", "center", "center", "center"]
      },
      nama_bidan: snapshot.namaBidan,
      waktu_ekspor: new Date()
    };

    const html = generateHtmlDokumenPdf(doc);
    const safeFilename = sanitizeHeaderFilename(
      filename.replace(/\.pdf$/i, ""),
      "Warga_Belum_Skrining",
      120,
    ) + ".pdf";

    if (format === "json") {
      return NextResponse.json(
        {
          success: true,
          filename: safeFilename,
          html,
          totalItems: wargaList.length,
        },
        {
          headers: { "Cache-Control": "no-store, max-age=0" },
        },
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

    // Default: render HTML untuk cetak / preview
    return new NextResponse(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    console.error("Error exporting unscreened citizens PDF:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara saat membuat dokumen PDF." },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }
}
