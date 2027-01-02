import { NextResponse } from "next/server";
import { updateHasilSkriningK2, updateHasilSkriningK3 } from "@/server/skrining";
import { requireBidanModule } from "@/app/api/_authorization";
import prisma from "@/lib/prisma";
import { resolveNamaBidanAktif } from "@/server/petugas-aktif";
import {
  hasDangerousObjectKey,
  isPlainObject,
  parseStrictPositiveInt,
  sanitizeClientErrorMessage,
} from "@/lib/security";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };
const MAX_UPDATED_FIELDS_BYTES = 64 * 1024;

const KLUSTER_2_FORMS = new Set([
  "Form Bayi/Balita/Apras",
  "Form Anak/Remaja",
  "Form Ibu Hamil",
  "Form Ibu Nifas/Menyusui",
]);

const K2_SASARAN_SET = new Set([
  "Bayi",
  "Balita",
  "Apras",
  "Anak",
  "Remaja",
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
]);

function isRecordFromKluster2(record: {
  kategori_form_skrining: string;
  sesi_kehamilan_id: string | null;
  riwayat_pendaftaran?: {
    nomor_antrean: string;
    sasaran_saat_daftar: string;
  } | null;
}): boolean {
  if (KLUSTER_2_FORMS.has(record.kategori_form_skrining)) {
    return true;
  }
  if (record.kategori_form_skrining === "Form Kesehatan Jiwa") {
    if (record.sesi_kehamilan_id) return true;
    const nomor = record.riwayat_pendaftaran?.nomor_antrean?.trim().toUpperCase() ?? "";
    if (nomor.startsWith("A")) return true;
    if (nomor.startsWith("B")) return false;
    const sasaran = record.riwayat_pendaftaran?.sasaran_saat_daftar ?? "";
    if (K2_SASARAN_SET.has(sasaran)) return true;
  }
  return false;
}

/**
 * Route Handler PATCH /api/bidan/master-warga/skrining
 *
 * Mengizinkan Bidan memperbarui hasil skrining untuk seluruh formulir (Kluster 2 & Kluster 3).
 * Menjalankan validasi dan immutability check yang sama dengan Meja Kluster,
 * dan secara otomatis mensinkronkan hasil pemeriksaan ke seluruh sistem posyandu.
 */
export async function PATCH(request: Request) {
  const authorization = await requireBidanModule();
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
        { message: "Parameter hasilSkriningId wajib diisi dan berupa bilangan bulat positif." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const rawUpdatedFields =
      body.updatedFields === undefined ? {} : body.updatedFields;
    if (!isPlainObject(rawUpdatedFields) || hasDangerousObjectKey(rawUpdatedFields)) {
      return NextResponse.json(
        { message: "Parameter updatedFields wajib berupa objek JSON yang aman." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    if (JSON.stringify(rawUpdatedFields).length > MAX_UPDATED_FIELDS_BYTES) {
      return NextResponse.json(
        { message: "Ukuran data pembaruan melebihi batas maksimal." },
        { status: 413, headers: NO_STORE_HEADERS },
      );
    }

    const namaAktor = await resolveNamaBidanAktif(authorization.name);

    // Cek kategori form skrining & asal kluster (penting untuk Form Kesehatan Jiwa bersama)
    const existing = await prisma.hasil_skrining.findUnique({
      where: { id: hasilSkriningId },
      select: {
        id: true,
        kategori_form_skrining: true,
        sesi_kehamilan_id: true,
        riwayat_pendaftaran: {
          select: {
            nomor_antrean: true,
            sasaran_saat_daftar: true,
          },
        },
      },
    });

    if (!existing) {
      return NextResponse.json(
        { message: "Data hasil skrining tidak ditemukan." },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    const result = isRecordFromKluster2(existing)
      ? await updateHasilSkriningK2(
          hasilSkriningId,
          rawUpdatedFields,
          namaAktor,
          "Bidan",
          { pengeditKaderId: null },
        )
      : await updateHasilSkriningK3(
          hasilSkriningId,
          rawUpdatedFields,
          namaAktor,
          "Bidan",
          { pengeditKaderId: null },
        );

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.error("Error updating screening result from Bidan Master Warga:", error);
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
