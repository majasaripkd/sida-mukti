import { NextResponse } from "next/server";
import { updateHasilSkriningK2, updateHasilSkriningK3 } from "@/server/skrining";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { resolveNamaBidanAktif } from "@/server/petugas-aktif";

/**
 * Route Handler PATCH /api/bidan/master-warga/skrining
 *
 * Mengizinkan Bidan memperbarui hasil skrining untuk seluruh formulir (Kluster 2 & Kluster 3).
 * Menjalankan validasi dan immutability check yang sama dengan Meja Kluster,
 * dan secara otomatis mensinkronkan hasil pemeriksaan ke seluruh sistem posyandu.
 */
export async function PATCH(request: Request) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  if (authorization.module !== "Bidan") {
    return NextResponse.json(
      { message: "Hanya modul Bidan yang berhak memperbarui data hasil skrining melalui menu ini." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { hasilSkriningId, updatedFields } = body;

    if (!hasilSkriningId || typeof hasilSkriningId !== "number") {
      return NextResponse.json(
        { message: "Parameter hasilSkriningId wajib diisi dan bertipe angka." },
        { status: 400 }
      );
    }

    const session = await auth();
    const namaAktor = await resolveNamaBidanAktif(session?.user?.name);

    // Cek kategori form skrining untuk menentukan handler Kluster 2 atau Kluster 3
    const existing = await prisma.hasil_skrining.findUnique({
      where: { id: hasilSkriningId },
      select: { id: true, kategori_form_skrining: true },
    });

    if (!existing) {
      return NextResponse.json(
        { message: "Data hasil skrining tidak ditemukan." },
        { status: 404 }
      );
    }

    const KLUSTER_2_FORMS = new Set([
      "Form Bayi/Balita/Apras",
      "Form Anak/Remaja",
      "Form Ibu Hamil",
      "Form Ibu Nifas/Menyusui",
    ]);

    let result;
    if (KLUSTER_2_FORMS.has(existing.kategori_form_skrining)) {
      result = await updateHasilSkriningK2(
        hasilSkriningId,
        updatedFields ?? {},
        namaAktor,
        "Bidan",
        { pengeditKaderId: null },
      );
    } else {
      result = await updateHasilSkriningK3(
        hasilSkriningId,
        updatedFields ?? {},
        namaAktor,
        "Bidan",
        { pengeditKaderId: null },
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error("Error updating screening result from Bidan Master Warga:", error);
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Gagal memperbarui hasil skrining." },
      { status: 500 }
    );
  }
}
