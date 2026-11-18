import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { requireRegistrationDesk } from "@/app/api/_authorization";
import { resolveEligibilityWarga } from "@/server/skrining";
import { updateStatusMedis } from "@/server/warga";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import { STATUS_MEDIS_VALUES } from "@/lib/validations/warga";
import { z } from "@/lib/validations/schema";

const payloadSchema = z.object({
  status_medis: z.enum(STATUS_MEDIS_VALUES).nullable(),
});

function parseWargaId(value: string): number | null {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/**
 * Status medis may only be changed by Meja Pendaftaran. The client sends only
 * the selected status; age, gender, target, and eligibility are re-derived by
 * the server from master_warga before persistence and in the response.
 */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ wargaId: string }> },
) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const { wargaId } = await context.params;
  const id = parseWargaId(wargaId);
  if (id === null) {
    return NextResponse.json({ code: "INVALID_WARGA_ID" }, { status: 400 });
  }

  try {
    const body: unknown = await request.json();
    const payload = payloadSchema.parse(body);
    const warga = await updateStatusMedis(id, payload);
    const eligibility = resolveEligibilityWarga(warga);

    await recordLogAktivitas({
      kategori_aktivitas: "Data Warga",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: "Petugas Meja Pendaftaran",
      jabatan_aktor_snapshot: "Meja Pendaftaran",
      deskripsi_aktivitas: `Mengubah Status Medis warga ${warga.nama} menjadi ${warga.status_medis ?? "Tidak Ada"}`,
    });

    return NextResponse.json({
      warga: {
        id: warga.id,
        jenis_kelamin: warga.jenis_kelamin,
        sasaran_individu: warga.sasaran_individu,
        status_medis: warga.status_medis,
        usia: warga.usia,
        usia_bulan: warga.usia_bulan,
      },
      eligibility,
    });
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        { code: "VALIDATION_ERROR", issues: error.flatten() },
        { status: 422 },
      );
    }

    if (error instanceof Error && error.message.includes("Record to update not found")) {
      return NextResponse.json({ code: "WARGA_NOT_FOUND" }, { status: 404 });
    }

    return NextResponse.json(
      {
        code: "STATUS_MEDIS_UPDATE_FAILED",
        message:
          error instanceof Error
            ? error.message
            : "Status medis tidak dapat diperbarui.",
      },
      { status: 400 },
    );
  }
}
