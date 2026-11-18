import { NextRequest, NextResponse } from "next/server";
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

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function parseWargaId(value: string): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Route Handler GET /api/bidan/master-warga/warga/[id] (§7.1, §8.1)
 * Mengambil data detail satu warga beserta derived attributes.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { id: idParam } = await context.params;
  const id = parseWargaId(idParam);
  if (id === null) {
    return NextResponse.json(
      { success: false, error: "ID warga tidak valid." },
      { status: 400 },
    );
  }

  try {
    const warga = await getWargaById(id);
    return NextResponse.json(
      { success: true, data: warga },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch {
    return NextResponse.json(
      { success: false, error: "Data warga tidak ditemukan." },
      { status: 404 },
    );
  }
}

/**
 * Route Handler PATCH /api/bidan/master-warga/warga/[id] (§8, §8.2, §14.3)
 * Menangani pembaruan data master warga dari pop-up Edit:
 * - Jika status warga Meninggal/Pindah: hanya status_keaktifan_warga yang diperbarui (§8.2).
 * - Jika status warga Aktif: pembaruan data reguler + status keaktifan (jika diubah).
 */
export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  const { id: idParam } = await context.params;
  const id = parseWargaId(idParam);
  if (id === null) {
    return NextResponse.json(
      { success: false, error: "ID warga tidak valid." },
      { status: 400 },
    );
  }

  try {
    const body = await request.json();
    const existingWarga = await getWargaById(id);

    let updatedWarga: WargaWithDerived = existingWarga;
    const isMeninggalOrPindah =
      existingWarga.status_keaktifan_warga === "Meninggal" ||
      existingWarga.status_keaktifan_warga === "Pindah";

    if (isMeninggalOrPindah) {
      // §8.2: Untuk status Meninggal atau Pindah, seluruh field locked kecuali status_keaktifan_warga
      if (
        body.status_keaktifan_warga &&
        body.status_keaktifan_warga !== existingWarga.status_keaktifan_warga
      ) {
        const validatedKeaktifan = updateStatusKeaktifanSchema.parse({
          status_keaktifan_warga: body.status_keaktifan_warga,
          tanggal_meninggal: body.tanggal_meninggal,
        });
        updatedWarga = await updateStatusKeaktifan(id, validatedKeaktifan);
      }
    } else {
      // Warga Aktif: perbarui field reguler
      const validatedUpdate = updateWargaSchema.parse(body);
      updatedWarga = await updateWarga(id, validatedUpdate);

      // Jika status keaktifan juga diubah dari Aktif ke Meninggal / Pindah
      if (
        body.status_keaktifan_warga &&
        body.status_keaktifan_warga !== existingWarga.status_keaktifan_warga
      ) {
        const validatedKeaktifan = updateStatusKeaktifanSchema.parse({
          status_keaktifan_warga: body.status_keaktifan_warga,
          tanggal_meninggal: body.tanggal_meninggal,
        });
        updatedWarga = await updateStatusKeaktifan(id, validatedKeaktifan);
      }
    }

    return NextResponse.json(
      { success: true, data: updatedWarga },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { success: false, error: error.errors[0]?.message ?? "Validasi gagal." },
        { status: 400 },
      );
    }

    if (error instanceof Error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: "Gagal memperbarui data warga." },
      { status: 500 },
    );
  }
}
