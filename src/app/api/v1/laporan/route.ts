/**
 * API Route — Laporan Rekapitulasi dan Data Register
 * GET /api/v1/laporan
 *
 * Endpoint ini menjadi pintu masuk dari menu Riwayat Skrining K2 dan K3.
 * Seluruh logika agregasi didelegasikan ke engine laporan (src/server/laporan.ts)
 * yang merupakan single source of truth (§13.2 05.md).
 *
 * Frontend/menu hanya berfungsi sebagai pemicu permintaan dan pengiriman parameter;
 * frontend tidak boleh menghitung ulang, mengubah, atau melakukan override terhadap
 * hasil agregasi yang telah ditetapkan oleh engine (§13.2 05.md).
 *
 * Parameter Query:
 *   - kategori : 'K2' | 'K3'
 *   - output   : Nama output laporan (mis. 'Ibu Hamil/Nifas/Menyusui', 'Dewasa/Lansia', ...)
 *   - rw       : Nomor RW (mis. '01', '02', ...)
 *   - bulan    : Nomor bulan 1–12
 *   - tahun    : Tahun YYYY
 *
 * Response:
 *   200 OK  : HasilEngineLaporan (JSON)
 *   400 Bad Request : parameter tidak valid
 *   500 Internal Server Error : error engine
 */

import { NextRequest, NextResponse } from "next/server";
import {
  buildLaporanPeriode,
  NAMA_OUTPUT_LAPORAN,
  type KategoriLaporan,
  type NamaOutputLaporan,
  type ParameterLaporan,
} from "@/server/laporan";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { requireAllowedModules } from "@/app/api/_authorization";
import { parseStrictPositiveInt } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

// Set semua nilai output laporan yang valid sesuai §2.1 05.md
const VALID_OUTPUT_LAPORAN = new Set<string>(
  Object.values(NAMA_OUTPUT_LAPORAN),
);

// Mapping kategori ke output yang diizinkan (§1 05.md)
const OUTPUT_PER_KATEGORI: Record<KategoriLaporan, NamaOutputLaporan[]> = {
  K2: [
    NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
    NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
  ],
  K3: [NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA],
};

export async function GET(request: NextRequest): Promise<NextResponse> {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = request.nextUrl;

  // ─── Validasi Parameter ────────────────────────────────────────────────────

  const kategoriRaw = searchParams.get("kategori");
  const outputRaw = searchParams.get("output");
  const rwRaw = searchParams.get("rw");
  const rtRaw = searchParams.get("rt")?.trim() || undefined;
  const bulanRaw = searchParams.get("bulan");
  const tahunRaw = searchParams.get("tahun");

  // Validasi keberadaan parameter wajib
  if (!kategoriRaw || !outputRaw || !rwRaw || !bulanRaw || !tahunRaw) {
    return NextResponse.json(
      {
        error: "Parameter wajib: kategori, output, rw, bulan, tahun.",
      },
      { status: 400 },
    );
  }

  // Validasi kategori
  if (kategoriRaw !== "K2" && kategoriRaw !== "K3") {
    return NextResponse.json(
      {
        error: "Parameter 'kategori' harus bernilai 'K2' atau 'K3'.",
      },
      { status: 400 },
    );
  }
  const kategori = kategoriRaw as KategoriLaporan;

  if (
    (authorization.module === "Meja Kluster 2" && kategori !== "K2") ||
    (authorization.module === "Meja Kluster 3" && kategori !== "K3")
  ) {
    return NextResponse.json(
      { code: "FORBIDDEN", error: "Akses ditolak untuk kategori laporan ini." },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  // Validasi output laporan
  if (!VALID_OUTPUT_LAPORAN.has(outputRaw)) {
    return NextResponse.json(
      {
        error: `Parameter 'output' tidak valid. Nilai yang diizinkan: ${[...VALID_OUTPUT_LAPORAN].join(", ")}.`,
      },
      { status: 400 },
    );
  }
  const output = outputRaw as NamaOutputLaporan;

  // Validasi konsistensi kategori dengan output
  const outputYangDiizinkan = OUTPUT_PER_KATEGORI[kategori];
  if (!outputYangDiizinkan.includes(output)) {
    return NextResponse.json(
      {
        error: `Output '${output}' tidak sesuai dengan kategori '${kategori}'.`,
        output_yang_diizinkan: outputYangDiizinkan,
      },
      { status: 400 },
    );
  }

  // Validasi bulan
  const bulan = parseStrictPositiveInt(bulanRaw, 12);
  if (bulan === null) {
    return NextResponse.json(
      {
        error: "Parameter 'bulan' harus berupa angka 1–12.",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Validasi tahun
  const tahun = parseStrictPositiveInt(tahunRaw, 2100);
  if (tahun === null || tahun < 2000) {
    return NextResponse.json(
      {
        error:
          "Parameter 'tahun' harus berupa angka tahun yang valid (2000–2100).",
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  // Validasi RW (tidak boleh kosong)
  const rw = rwRaw.trim();
  if (!rw) {
    return NextResponse.json(
      { error: "Parameter 'rw' tidak boleh kosong." },
      { status: 400 },
    );
  }

  // ─── Bangun Parameter dan Panggil Engine ──────────────────────────────────

  const parameter: ParameterLaporan = {
    kategori,
    output,
    rw,
    ...(rtRaw ? { rt: rtRaw } : {}),
    bulan,
    tahun,
  };

  try {
    // §13.2 05.md: Engine adalah single source of truth.
    // API route hanya meneruskan parameter dan mengembalikan hasil engine.
    const [hasil, aturanStatusUsia] = await Promise.all([
      buildLaporanPeriode(parameter),
      getAturanStatusUsiaAktif(),
    ]);

    return NextResponse.json(
      {
        ...hasil,
        aturan_status_usia: aturanStatusUsia,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error: unknown) {
    console.error("[API Laporan] Error engine:", error);

    return NextResponse.json(
      {
        error: "Gagal membangun laporan.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
