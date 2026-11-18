import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import {
  getDokumentasiBerandaList,
  saveUploadedDokumentasi,
} from "@/server/layanan";
import {
  MAX_DOKUMENTASI_FILE_SIZE,
  ERROR_DOKUMENTASI_SIZE,
  ERROR_DOKUMENTASI_FORMAT,
  ALLOWED_DOKUMENTASI_EXTENSIONS,
} from "@/lib/validations/schema";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/layanan/dokumentasi
 *
 * Mengambil daftar 3 slot foto dokumentasi beranda carousel publik.
 * Sesuai Dokumen Spesifik §4.1, §4.2 dan _Global/02.md §15.
 */
export async function GET() {
  try {
    const data = await getDokumentasiBerandaList();
    return NextResponse.json(
      { success: true, data },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error fetching dokumentasi beranda:", error);
    return NextResponse.json(
      { success: false, error: "Gagal memuat dokumentasi beranda." },
      { status: 500 },
    );
  }
}

/**
 * Route Handler POST /api/bidan/layanan/dokumentasi
 *
 * Menerima berkas upload foto dokumentasi baru untuk slot 1, 2, atau 3.
 *
 * Dokumen Spesifik §4.3–§4.7 & _Global/02.md §15.3, §16.6:
 * - Autentikasi Modul Bidan wajib.
 * - Menerima FormData multipart/form-data.
 * - Memvalidasi format .jpg / .png.
 * - Memvalidasi batas ukuran 1 MB. Jika > 1 MB, tolak dengan teks "Batas max file 1 MB".
 * - Menyimpan berkas ke direktori publik dan memperbarui record dokumentasi_beranda.
 */
export async function POST(request: NextRequest) {
  // 1. Autentikasi Modul Bidan
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak memperbarui dokumentasi beranda.",
      },
      { status: 403 },
    );
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        {
          success: false,
          error: "Content-Type wajib berupa multipart/form-data.",
        },
        { status: 400 },
      );
    }

    const formData = await request.formData();
    const slotRaw = formData.get("slot_urutan");
    const slot_urutan = Number(slotRaw);

    if (!slot_urutan || isNaN(slot_urutan) || ![1, 2, 3, 4, 5].includes(slot_urutan)) {
      return NextResponse.json(
        {
          success: false,
          error: "Slot urutan foto wajib bernilai 1, 2, 3, 4, atau 5.",
        },
        { status: 400 },
      );
    }

    const file = formData.get("file") as File | null;
    if (!file || typeof file === "string") {
      return NextResponse.json(
        {
          success: false,
          error: "Berkas foto baru wajib disertakan.",
        },
        { status: 400 },
      );
    }

    // Validasi format file backend (§4.5)
    const lowerName = file.name.toLowerCase();
    const hasValidExt = (ALLOWED_DOKUMENTASI_EXTENSIONS as readonly string[]).some((ext) =>
      lowerName.endsWith(ext),
    );
    if (!hasValidExt) {
      return NextResponse.json(
        {
          success: false,
          error: ERROR_DOKUMENTASI_FORMAT,
        },
        { status: 400 },
      );
    }

    // Validasi ukuran file backend (§4.6: Batas max file 1 MB)
    if (file.size > MAX_DOKUMENTASI_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: ERROR_DOKUMENTASI_SIZE,
        },
        { status: 400 },
      );
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    if (buffer.length > MAX_DOKUMENTASI_FILE_SIZE) {
      return NextResponse.json(
        {
          success: false,
          error: ERROR_DOKUMENTASI_SIZE,
        },
        { status: 400 },
      );
    }

    const updated = await saveUploadedDokumentasi(
      slot_urutan,
      buffer,
      file.name,
    );

    return NextResponse.json(
      {
        success: true,
        data: updated,
        message: "Foto dokumentasi beranda berhasil diperbarui.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error updating dokumentasi beranda:", error);
    const message =
      error instanceof Error ? error.message : "Gagal memproses upload foto.";

    const isSizeError = message.includes(ERROR_DOKUMENTASI_SIZE);

    return NextResponse.json(
      {
        success: false,
        error: isSizeError ? ERROR_DOKUMENTASI_SIZE : message,
      },
      { status: 400 },
    );
  }
}
