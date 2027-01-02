import { NextResponse } from "next/server";
import {
  getRiwayatSkriningK2,
  updateHasilSkriningK2,
  type RiwayatPeriodeFilter,
  type RiwayatStatusKlinisFilter,
} from "@/server/skrining";
import { requireClusterDesk } from "@/app/api/_authorization";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";
import {
  hasDangerousObjectKey,
  isPlainObject,
  parseStrictPositiveInt,
  sanitizeClientErrorMessage,
} from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
const MAX_UPDATED_FIELDS_BYTES = 64 * 1024;

const VALID_PERIODE = new Set<RiwayatPeriodeFilter>(["HARI_INI", "MTD", "YTD", "SEMUA"]);
const VALID_STATUS = new Set<RiwayatStatusKlinisFilter>(["ALL", "RUJUK", "TBC", "NORMAL"]);

export async function GET(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_2");
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);
  const tabParam = searchParams.get("tab");
  const tab =
    tabParam === "arsip-k2"
      ? "arsip-k2"
      : tabParam === "riwayat-hari-ini"
        ? "riwayat-hari-ini"
        : "gabungan";
  const search = searchParams.get("search") ?? undefined;
  const sasaran = searchParams.get("sasaran") ?? undefined;
  const rw = searchParams.get("rw") ?? undefined;
  const rt = searchParams.get("rt") ?? undefined;
  const tanggalSelesai = searchParams.get("tanggal_selesai") ?? undefined;
  const periodeRaw = searchParams.get("periode")?.toUpperCase() as RiwayatPeriodeFilter | undefined;
  const periode = periodeRaw && VALID_PERIODE.has(periodeRaw) ? periodeRaw : undefined;
  const statusRaw = searchParams.get("status")?.toUpperCase() as RiwayatStatusKlinisFilter | undefined;
  const status = statusRaw && VALID_STATUS.has(statusRaw) ? statusRaw : undefined;
  const sortParam = searchParams.get("sort");
  const sort =
    sortParam === "baru-lama" ||
    sortParam === "lama-baru" ||
    sortParam === "A-Z" ||
    sortParam === "Z-A"
      ? sortParam
      : undefined;
  const limitParam = searchParams.get("limit");
  const pageParam = searchParams.get("page");

  const parsedLimit = limitParam ? parseInt(limitParam, 10) : 16;
  const parsedPage = pageParam ? parseInt(pageParam, 10) : 1;
  const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(parsedLimit, 100) : 16;
  const page = Number.isFinite(parsedPage) && parsedPage > 0 ? parsedPage : 1;

  try {
    const data = await getRiwayatSkriningK2({
      tab,
      search,
      sasaran,
      rw,
      rt,
      tanggalSelesai,
      periode,
      status,
      sort,
      limit,
      page,
    });

    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching Kluster 2 history:", error);
    return NextResponse.json(
      { message: "Gagal memuat data riwayat skrining Kluster 2." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const authorization = await requireClusterDesk("KLUSTER_2");
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json().catch(() => null);
    if (!isPlainObject(body)) {
      return NextResponse.json(
        { message: "Format payload tidak valid." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const hasilSkriningId = parseStrictPositiveInt(body.hasilSkriningId);
    if (hasilSkriningId === null) {
      return NextResponse.json(
        { message: "Parameter hasilSkriningId wajib diisi dan berupa angka positif." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const updatedFields =
      body.updatedFields === undefined ? {} : body.updatedFields;
    if (!isPlainObject(updatedFields) || hasDangerousObjectKey(updatedFields)) {
      return NextResponse.json(
        { message: "Parameter updatedFields wajib berupa objek JSON yang aman." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (JSON.stringify(updatedFields).length > MAX_UPDATED_FIELDS_BYTES) {
      return NextResponse.json(
        { message: "Ukuran data pembaruan melebihi batas maksimal." },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const petugas = await requirePetugasAktifForWrite("Meja Kluster 2");

    const result = await updateHasilSkriningK2(
      hasilSkriningId,
      updatedFields,
      petugas.namaSnapshot,
      "Meja Kluster 2",
      { pengeditKaderId: petugas.kaderId },
    );

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    console.error("Error updating Kluster 2 screening result:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Gagal memperbarui hasil skrining.",
        ),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
