import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { ZodError } from "zod";
import {
  updateWarga,
  updateStatusKeaktifan,
  getWargaById,
  type WargaWithDerived,
} from "@/server/warga";
import {
  updateWargaSchema,
  updateStatusKeaktifanSchema,
} from "@/lib/validations/schema";
import { requireBidanModule } from "@/app/api/_authorization";
import {
  isPlainObject,
  parseStrictPositiveInt,
  sanitizeClientErrorMessage,
} from "@/lib/security";
import prisma from "@/lib/prisma";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Route Handler GET /api/bidan/master-warga/warga/[id] (§7.1, §8.1)
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { id: idParam } = await context.params;
  const id = parseStrictPositiveInt(idParam);
  if (id === null) {
    return NextResponse.json(
      { success: false, error: "ID warga tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const warga = await getWargaById(id);
    return NextResponse.json(
      { success: true, data: warga },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return NextResponse.json(
        { success: false, error: "Data warga tidak ditemukan." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof Error && error.message.toLowerCase().includes("not found")) {
      return NextResponse.json(
        { success: false, error: "Data warga tidak ditemukan." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }
    console.error("[GET /api/bidan/master-warga/warga/[id]] Error:", error);
    return NextResponse.json(
      { success: false, error: "Terjadi gangguan sementara." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * Route Handler PATCH /api/bidan/master-warga/warga/[id] (§8, §8.2, §14.3)
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { id: idParam } = await context.params;
  const id = parseStrictPositiveInt(idParam);
  if (id === null) {
    return NextResponse.json(
      { success: false, error: "ID warga tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const rawBody = await request.json().catch(() => null);
    if (!isPlainObject(rawBody)) {
      return NextResponse.json(
        { success: false, error: "Format payload tidak valid." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const existingRecord = await prisma.master_warga.findUnique({
      where: { id },
      select: { id: true, status_keaktifan_warga: true },
    });
    if (!existingRecord) {
      return NextResponse.json(
        { success: false, error: "Data warga tidak ditemukan." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const existingWarga = await getWargaById(id);
    const isMeninggalOrPindah =
      existingWarga.status_keaktifan_warga === "Meninggal" ||
      existingWarga.status_keaktifan_warga === "Pindah";

    const nextStatus =
      typeof rawBody.status_keaktifan_warga === "string"
        ? rawBody.status_keaktifan_warga
        : undefined;
    const statusChanged =
      Boolean(nextStatus) && nextStatus !== existingWarga.status_keaktifan_warga;

    // Validasi seluruh payload terlebih dahulu sebelum mengeksekusi mutasi agar tidak terjadi partial update
    const validatedUpdate = isMeninggalOrPindah
      ? null
      : updateWargaSchema.parse(rawBody);
    const validatedKeaktifan = statusChanged
      ? updateStatusKeaktifanSchema.parse({
          status_keaktifan_warga: nextStatus,
          tanggal_meninggal: rawBody.tanggal_meninggal,
        })
      : null;

    let updatedWarga: WargaWithDerived = existingWarga;
    if (isMeninggalOrPindah) {
      if (validatedKeaktifan) {
        updatedWarga = await updateStatusKeaktifan(id, validatedKeaktifan);
      }
    } else {
      if (validatedUpdate) {
        updatedWarga = await updateWarga(id, validatedUpdate);
      }
      if (validatedKeaktifan) {
        updatedWarga = await updateStatusKeaktifan(id, validatedKeaktifan);
      }
    }

    return NextResponse.json(
      { success: true, data: updatedWarga },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi gagal." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") {
        return NextResponse.json(
          { success: false, error: "NIK sudah terdaftar." },
          { status: 409, headers: NO_STORE_HEADERS },
        );
      }
      if (error.code === "P2025") {
        return NextResponse.json(
          { success: false, error: "Data warga tidak ditemukan." },
          { status: 404, headers: NO_STORE_HEADERS },
        );
      }
      if (error.code === "P2003") {
        return NextResponse.json(
          { success: false, error: "Referensi data terkait tidak valid." },
          { status: 400, headers: NO_STORE_HEADERS },
        );
      }
    }

    console.error("[PATCH /api/bidan/master-warga/warga/[id]] Error:", error);
    return NextResponse.json(
      {
        success: false,
        error: sanitizeClientErrorMessage(
          error,
          "Gagal memperbarui data warga.",
          ["NIK sudah terdaftar."],
        ),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
