import { NextResponse } from "next/server";

import { requireBidanModule } from "@/app/api/_authorization";
import { isSemuaWilayah, normalizeRwFilterValue } from "@/lib/wilayah-config";
import {
  getArsipFormasiGrouped,
  type ArsipSumberFilter,
} from "@/server/penugasan";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const DATE_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const INTEGER_REGEX = /^\d+$/;
const VALID_SUMBER = new Set<ArsipSumberFilter>(["SEMUA", "ROLLING", "REVISI"]);
const DEFAULT_LIMIT = 8;
const MAX_LIMIT = 50;
const MAX_OFFSET = 10_000;
const MAX_QUERY_LENGTH = 100;

function isValidCalendarYmd(value: string): boolean {
  if (!DATE_YMD_REGEX.test(value)) return false;
  const parts = value.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) {
    return false;
  }
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function badRequest(message: string): NextResponse {
  return NextResponse.json(
    { message },
    { status: 400, headers: { "Cache-Control": "no-store, max-age=0" } },
  );
}

export async function GET(request: Request) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { searchParams } = new URL(request.url);

  // 1. Pencarian nama kader
  const rawQ = searchParams.get("q");
  let q: string | undefined;
  if (rawQ !== null) {
    const trimmed = rawQ.trim();
    if (trimmed.length > MAX_QUERY_LENGTH) {
      return badRequest(`Kata kunci pencarian maksimal ${MAX_QUERY_LENGTH} karakter.`);
    }
    q = trimmed || undefined;
  }

  // 2. Filter RW (allowlist "SEMUA"/kosong atau kode RW valid 01–99)
  const rawRw = searchParams.get("rw");
  let rw: string | undefined;
  if (rawRw !== null && !isSemuaWilayah(rawRw)) {
    const normalizedCode = normalizeRwFilterValue(rawRw);
    if (!normalizedCode) {
      return badRequest("Parameter filter RW tidak valid.");
    }
    rw = normalizedCode;
  }

  // 3. Filter sumber formasi (allowlist SEMUA / ROLLING / REVISI)
  const rawSumber = searchParams.get("sumber");
  let sumber: ArsipSumberFilter = "SEMUA";
  if (rawSumber !== null && rawSumber.trim() !== "") {
    const upper = rawSumber.trim().toUpperCase() as ArsipSumberFilter;
    if (!VALID_SUMBER.has(upper)) {
      return badRequest("Parameter sumber formasi tidak valid.");
    }
    sumber = upper;
  }

  // 4. Rentang tanggal WIB (YYYY-MM-DD riil)
  const rawStartDate = searchParams.get("startDate");
  let startDate: string | undefined;
  if (rawStartDate !== null && rawStartDate.trim() !== "") {
    const trimmed = rawStartDate.trim();
    if (!isValidCalendarYmd(trimmed)) {
      return badRequest("Format tanggal mulai tidak valid (gunakan YYYY-MM-DD).");
    }
    startDate = trimmed;
  }

  const rawEndDate = searchParams.get("endDate");
  let endDate: string | undefined;
  if (rawEndDate !== null && rawEndDate.trim() !== "") {
    const trimmed = rawEndDate.trim();
    if (!isValidCalendarYmd(trimmed)) {
      return badRequest("Format tanggal akhir tidak valid (gunakan YYYY-MM-DD).");
    }
    endDate = trimmed;
  }

  if (startDate && endDate && startDate > endDate) {
    return badRequest("Tanggal mulai tidak boleh melebihi tanggal akhir.");
  }

  // 5. Opsi hanya tampilkan versi akhir per hari
  const rawOnlyLatest = searchParams.get("onlyLatestPerDay");
  let onlyLatestPerDay = false;
  if (rawOnlyLatest !== null && rawOnlyLatest.trim() !== "") {
    const lower = rawOnlyLatest.trim().toLowerCase();
    if (lower === "true" || lower === "1") {
      onlyLatestPerDay = true;
    } else if (lower === "false" || lower === "0") {
      onlyLatestPerDay = false;
    } else {
      return badRequest("Parameter onlyLatestPerDay tidak valid.");
    }
  }

  // 6. Paginasi berbasis jumlah formasi dengan batas aman
  const rawLimit = searchParams.get("limit");
  let limit = DEFAULT_LIMIT;
  if (rawLimit !== null && rawLimit.trim() !== "") {
    const trimmed = rawLimit.trim();
    if (!INTEGER_REGEX.test(trimmed)) {
      return badRequest("Parameter limit harus berupa bilangan bulat positif.");
    }
    const parsedLimit = Number.parseInt(trimmed, 10);
    if (parsedLimit < 1) {
      return badRequest("Parameter limit minimal 1.");
    }
    limit = Math.min(parsedLimit, MAX_LIMIT);
  }

  const rawOffset = searchParams.get("offset");
  let offset = 0;
  if (rawOffset !== null && rawOffset.trim() !== "") {
    const trimmed = rawOffset.trim();
    if (!INTEGER_REGEX.test(trimmed)) {
      return badRequest("Parameter offset harus berupa bilangan bulat non-negatif.");
    }
    const parsedOffset = Number.parseInt(trimmed, 10);
    if (parsedOffset > MAX_OFFSET) {
      return badRequest("Parameter offset melebihi batas maksimum.");
    }
    offset = parsedOffset;
  }

  try {
    const result = await getArsipFormasiGrouped({
      q,
      rw,
      sumber,
      startDate,
      endDate,
      onlyLatestPerDay,
      limit,
      offset,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[GET /api/bidan/user/riwayat-penugasan] Error:", error);
    return NextResponse.json(
      { message: "Gagal memuat arsip formasi penugasan." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
