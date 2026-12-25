import { NextRequest, NextResponse } from "next/server";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  DEFAULT_HASIL_SKRINING_FORM,
  DEFAULT_HASIL_SKRINING_LIMIT,
  listHasilSkrining,
  type HasilSkriningSortOption,
  type HasilSkriningStatusFilter,
} from "@/server/hasil-skrining";
import { isValidScreeningFormName } from "@/lib/screening-form-definitions";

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

function parseSortParam(raw: string | null): HasilSkriningSortOption {
  const val = (raw ?? "terbaru").trim().toLowerCase();
  if (val === "terlama" || val === "az" || val === "za") return val;
  return "terbaru";
}

/**
 * GET /api/bidan/master-warga/hasil-skrining
 *
 * Mengambil daftar hasil skrining lintas warga (1 baris = 1 kunjungan),
 * lengkap dengan KPI, jumlah per 8 jenis form, dan daftar tahun tersedia.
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

    const offsetRaw = parseInt(sp.get("offset") ?? "0", 10);
    const limitRaw = parseInt(sp.get("limit") ?? String(DEFAULT_HASIL_SKRINING_LIMIT), 10);

    const data = await listHasilSkrining({
      kategoriForm: rawForm,
      tahun: parseTahunParam(sp.get("tahun")),
      bulan: parseBulanParam(sp.get("bulan")),
      rw: sp.get("rw") ?? undefined,
      rt: sp.get("rt") ?? undefined,
      domisili: sp.get("domisili") ?? undefined,
      status: parseStatusParam(sp.get("status")),
      sasaran: sp.get("sasaran") ?? undefined,
      q: sp.get("q") ?? undefined,
      sort: parseSortParam(sp.get("sort")),
      offset: Number.isFinite(offsetRaw) ? offsetRaw : 0,
      limit: Number.isFinite(limitRaw) ? limitRaw : DEFAULT_HASIL_SKRINING_LIMIT,
    });

    return NextResponse.json(
      { success: true, ...data },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[GET /api/bidan/master-warga/hasil-skrining] Error:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat daftar hasil skrining." },
      { status: 500 },
    );
  }
}
