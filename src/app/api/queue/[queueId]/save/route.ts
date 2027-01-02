import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

import { simpanHasilSkriningK2, simpanHasilSkriningK3 } from "@/server/skrining";
import { SplitPayloadK2Input, SplitPayloadK3Input } from "@/lib/validations/skrining";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";
import {
  hasDangerousObjectKey,
  isPlainObject,
  sanitizeClientErrorMessage,
} from "@/lib/security";

import { requireAllowedModules } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const ALLOWED_ANNUAL_FORMS = new Set([
  "Form Kesehatan Jiwa",
  "Form SKILAS",
  "Form AKS",
]);

function parseSkippedAnnualForms(raw: unknown): string[] | undefined | null {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw) || raw.length > 10) return null;
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || !ALLOWED_ANNUAL_FORMS.has(item)) {
      return null;
    }
    if (!result.includes(item)) {
      result.push(item);
    }
  }
  return result;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const authorization = await requireAllowedModules([
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const body: unknown = await request.json().catch(() => null);
  if (!isPlainObject(body)) {
    return NextResponse.json(
      { message: "Data tidak boleh kosong." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const category = body.category;

  if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
    return NextResponse.json(
      { message: "Kategori meja tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const expectedModule =
    category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  if (authorization.module !== expectedModule) {
    return NextResponse.json(
      { code: "FORBIDDEN" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  if (hasDangerousObjectKey(body.payload)) {
    return NextResponse.json(
      { message: "Struktur payload skrining tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const skippedAnnualForms = parseSkippedAnnualForms(body.skippedAnnualForms);
  if (skippedAnnualForms === null) {
    return NextResponse.json(
      { message: "Parameter skippedAnnualForms tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { queueId } = await context.params;
    const deskModule = expectedModule;
    const petugas = await requirePetugasAktifForWrite(deskModule);
    const skipAnnualFollowUp = Boolean(body.skipAnnualFollowUp);
    const isLastAnnualForm = Boolean(body.isLastAnnualForm);

    if (category === "KLUSTER_2") {
      const payload = body.payload as SplitPayloadK2Input;
      const result = await simpanHasilSkriningK2(payload, {
        queueId,
        skipAnnualFollowUp,
        isLastAnnualForm,
        skippedAnnualForms,
        pencatatKaderId: petugas.kaderId,
        pencatatNamaSnapshot: petugas.namaSnapshot,
      });

      return NextResponse.json(
        {
          success: true,
          ...result,
        },
        { headers: NO_STORE_HEADERS },
      );
    }

    const payload = body.payload as SplitPayloadK3Input;
    const result = await simpanHasilSkriningK3(payload, {
      queueId,
      skipAnnualFollowUp,
      isLastAnnualForm,
      skippedAnnualForms,
      pencatatKaderId: petugas.kaderId,
      pencatatNamaSnapshot: petugas.namaSnapshot,
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          message: error.issues[0]?.message || "Validasi data gagal.",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    console.error("[POST /api/queue/[queueId]/save] Error:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Gagal menyimpan hasil skrining.",
        ),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
