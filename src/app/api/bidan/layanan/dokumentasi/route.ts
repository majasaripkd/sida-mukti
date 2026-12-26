import { NextRequest, NextResponse } from "next/server";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import {
  getDokumentasiBerandaList,
  createNewDokumentasi,
  saveUploadedDokumentasi,
  deleteDokumentasiBeranda,
  DokumentasiLimitError,
  DokumentasiNotFoundError,
} from "@/server/layanan";
import {
  dokumentasiSlotSchema,
  MAX_DOKUMENTASI_FILE_SIZE,
  ERROR_DOKUMENTASI_SIZE,
  ERROR_DOKUMENTASI_FORMAT,
  ALLOWED_DOKUMENTASI_EXTENSIONS,
  ALLOWED_DOKUMENTASI_MIME_TYPES,
} from "@/lib/validations/schema";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * Route Handler GET /api/bidan/layanan/dokumentasi
 * Mengambil seluruh daftar foto dokumentasi beranda secara dinamis (boleh kosong).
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
 * - Jika `slot_urutan` dikirim (integer positif): memperbarui foto pada slot tersebut.
 * - Jika `slot_urutan` dikosongkan / mode tambah baru: menambahkan foto baru dengan slot_urutan = MAX + 1.
 */
export async function POST(request: NextRequest) {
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
    const hasSlot =
      slotRaw !== null &&
      slotRaw !== undefined &&
      String(slotRaw).trim() !== "";

    let targetSlot: number | null = null;
    if (hasSlot) {
      const parsedSlot = Number(String(slotRaw).trim());
      const slotCheck = dokumentasiSlotSchema.safeParse(parsedSlot);
      if (!slotCheck.success) {
        return NextResponse.json(
          {
            success: false,
            error:
              slotCheck.error.errors[0]?.message ??
              "Slot urutan foto tidak valid.",
          },
          { status: 400 },
        );
      }
      targetSlot = slotCheck.data;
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

    // Validasi ekstensi & MIME type file backend
    const lowerName = file.name.toLowerCase();
    const hasValidExt = (ALLOWED_DOKUMENTASI_EXTENSIONS as readonly string[]).some((ext) =>
      lowerName.endsWith(ext),
    );
    const hasValidMime =
      !file.type ||
      (ALLOWED_DOKUMENTASI_MIME_TYPES as readonly string[]).includes(file.type);
    if (!hasValidExt || !hasValidMime) {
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

    if (buffer.length === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Berkas foto kosong atau tidak valid.",
        },
        { status: 400 },
      );
    }

    const isCreate = targetSlot === null;
    const saved =
      targetSlot === null
        ? await createNewDokumentasi(buffer, file.name)
        : await saveUploadedDokumentasi(targetSlot, buffer, file.name);

    return NextResponse.json(
      {
        success: true,
        data: saved,
        message: isCreate
          ? "Foto dokumentasi berhasil ditambahkan."
          : "Foto dokumentasi beranda berhasil diperbarui.",
      },
      {
        status: isCreate ? 201 : 200,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    console.error("Error saving dokumentasi beranda:", error);
    if (error instanceof DokumentasiLimitError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 },
      );
    }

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

/**
 * Route Handler DELETE /api/bidan/layanan/dokumentasi
 * Menghapus record foto dokumentasi berdasarkan `id` atau `slot_urutan`
 * (query string atau JSON body) dan membersihkan file fisiknya secara aman.
 */
export async function DELETE(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      {
        success: false,
        code: "FORBIDDEN",
        error: "Hanya modul Bidan yang berhak menghapus foto dokumentasi.",
      },
      { status: 403 },
    );
  }

  try {
    let rawId: unknown = request.nextUrl.searchParams.get("id");
    let rawSlot: unknown = request.nextUrl.searchParams.get("slot_urutan");

    if (!rawId && !rawSlot) {
      try {
        const body = await request.json();
        rawId = body?.id;
        rawSlot = body?.slot_urutan;
      } catch {
        rawId = null;
        rawSlot = null;
      }
    }

    const id = rawId !== null && rawId !== undefined && String(rawId).trim() !== ""
      ? Number(rawId)
      : undefined;
    const slot_urutan =
      rawSlot !== null && rawSlot !== undefined && String(rawSlot).trim() !== ""
        ? Number(rawSlot)
        : undefined;

    if (
      (id === undefined || !Number.isInteger(id) || id <= 0) &&
      (slot_urutan === undefined || !Number.isInteger(slot_urutan) || slot_urutan <= 0)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "ID atau slot_urutan foto dokumentasi wajib berupa angka positif.",
        },
        { status: 400 },
      );
    }

    const deleted = await deleteDokumentasiBeranda({
      id: id && Number.isInteger(id) && id > 0 ? id : undefined,
      slot_urutan:
        slot_urutan && Number.isInteger(slot_urutan) && slot_urutan > 0
          ? slot_urutan
          : undefined,
    });

    return NextResponse.json(
      {
        success: true,
        data: deleted,
        message: "Foto dokumentasi berhasil dihapus.",
      },
      {
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  } catch (error) {
    if (error instanceof DokumentasiNotFoundError) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 404 },
      );
    }
    console.error("Error deleting dokumentasi beranda:", error);
    return NextResponse.json(
      { success: false, error: "Gagal menghapus foto dokumentasi." },
      { status: 500 },
    );
  }
}
