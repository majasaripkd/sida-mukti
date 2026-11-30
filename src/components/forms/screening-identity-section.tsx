"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { FormField, FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { cn, formatJenisKelamin, formatStatusPernikahan } from "@/lib/utils";
import { saveScreeningIdentityDraft } from "@/lib/screening-draft";
import type { QueueCategory } from "@/types/queue";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";

export interface ScreeningIdentity {
  jenisKelamin: string;
  jabatan?: string | null;
  nama: string;
  namaAyah: string | null;
  namaBidan?: string | null;
  namaIbu: string | null;
  namaKader?: string | null;
  namaPasangan: string | null;
  nik: string;
  noHp: string | null;
  rtRw: string;
  statusPernikahan?: string | null;
  tanggalLahir: string;
}

type OptionalIdentityKey = "namaPasangan" | "namaAyah" | "namaIbu" | "noHp";

type OptionalIdentityValues = Record<OptionalIdentityKey, string | null>;

const optionalFields: Array<{
  key: OptionalIdentityKey;
  label: string;
  maxLength: number;
}> = [
    { key: "namaPasangan", label: "Nama Pasangan", maxLength: 100 },
    { key: "namaAyah", label: "Nama Ayah", maxLength: 100 },
    { key: "namaIbu", label: "Nama Ibu", maxLength: 100 },
    { key: "noHp", label: "No. HP", maxLength: 15 },
  ];

function formatDateOnly(isoDate: string): string {
  const dateOnly = isoDate.slice(0, 10);
  const [year, month, day] = dateOnly.split("-");
  return year && month && day ? `${day}/${month}/${year}` : isoDate;
}

function LockedField({ label, value }: Readonly<{ label: string; value: string | null }>) {
  return (
    <label className="grid gap-1.5 text-sm font-semibold text-foreground">
      {label}
      <Input value={value ?? ""} readOnly aria-readonly="true" className="h-8 text-xs bg-muted text-muted-foreground cursor-not-allowed" />
    </label>
  );
}

/**
 * The only editable identity fields in a screening form. A field can be
 * completed only while its canonical master_warga value is NULL; every other
 * identity value stays read-only and does not expose an override control.
 */
export function ScreeningIdentitySection({
  category,
  identity: initialIdentity,
  queueId,
  nomorAntrean,
  initialDraft,
}: Readonly<{
  category: QueueCategory;
  identity: ScreeningIdentity;
  queueId: string;
  nomorAntrean?: string;
  initialDraft?: Partial<OptionalIdentityValues> | null;
}>) {
  const [identity, setIdentity] = useState(initialIdentity);
  const [draft, setDraft] = useState<OptionalIdentityValues>(() => ({
    namaAyah: initialDraft?.namaAyah !== undefined ? initialDraft.namaAyah : initialIdentity.namaAyah,
    namaIbu: initialDraft?.namaIbu !== undefined ? initialDraft.namaIbu : initialIdentity.namaIbu,
    namaPasangan: initialDraft?.namaPasangan !== undefined ? initialDraft.namaPasangan : initialIdentity.namaPasangan,
    noHp: initialDraft?.noHp !== undefined ? initialDraft.noHp : initialIdentity.noHp,
  }));
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const editableKeys = useMemo(
    () => optionalFields
      .filter((field) => identity[field.key] === null)
      .map((field) => field.key),
    [identity],
  );

  const hasChanges = editableKeys.some((key) => (draft[key] ?? "").trim().length > 0);

  function updateDraft(key: OptionalIdentityKey, value: string) {
    setMessage(null);
    setDraft((current) => {
      const next = {
        ...current,
        [key]: key === "noHp" ? value.replace(/[^0-9]/g, "") : value,
      };
      saveScreeningIdentityDraft(queueId, next);
      return next;
    });
  }

  async function saveOptionalIdentity() {
    if (!hasChanges || isSaving) return;

    const payload: Partial<Record<OptionalIdentityKey, string>> = {};
    for (const key of editableKeys) {
      const value = draft[key]?.trim() ?? "";
      if (value) payload[key] = value;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetchClient(`/api/queue/${queueId}/identity`, {
        body: JSON.stringify({ category, ...payload }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "screening-identity/save",
      });
      const body = await readJsonSafely<{ identity?: OptionalIdentityValues; message?: string; error?: string }>(response);
      if (!response.ok || !body?.identity) {
        throw new Error(
          extractResponseErrorMessage(body, "Data identitas tidak dapat diperbarui."),
        );
      }

      setIdentity((current) => ({ ...current, ...body.identity }));
      setDraft((current) => ({ ...current, ...body.identity }));
      saveScreeningIdentityDraft(queueId, body.identity);
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Data identitas tidak dapat diperbarui.",
          "screening-identity/save",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <FormSection title="Identitas">
      <FormField>
        <div className="grid gap-3 md:grid-cols-2">
          <LockedField label="NIK" value={identity.nik} />
          {nomorAntrean ? <LockedField label="Nomor Antrean" value={nomorAntrean} /> : null}
          <LockedField label="Nama" value={identity.nama} />
          <LockedField label="Tanggal Lahir" value={formatDateOnly(identity.tanggalLahir)} />
          <LockedField label="Jenis Kelamin" value={formatJenisKelamin(identity.jenisKelamin)} />
          <LockedField label="RT/RW" value={identity.rtRw} />
          <LockedField label="Status Pernikahan" value={formatStatusPernikahan(identity.statusPernikahan)} />
        </div>
      </FormField>

      <FormField>
        <div className="grid gap-3 md:grid-cols-2">
          {optionalFields.map((field) => {
            const isEditable = identity[field.key] === null;
            const value = isEditable ? (draft[field.key] ?? "") : (identity[field.key] ?? "");
            return (
              <label key={field.key} className="grid gap-1.5 text-sm font-semibold text-foreground">
                {field.label}
                <Input
                  value={value}
                  readOnly={!isEditable}
                  aria-readonly={!isEditable}
                  maxLength={field.maxLength}
                  inputMode={field.key === "noHp" ? "numeric" : undefined}
                  pattern={field.key === "noHp" ? "[0-9]*" : undefined}
                  onChange={(event) => updateDraft(field.key, event.target.value)}
                  className={cn("h-8 text-xs", !isEditable && "bg-muted text-muted-foreground cursor-not-allowed")}
                  placeholder={isEditable ? "Opsional" : undefined}
                />
              </label>
            );
          })}
        </div>
        {editableKeys.length > 0 ? (
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button
              type="button"
              onClick={() => void saveOptionalIdentity()}
              disabled={!hasChanges}
              isLoading={isSaving}
              loadingLabel="Menyimpan"
            >
              Simpan Data Identitas
            </Button>
            <p className="text-[10px] text-muted-foreground italic">
              Hanya data pelengkap yang belum tersedia pada master warga yang dapat diisi di form skrining.
            </p>
          </div>
        ) : null}
        {message ? <p role="alert" className="mt-3 text-sm text-destructive">{message}</p> : null}
      </FormField>
    </FormSection>
  );
}
