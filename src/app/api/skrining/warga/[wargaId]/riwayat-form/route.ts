import { NextResponse } from "next/server";
import {
  CANONICAL_K2_FORMS,
  CANONICAL_K3_FORMS,
  getRiwayatKunjunganPerForm,
} from "@/server/skrining";
import { JENIS_FORM_SKRINING_VALUES } from "@/lib/skrining";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const ALL_CANONICAL_FORMS = new Set<string>(JENIS_FORM_SKRINING_VALUES);
const K2_ALLOWED_FORMS = new Set<string>(CANONICAL_K2_FORMS);
const K3_ALLOWED_FORMS = new Set<string>(CANONICAL_K3_FORMS);

export async function GET(
  request: Request,
  context: { params: Promise<{ wargaId: string }> }
) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  const { wargaId: wargaIdStr } = await context.params;
  if (!/^\d+$/.test(wargaIdStr)) {
    return NextResponse.json({ message: "ID warga tidak valid." }, { status: 400 });
  }
  const wargaId = parseInt(wargaIdStr, 10);
  if (!Number.isSafeInteger(wargaId) || wargaId <= 0) {
    return NextResponse.json({ message: "ID warga tidak valid." }, { status: 400 });
  }

  const { searchParams } = new URL(request.url);
  const kategoriForm = searchParams.get("kategori_form")?.trim() ?? "";
  if (!kategoriForm) {
    return NextResponse.json(
      { message: "Parameter kategori_form wajib disertakan." },
      { status: 400 }
    );
  }

  if (!ALL_CANONICAL_FORMS.has(kategoriForm)) {
    return NextResponse.json(
      { message: "Parameter kategori_form tidak valid." },
      { status: 400 }
    );
  }

  // Pengetatan otorisasi akses riwayat form per modul
  const activeModule = authorization.module;
  if (activeModule === "Bidan") {
    // Bidan berhak mengakses seluruh form canonical
  } else if (activeModule === "Meja Kluster 2") {
    if (!K2_ALLOWED_FORMS.has(kategoriForm)) {
      return NextResponse.json(
        {
          code: "FORBIDDEN",
          message: "Meja Kluster 2 tidak berwenang mengakses riwayat form ini.",
        },
        { status: 403 }
      );
    }
  } else if (activeModule === "Meja Kluster 3") {
    if (!K3_ALLOWED_FORMS.has(kategoriForm)) {
      return NextResponse.json(
        {
          code: "FORBIDDEN",
          message: "Meja Kluster 3 tidak berwenang mengakses riwayat form ini.",
        },
        { status: 403 }
      );
    }
  } else {
    return NextResponse.json(
      {
        code: "FORBIDDEN",
        message: "Modul ini tidak berwenang mengakses riwayat form skrining.",
      },
      { status: 403 }
    );
  }

  try {
    const originCluster =
      activeModule === "Meja Kluster 2"
        ? "KLUSTER_2"
        : activeModule === "Meja Kluster 3"
          ? "KLUSTER_3"
          : undefined;
    const data = await getRiwayatKunjunganPerForm(wargaId, kategoriForm, {
      originCluster,
    });
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error fetching form visit history:", error);
    return NextResponse.json(
      { message: "Gagal memuat riwayat kunjungan form." },
      { status: 500, headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  }
}
