"use client";

import * as React from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { FormAnakRemaja } from "@/components/forms/k2/form-anak-remaja";
import { FormBayiBalitaApras } from "@/components/forms/k2/form-bayi-balita-apras";
import { FormIbuHamil } from "@/components/forms/k2/form-ibu-hamil";
import { FormIbuNifasMenyusui } from "@/components/forms/k2/form-ibu-nifas-menyusui";
import { FormDewasaLansia } from "@/components/forms/k3/form-dewasa-lansia";
import { FormSkilas } from "@/components/forms/k3/form-skilas";
import { FormAks } from "@/components/forms/k3/form-aks";
import { type ScreeningIdentity } from "@/components/forms/screening-identity-section";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";
import { FormKesehatanJiwa } from "@/components/forms/shared/form-kesehatan-jiwa";
import { Button } from "@/components/ui/button";
import { FormField, FormSection } from "@/components/ui/form-section";
import { Input } from "@/components/ui/input";
import { PhoneCall, ArrowUp, CheckCircle2, UserCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { usePetugasAktifOptional } from "@/components/petugas-aktif-provider";
import { PETUGAS_REQUIRED_CODE } from "@/lib/petugas-format";
import {
  findScreeningErrorTarget,
  highlightScreeningError,
  clearScreeningErrorHighlights,
  scrollAndFocusScreeningError,
  scanUnansweredScreeningQuestions,
  type UnansweredSectionGroup,
} from "@/lib/screening-validation-focus";
import type { QueueCategory, QueueStatus } from "@/types/queue";
import type {
  RiwayatDataAwalBlok,
  RiwayatDataAwalSavedPayload,
} from "@/lib/validations/riwayat-data-awal";
import {
  loadScreeningDraft,
  saveScreeningFormDraft,
  saveScreeningNavigationDraft,
  removeScreeningDraft,
  cleanOldScreeningDrafts,
  type ScreeningDraft,
} from "@/lib/screening-draft";

interface ScreeningContext {
  forms: Array<{ jenisForm: string; ownerCategory: "K2" | "K3" }>;
  identity: ScreeningIdentity;
  nomorAntrean?: string;
  queueId: string;
  residentName: string;
  sasaranIndividu: string;
  status: QueueStatus;
  usia: number;
  usiaBulan: number;
  bbLahir: number | null;
  tbLahir: number | null;
  /** BB bulan sebelumnya untuk komparasi otomatis Kesimpulan Penimbangan BB. null jika tidak ada riwayat. */
  bbBulanSebelumnya: number | null;
  /** Status kehadiran penimbangan bulan sebelumnya untuk Bayi/Balita/Apras. */
  statusPenimbanganSebelumnya?: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT";
  /**
   * Data Riwayat Keluarga (Penyakit) dari kunjungan pertama Form Anak/Remaja.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   * Ref: K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali.
   */
  riwayatKeluargaPenyakit: string[] | null;
  /**
   * Data Riwayat Diri Sendiri dari kunjungan pertama Form Dewasa/Lansia.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   * Ref: K3_DewasaLansia.md §Identitas › Aturan Pengisian Data Riwayat dan Perilaku.
   */
  riwayatDiriSendiri: string[] | null;
  /**
   * Data Perilaku Berisiko Diri Sendiri dari kunjungan pertama Form Anak/Remaja atau Form Dewasa/Lansia.
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   * Ref: K2_AnakRemaja.md & K3_DewasaLansia.md.
   */
  perilakuBerisikoDiriSendiri: string[] | null;
  /** Catatan referensi evaluasi Section 4 (Kadar Hb & Anemia) untuk Anak/Remaja */
  riwayatEvaluasiTahunan?: boolean;
  catatanEvaluasiSebelumnya: string | null;
  /**
   * Data kehamilan 1x manual (K2_Ibu_Hamil.md §Identitas).
   * null = belum pernah diisi (kunjungan pertama); non-null = sudah diisi (terkunci).
   */
  data1xIbuHamil: {
    jarak_anak_sebelumnya: string | null;
    hamil_anak_ke: number | null;
    bb_sebelum_hamil: number | null;
    tb_sebelum_hamil: number | null;
  } | null;
  /**
   * Konteks siklus reproduksi/kehamilan aktif (K2_Ibu_Hamil.md §Section 1).
   * null = sasaran bukan Ibu Hamil atau tidak ada sesi aktif.
   */
  kehamilanSiklus: {
    id_sesi_kehamilan: string;
    tanggal_kunjungan_pertama: string | null;
    usia_kehamilan_awal: number | null;
    isKunjunganPertama: boolean;
    isKalkulasiFrozen: boolean;
    usiaKehamilanKalkulasi: number | null;
  } | null;
  /**
   * Data persalinan 1x manual (K2_Ibu_NifasMenyusui.md §Identitas).
   * null = belum pernah diisi (kunjungan pertama) atau sasaran bukan Ibu Nifas/Menyusui.
   */
  data1xNifasMenyusui: import("@/lib/validations/k2-ibu-nifas-menyusui").IdentitasData1xPersalinanInput | null;
  wargaId?: number;
  riwayatPendaftaranId?: number;
  sudahTerisiKjTahunIni?: boolean;
  sudahTerisiSkilasTahunIni?: boolean;
  sudahTerisiAksTahunIni?: boolean;
  isPrimarySaved?: boolean;
  pendingAnnualForms?: string[];
  primaryPayloadAnswers?: Record<string, unknown> | null;
}

const sasaranUsiaBulan = new Set(["Bayi", "Balita", "Apras"]);

/**
 * The known derived-age display adapts to the individual target. Clinical
 * question schemas are intentionally supplied by their form specifications,
 * rather than inferred at this shared gate.
 */
function RelevantDerivedField({
  sasaranIndividu,
  usia,
  usiaBulan,
}: Readonly<{
  sasaranIndividu: string;
  usia: number;
  usiaBulan: number;
}>) {
  const isUsiaBulan = sasaranUsiaBulan.has(sasaranIndividu);
  return (
    <label className="grid gap-1.5 text-sm font-medium text-foreground">
      {isUsiaBulan ? "Usia Bulan" : "Usia"}
      <Input
        value={String(isUsiaBulan ? usiaBulan : usia)}
        readOnly
        aria-readonly="true"
        aria-label={isUsiaBulan ? "Usia Bulan" : "Usia"}
      />
    </label>
  );
}

function ScreeningFormCard({
  form,
  queueId,
  category,
  identity,
  sasaranIndividu,
  usia,
  usiaBulan,
  bbLahir,
  tbLahir,
  bbBulanSebelumnya,
  statusPenimbanganSebelumnya,
  riwayatKeluargaPenyakit,
  riwayatDiriSendiri,
  perilakuBerisikoDiriSendiri,
  riwayatEvaluasiTahunan,
  catatanEvaluasiSebelumnya,
  data1xIbuHamil,
  kehamilanSiklus,
  data1xNifasMenyusui,
  draftAnswers,
  onPayloadChange,
  onEditStateChange,
  onRiwayatDataAwalSaved,
  onRequirePetugas,
}: Readonly<{
  form: { jenisForm: string; ownerCategory: "K2" | "K3" };
  queueId: string;
  category: QueueCategory;
  identity: ScreeningIdentity;
  sasaranIndividu: string;
  usia: number;
  usiaBulan: number;
  /** Passed to Form Bayi/Balita/Apras for the 1x-manual data rule. */
  bbLahir: number | null;
  tbLahir: number | null;
  /** Passed to Form Bayi/Balita/Apras for automatic BB comparison. */
  bbBulanSebelumnya: number | null;
  /** Passed to Form Bayi/Balita/Apras for previous attendance status. */
  statusPenimbanganSebelumnya?: "HADIR_RUTIN" | "ABSEN_LEWAT_BULAN" | "BELUM_ADA_RIWAYAT";
  /** Passed to Form Anak/Remaja & Form Dewasa/Lansia for the 1x-manual data rule. */
  riwayatKeluargaPenyakit: string[] | null;
  riwayatDiriSendiri: string[] | null;
  perilakuBerisikoDiriSendiri: string[] | null;
  /** Passed to Form Anak/Remaja for Section 4 evaluasi sebelumnya */
  riwayatEvaluasiTahunan?: boolean;
  catatanEvaluasiSebelumnya: string | null;
  /** Passed to Form Ibu Hamil for 1x-manual data rule. */
  data1xIbuHamil: ScreeningContext["data1xIbuHamil"];
  /** Passed to Form Ibu Hamil for kehamilan siklus context. */
  kehamilanSiklus: ScreeningContext["kehamilanSiklus"];
  /** Passed to Form Ibu Nifas/Menyusui for 1x-manual data persalinan rule. */
  data1xNifasMenyusui: ScreeningContext["data1xNifasMenyusui"];
  draftAnswers?: Record<string, unknown> | null;
  onPayloadChange?: (payload: {
    answers: Record<string, unknown>;
    kesimpulanRujukan: boolean;
    indikatorTbcPositif: boolean;
    isValid: boolean;
    errors?: string[];
  }) => void;
  onEditStateChange?: (blok: RiwayatDataAwalBlok, isEditing: boolean) => void;
  onRiwayatDataAwalSaved?: (saved: RiwayatDataAwalSavedPayload) => void;
  onRequirePetugas?: () => void;
}>) {
  return (
    <article className="screening-form-scope space-y-3 rounded-lg border bg-card p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{form.jenisForm}</h2>
      </div>

      {/*
       * Form Bayi/Balita/Apras — Identitas 1x Manual
       * (K2_BayiBalitaApras.md §Identitas > Aturan Pengisian Data 1x secara Manual)
       *
       * Berat Badan Lahir dan Tinggi Badan Lahir ditampilkan di bagian atas
       * form ini. Pada kunjungan pertama field dapat diisi; kunjungan ke-2+
       * field terkunci (read-only) karena data berasal dari riwayat skrining.
       */}
      {form.jenisForm === "Form Bayi/Balita/Apras" ? (
        <FormBayiBalitaApras
          queueId={queueId}
          category={category}
          nama={identity.nama}
          jenisKelamin={identity.jenisKelamin}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          usiaBulan={usiaBulan}
          namaIbu={identity.namaIbu}
          namaAyah={identity.namaAyah}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          bbLahir={bbLahir}
          tbLahir={tbLahir}
          bbBulanSebelumnya={bbBulanSebelumnya}
          statusPenimbanganSebelumnya={statusPenimbanganSebelumnya}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Form Anak/Remaja — Identitas 1x Manual
       * (K2_AnakRemaja.md §Identitas › Aturan Pengisian Data Satu Kali)
       *
       * Riwayat Keluarga (Penyakit) dan Perilaku Berisiko Diri Sendiri
       * ditampilkan di bagian atas form ini (section Identitas).
       * Pada kunjungan pertama field dapat diisi; kunjungan ke-2+
       * field terkunci (read-only) karena data berasal dari riwayat skrining.
       */}
      {form.jenisForm === "Form Anak/Remaja" ? (
        <FormAnakRemaja
          queueId={queueId}
          category={category}
          nama={identity.nama}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          namaIbu={identity.namaIbu}
          namaAyah={identity.namaAyah}
          usia={usia}
          jenisKelamin={identity.jenisKelamin}
          riwayatKeluargaPenyakit={riwayatKeluargaPenyakit}
          perilakuBerisikoDiriSendiri={perilakuBerisikoDiriSendiri}
          riwayatEvaluasiTahunan={riwayatEvaluasiTahunan}
          catatanEvaluasiSebelumnya={catatanEvaluasiSebelumnya}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Form Ibu Hamil — Data 1x Manual & Siklus Kehamilan
       * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)
       * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
       */}
      {/*
       * Form Ibu Hamil — Data 1x Manual & Siklus Kehamilan.
       * FormIbuHamil merender seluruh section-nya sendiri (Identitas, Section 1,
       * Section 2), sehingga blok Section 2 generik di bawah dikecualikan
       * untuk jenisForm ini.
       * (K2_Ibu_Hamil.md §Identitas › Aturan Pengisian Data Kehamilan Satu Kali)
       * (K2_Ibu_Hamil.md §Section 1 – Usia Kehamilan)
       */}
      {form.jenisForm === "Form Ibu Hamil" ? (
        <FormIbuHamil
          queueId={queueId}
          category={category}
          nama={identity.nama}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          rtRw={identity.rtRw}
          namaPasangan={identity.namaPasangan}
          noHp={identity.noHp}
          data1xManual={
            data1xIbuHamil
              ? {
                jarak_anak_sebelumnya: (data1xIbuHamil.jarak_anak_sebelumnya ?? undefined) as import("@/lib/validations/k2-ibu-hamil").JarakAnakOption | undefined,
                hamil_anak_ke: data1xIbuHamil.hamil_anak_ke ?? undefined,
                bb_sebelum_hamil: data1xIbuHamil.bb_sebelum_hamil ?? undefined,
                tb_sebelum_hamil: data1xIbuHamil.tb_sebelum_hamil ?? undefined,
              }
              : null
          }
          isKunjunganPertama={kehamilanSiklus?.isKunjunganPertama ?? true}
          usiaKehamilanAwal={kehamilanSiklus?.usia_kehamilan_awal ?? null}
          tanggalKunjunganPertama={kehamilanSiklus?.tanggal_kunjungan_pertama ?? null}
          usiaKehamilanKalkulasi={kehamilanSiklus?.usiaKehamilanKalkulasi ?? null}
          isKalkulasiFrozen={kehamilanSiklus?.isKalkulasiFrozen ?? false}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Form Ibu Nifas/Menyusui — Identitas & Data 1x Manual Persalinan
       * (K2_Ibu_NifasMenyusui.md §Identitas › Aturan Pengisian Data Persalinan)
       */}
      {form.jenisForm === "Form Ibu Nifas/Menyusui" ? (
        <FormIbuNifasMenyusui
          queueId={queueId}
          category={category}
          nama={identity.nama}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          rtRw={identity.rtRw}
          namaPasangan={identity.namaPasangan}
          noHp={identity.noHp}
          data1xManual={data1xNifasMenyusui}
          statusMedis={sasaranIndividu}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Form Dewasa/Lansia — Identitas 1x Manual Riwayat dan Perilaku
       * (K3_DewasaLansia.md §Identitas › Aturan Pengisian Data Riwayat dan Perilaku)
       */}
      {form.jenisForm === "Form Dewasa/Lansia" ? (
        <FormDewasaLansia
          queueId={queueId}
          category={category}
          nama={identity.nama}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          usia={usia}
          jenisKelamin={identity.jenisKelamin}
          statusPernikahan={identity.statusPernikahan}
          riwayatKeluargaPenyakit={riwayatKeluargaPenyakit}
          riwayatDiriSendiri={riwayatDiriSendiri}
          perilakuBerisikoDiriSendiri={perilakuBerisikoDiriSendiri}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Form SKILAS — Identitas Usia, Section 1, Section 2, Section 3
       * (K3_Skilas.md)
       */}
      {form.jenisForm === "Form SKILAS" ? (
        <FormSkilas
          nama={identity.nama}
          jenisKelamin={identity.jenisKelamin}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          statusPernikahan={identity.statusPernikahan}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
        />
      ) : null}

      {/*
       * Form AKS — Identitas & Aturan Pengisian Data Riwayat dan Perilaku
       * (K3_Aks.md)
       */}
      {form.jenisForm === "Form AKS" ? (
        <FormAks
          queueId={queueId}
          category={category}
          nama={identity.nama}
          jenisKelamin={identity.jenisKelamin}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          statusPernikahan={identity.statusPernikahan}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          riwayatKeluargaPenyakit={riwayatKeluargaPenyakit}
          riwayatDiriSendiri={riwayatDiriSendiri}
          perilakuBerisikoDiriSendiri={perilakuBerisikoDiriSendiri}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
          onEditStateChange={onEditStateChange}
          onRiwayatDataAwalSaved={onRiwayatDataAwalSaved}
          onRequirePetugas={onRequirePetugas}
        />
      ) : null}

      {/*
       * Blok Section 2 generik (Usia/Usia Bulan) hanya untuk form yang tidak
       * merender section-nya sendiri.
       */}
      {form.jenisForm !== "Form Bayi/Balita/Apras" &&
        form.jenisForm !== "Form Anak/Remaja" &&
        form.jenisForm !== "Form Ibu Hamil" &&
        form.jenisForm !== "Form Ibu Nifas/Menyusui" &&
        form.jenisForm !== "Form Dewasa/Lansia" &&
        form.jenisForm !== "Form SKILAS" &&
        form.jenisForm !== "Form Kesehatan Jiwa" &&
        form.jenisForm !== "Form AKS" ? (
        <FormSection title="Section 2">
          <FormField>
            <RelevantDerivedField
              sasaranIndividu={sasaranIndividu}
              usia={usia}
              usiaBulan={usiaBulan}
            />
          </FormField>
        </FormSection>
      ) : null}

      {form.jenisForm === "Form Kesehatan Jiwa" ? (
        <FormKesehatanJiwa
          nama={identity.nama}
          jenisKelamin={identity.jenisKelamin}
          nik={identity.nik}
          tanggalLahir={identity.tanggalLahir}
          usia={usia}
          statusPernikahan={identity.statusPernikahan}
          rtRw={identity.rtRw}
          noHp={identity.noHp}
          draftAnswers={draftAnswers}
          onPayloadChange={onPayloadChange}
        />
      ) : null}
    </article>
  );
}

export function QueueScreeningGate({
  category,
  context: initialContext,
}: Readonly<{ category: QueueCategory; context: ScreeningContext }>) {
  const [context, setContext] = useState(initialContext);
  const [message, setMessage] = useState<string | null>(null);
  const [activeErrorTarget, setActiveErrorTarget] = useState<HTMLElement | null>(null);
  const [isMutating, setIsMutating] = useState(false);

  const initialPendingAnnual = initialContext.pendingAnnualForms ?? [];
  const initialIsPrimarySaved = Boolean(initialContext.isPrimarySaved);

  const [showAnnualModal, setShowAnnualModal] = useState(false);
  const [showSkipConfirmModal, setShowSkipConfirmModal] = useState(false);
  const [showSaveSuccessModal, setShowSaveSuccessModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [screeningDraft, setScreeningDraft] = useState<ScreeningDraft | null>(null);
  const [editingBlocks, setEditingBlocks] = useState<Record<string, boolean>>({});
  const editingBlocksRef = useRef<Record<string, boolean>>({});
  const petugasCtx = usePetugasAktifOptional();

  const handleEditStateChange = useCallback(
    (blok: RiwayatDataAwalBlok, isEditing: boolean) => {
      editingBlocksRef.current = {
        ...editingBlocksRef.current,
        [blok]: isEditing,
      };
      setEditingBlocks((prev) => {
        if (prev[blok] === isEditing) return prev;
        return { ...prev, [blok]: isEditing };
      });
    },
    [],
  );

  const handleRiwayatDataAwalSaved = useCallback(
    (saved: RiwayatDataAwalSavedPayload) => {
      setContext((current) => {
        if (saved.blok === "K3_RIWAYAT_PERILAKU") {
          return {
            ...current,
            riwayatKeluargaPenyakit: saved.data.riwayat_keluarga_penyakit,
            riwayatDiriSendiri: saved.data.riwayat_diri_sendiri,
            perilakuBerisikoDiriSendiri: saved.data.perilaku_berisiko_diri_sendiri,
          };
        }
        if (saved.blok === "K2_ANAK_REMAJA_RIWAYAT_PERILAKU") {
          return {
            ...current,
            riwayatKeluargaPenyakit: saved.data.riwayat_keluarga_penyakit,
            perilakuBerisikoDiriSendiri: saved.data.perilaku_berisiko_diri_sendiri,
          };
        }
        if (saved.blok === "K2_BAYI_BALITA_APRAS_DATA_AWAL") {
          return {
            ...current,
            bbLahir: saved.data.berat_badan_lahir,
            tbLahir: saved.data.tinggi_badan_lahir,
          };
        }
        if (saved.blok === "K2_IBU_HAMIL_DATA_AWAL") {
          return {
            ...current,
            data1xIbuHamil: {
              jarak_anak_sebelumnya: saved.data.jarak_anak_sebelumnya,
              hamil_anak_ke: saved.data.hamil_anak_ke,
              bb_sebelum_hamil: saved.data.bb_sebelum_hamil,
              tb_sebelum_hamil: saved.data.tb_sebelum_hamil,
            },
          };
        }
        if (saved.blok === "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL") {
          return {
            ...current,
            data1xNifasMenyusui: {
              anak_ke: saved.data.anak_ke,
              tempat_bersalin: saved.data.tempat_bersalin,
              cara_persalinan: saved.data.cara_persalinan,
              bb_sebelum_hamil: saved.data.bb_sebelum_hamil,
              tb_sebelum_hamil: saved.data.tb_sebelum_hamil,
              tanggal_bersalin: saved.data.tanggal_bersalin
                ? new Date(`${saved.data.tanggal_bersalin}T00:00:00.000Z`)
                : null,
            },
          };
        }
        return current;
      });
      setMessage((prev) =>
        prev && prev.includes("belum disimpan atau dibatalkan") ? null : prev,
      );
    },
    [],
  );

  const handleRequirePetugas = useCallback(() => {
    petugasCtx?.openModal();
  }, [petugasCtx]);

  useEffect(() => {
    cleanOldScreeningDrafts();
    if (context.queueId) {
      const draft = loadScreeningDraft(context.queueId);
      setScreeningDraft(draft);

      if (draft) {
        const validPending = context.pendingAnnualForms ?? [];
        const restoredSkipped = Array.isArray(draft.skippedAnnualForms)
          ? draft.skippedAnnualForms
          : [];

        if (restoredSkipped.length > 0) {
          setSkippedAnnualForms(restoredSkipped);
        }

        const adjustedPending = validPending.filter((f) => !restoredSkipped.includes(f));
        setPendingAnnualFormsState(adjustedPending);

        if (
          draft.activeSharedForm &&
          validPending.includes(draft.activeSharedForm)
        ) {
          setActiveSharedForm(draft.activeSharedForm);
        } else if (restoredSkipped.length > 0 && adjustedPending.length > 0) {
          setActiveSharedForm(adjustedPending[0] ?? null);
        }
      }
    }
    setMounted(true);
  }, [context.queueId, context.pendingAnnualForms]);

  const handleRedirectToDashboard = useCallback(() => {
    window.location.assign(
      category === "KLUSTER_2"
        ? "/meja-kluster-2/antrean"
        : "/meja-kluster-3/antrean",
    );
  }, [category]);

  // Kunci scroll body saat modal konfirmasi atau modal sukses terbuka agar posisi tetap stabil
  useEffect(() => {
    if (showSkipConfirmModal || showAnnualModal || showSaveSuccessModal) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [showSkipConfirmModal, showAnnualModal, showSaveSuccessModal]);

  // Tutup modal lewat tombol Escape
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showSaveSuccessModal) {
          handleRedirectToDashboard();
        } else if (showSkipConfirmModal && !isMutating) {
          setShowSkipConfirmModal(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showSkipConfirmModal, isMutating, showSaveSuccessModal, handleRedirectToDashboard]);

  const [activeSharedForm, setActiveSharedForm] = useState<string | null>(() => {
    if (initialIsPrimarySaved && initialPendingAnnual.length > 0) {
      return initialPendingAnnual[0] ?? null;
    }
    return null;
  });
  const [isPrimarySaved, setIsPrimarySaved] = useState(initialIsPrimarySaved);
  const [pendingAnnualFormsState, setPendingAnnualFormsState] = useState<string[]>(initialPendingAnnual);
  const [skippedAnnualForms, setSkippedAnnualForms] = useState<string[]>([]);

  const scrollToTop = useCallback(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      if (document.documentElement) {
        document.documentElement.scrollTo({ top: 0, left: 0, behavior: "smooth" });
      }
    }
  }, []);

  const handleSkipCurrentAnnualForm = useCallback(() => {
    if (!activeSharedForm) {
      void handleSave(true);
      return;
    }
    const currentForm = activeSharedForm;
    const remaining = pendingAnnualFormsState.filter((f) => f !== currentForm);
    const updatedSkipped = skippedAnnualForms.includes(currentForm)
      ? skippedAnnualForms
      : [...skippedAnnualForms, currentForm];

    setSkippedAnnualForms(updatedSkipped);
    setPendingAnnualFormsState(remaining);

    if (remaining.length > 0) {
      const nextActiveForm = remaining[0] ?? null;
      setActiveSharedForm(nextActiveForm);
      if (context.queueId) {
        saveScreeningNavigationDraft(context.queueId, {
          activeSharedForm: nextActiveForm,
          skippedAnnualForms: updatedSkipped,
        });
      }
      scrollToTop();
    } else {
      setActiveSharedForm(null);
      if (context.queueId) {
        saveScreeningNavigationDraft(context.queueId, {
          activeSharedForm: null,
          skippedAnnualForms: updatedSkipped,
        });
      }
      void handleSave(true, false, updatedSkipped);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSharedForm, pendingAnnualFormsState, skippedAnnualForms, context.queueId, scrollToTop]);

  // §11.2: Gulir otomatis ke bagian paling atas saat form tahunan/susulan aktif atau berpindah form
  useEffect(() => {
    if (activeSharedForm) {
      scrollToTop();
      const raf = requestAnimationFrame(() => {
        scrollToTop();
      });
      return () => cancelAnimationFrame(raf);
    }
  }, [activeSharedForm, scrollToTop]);

  type FormPayloadData = {
    answers: Record<string, unknown>;
    kesimpulanRujukan: boolean;
    indikatorTbcPositif: boolean;
    isValid: boolean;
    errors?: string[];
  };

  const formPayloadsRef = useRef<Record<string, FormPayloadData>>({});

  // Pre-seed payload form utama jika form utama telah tersimpan di kunjungan ini
  if (initialIsPrimarySaved && category === "KLUSTER_3" && !formPayloadsRef.current["Form Dewasa/Lansia"]) {
    formPayloadsRef.current["Form Dewasa/Lansia"] = {
      answers: (initialContext.primaryPayloadAnswers ?? { usia: initialContext.usia }) as Record<string, unknown>,
      kesimpulanRujukan: false,
      indikatorTbcPositif: false,
      isValid: true,
    };
  } else if (initialIsPrimarySaved && category === "KLUSTER_2") {
    const primaryForm =
      initialContext.forms.find((f) => f.ownerCategory === "K2")?.jenisForm ??
      initialContext.forms[0]?.jenisForm;
    if (primaryForm && !formPayloadsRef.current[primaryForm]) {
      formPayloadsRef.current[primaryForm] = {
        answers: (initialContext.primaryPayloadAnswers ?? { usia: initialContext.usia }) as Record<string, unknown>,
        kesimpulanRujukan: false,
        indikatorTbcPositif: false,
        isValid: true,
      };
    }
  }

  // Efek highlight berkedip merah (blink/pulse) HANYA pada satu kolom yang bersangkutan dengan error
  useEffect(() => {
    clearScreeningErrorHighlights();

    if (!message) {
      setActiveErrorTarget(null);
      return;
    }

    const target = findScreeningErrorTarget(message);
    setActiveErrorTarget(target);
    if (target) {
      highlightScreeningError(target);
    }
  }, [message]);

  // Kontrol pemanggilan ulang audio terpusat via Meja Pendaftaran (§4.4)
  const [isCallingAudio, setIsCallingAudio] = useState(false);
  const [recallCooldown, setRecallCooldown] = useState(0);

  useEffect(() => {
    if (recallCooldown <= 0) return;
    const timer = setInterval(() => {
      setRecallCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [recallCooldown]);

  // Logika bertahap: Validasi pertanyaan belum lengkap & konfirmasi penyimpanan draf
  const [unansweredSections, setUnansweredSections] = useState<UnansweredSectionGroup[] | null>(null);
  const [showIncompleteConfirmModal, setShowIncompleteConfirmModal] = useState(false);
  const [lastValidatedSnapshot, setLastValidatedSnapshot] = useState<string | null>(null);
  const formContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setUnansweredSections(null);
    setLastValidatedSnapshot(null);
    setShowIncompleteConfirmModal(false);
  }, [activeSharedForm, context.queueId]);

  // Untuk Meja Kluster 2, Form Kesehatan Jiwa adalah shared component susulan (§5.1, §5.2).
  // Pada initial load, hanya form K2 utama yang ditampilkan.
  // Form Kesehatan Jiwa baru ditampilkan ketika kader memilih "Skrining"
  // setelah form utama berhasil disimpan.
  let formsToRender = context.forms.filter((form) => {
    if (category === "KLUSTER_2") {
      if (form.jenisForm === "Form Kesehatan Jiwa") {
        return activeSharedForm === "Form Kesehatan Jiwa";
      }
      return !activeSharedForm;
    }
    if (category === "KLUSTER_3") {
      // Saat skrining susulan K3 aktif, tampilkan hanya form susulan yang sedang aktif
      if (activeSharedForm) {
        return form.jenisForm === activeSharedForm;
      }
      // Form utama saja (Form Dewasa/Lansia); SKILAS/AKS/KJ muncul saat skrining susulan
      return form.jenisForm === "Form Dewasa/Lansia";
    }
    return true;
  });

  // K2: Pastikan Form Kesehatan Jiwa ada di list saat activeSharedForm = "Form Kesehatan Jiwa"
  if (category === "KLUSTER_2" && activeSharedForm === "Form Kesehatan Jiwa") {
    if (!formsToRender.some((f) => f.jenisForm === "Form Kesehatan Jiwa")) {
      formsToRender = [{ jenisForm: "Form Kesehatan Jiwa", ownerCategory: "K3" }];
    }
  }

  // K3: Pastikan form susulan ada di list saat activeSharedForm diisi
  if (category === "KLUSTER_3" && activeSharedForm) {
    if (!formsToRender.some((f) => f.jenisForm === activeSharedForm)) {
      formsToRender = [{ jenisForm: activeSharedForm as (typeof context.forms)[number]["jenisForm"], ownerCategory: "K3" }];
    }
  }

  const handlePayloadChange = useCallback(
    (jenisForm: string, payload: FormPayloadData) => {
      formPayloadsRef.current[jenisForm] = payload;
      if (context.queueId && mounted) {
        saveScreeningFormDraft(context.queueId, jenisForm, payload.answers);
      }
    },
    [context.queueId, mounted],
  );

  async function markInputStarted() {
    if (context.status !== "DIPANGGIL" || isMutating) return;
    setIsMutating(true);
    try {
      const response = await fetchClient(`/api/queue/${context.queueId}/start`, {
        body: JSON.stringify({ category }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "screening/start",
      });
      const payload = await readJsonSafely<{ message?: string; error?: string }>(response);
      if (!response.ok) {
        throw new Error(
          extractResponseErrorMessage(payload, "Status pemeriksaan tidak dapat diperbarui."),
        );
      }
      setContext((current) => ({ ...current, status: "SEDANG_DIPERIKSA" }));
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Status pemeriksaan tidak dapat diperbarui.",
          "screening/start",
        ),
      );
    } finally {
      setIsMutating(false);
    }
  }

  /**
   * Deteksi input nyata kader (§6.1, _Global/04.md §9.3):
   * Status 'Dipanggil' hanya boleh berpindah ke 'Sedang Diperiksa' saat terjadi
   * pengisian atau perubahan nilai input form sebenarnya (input teks/angka, choice chip,
   * date picker, dsb.).
   * Fokus, rendering, navigasi, atau sekadar pembukaan form TIDAK memicu perubahan status.
   */
  function handleFormInteraction(e: React.SyntheticEvent) {
    if (context.status !== "DIPANGGIL" || isMutating) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Abaikan klik tombol collapse/expand pada FormSection
    if (target.closest('button[aria-label*="Collapse"], button[aria-label*="Expand"]')) {
      return;
    }

    // Abaikan klik pada kontrol khusus Edit/Batal/Simpan blok Riwayat/Data Awal
    if (target.closest("[data-riwayat-controls]")) {
      return;
    }

    // Abaikan tombol aksi di luar form (Simpan, Lewati, Panggil Warga, dsb.)
    const actionBtn = target.closest('button');
    if (
      actionBtn &&
      (actionBtn.textContent?.includes("Simpan") ||
        actionBtn.textContent?.includes("Lewati") ||
        actionBtn.textContent?.includes("Panggil Warga") ||
        actionBtn.id?.includes("btn-panggil-warga") ||
        actionBtn.id?.includes("btn-lewati") ||
        actionBtn.id?.includes("btn-simpan"))
    ) {
      return;
    }

    // Jika event berupa "click", hanya picu bila target adalah elemen pemilih/toggle (ChoiceChip, radio, checkbox).
    // Klik pada input teks, angka, atau textarea adalah aksi fokus/kursor biasa, BUKAN perubahan nilai input (§9.3).
    if (e.type === "click") {
      const isToggleOrChoice =
        target.closest('[role="checkbox"]') !== null ||
        target.closest('[role="radio"]') !== null ||
        target.closest('[data-choice-chip]') !== null ||
        (target instanceof HTMLInputElement && (target.type === "checkbox" || target.type === "radio"));

      if (isToggleOrChoice) {
        void markInputStarted();
      }
      return;
    }

    // Untuk event "input" atau "change", perubahan nilai nyata terjadi pada input, textarea, atau select
    const isRealValueChange =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement ||
      target.closest('[role="checkbox"]') !== null ||
      target.closest('[role="radio"]') !== null ||
      target.closest('[data-choice-chip]') !== null;

    if (isRealValueChange) {
      void markInputStarted();
    }
  }

  async function handleSave(skipAnnualFollowUp = false, forceSave = false, overrideSkipped?: string[]) {
    if (isMutating || isSaving) return;
    const effectiveSkipped = overrideSkipped ?? skippedAnnualForms;

    // Perlindungan agar perubahan blok Riwayat/Data Awal yang masih dalam mode Edit tidak hilang diam-diam
    const hasUnsavedEditBlock =
      Object.values(editingBlocksRef.current).some(Boolean) ||
      Object.values(editingBlocks).some(Boolean);
    if (!skipAnnualFollowUp && hasUnsavedEditBlock) {
      setMessage(
        "Masih ada blok Riwayat/Data Awal yang sedang diedit dan belum disimpan atau dibatalkan. Silakan tekan tombol Simpan atau Batal pada blok tersebut terlebih dahulu.",
      );
      setTimeout(() => {
        const editingEl = formContainerRef.current?.querySelector<HTMLElement>(
          '[data-riwayat-block-editing="true"]',
        );
        editingEl?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 80);
      return;
    }

    // Logika bertahap: Validasi pertanyaan belum terisi dan konfirmasi penyimpanan draf
    if (!skipAnnualFollowUp && !forceSave) {
      const activeUnanswered = scanUnansweredScreeningQuestions(formContainerRef.current);
      const unansweredKey = JSON.stringify(
        activeUnanswered.map((s) => ({
          section: s.sectionTitle,
          questions: s.questions.map((q) => `${q.number}:${q.text}`),
        }))
      );

      if (activeUnanswered.length > 0) {
        // Klik Simpan kedua: jika daftar peringatan sudah pernah muncul dan kader menekan Simpan kembali tanpa menjawab sisa pertanyaan
        if (
          unansweredSections !== null &&
          lastValidatedSnapshot !== null &&
          lastValidatedSnapshot === unansweredKey
        ) {
          setShowIncompleteConfirmModal(true);
          return;
        }

        // Klik Simpan pertama (atau ada pertanyaan yang baru diisi):
        // Tampilkan daftar nomor dan pertanyaan yang belum terisi
        setUnansweredSections(activeUnanswered);
        setLastValidatedSnapshot(unansweredKey);
        setMessage(null);
        clearScreeningErrorHighlights();

        setTimeout(() => {
          const banner = document.getElementById("screening-unanswered-alert-banner");
          banner?.scrollIntoView({ behavior: "smooth", block: "center" });
        }, 100);
        return;
      }

      setUnansweredSections(null);
      setLastValidatedSnapshot(null);
    }

    const isLastAnnualForm = Boolean(
      activeSharedForm &&
      pendingAnnualFormsState.filter((f) => f !== activeSharedForm).length === 0
    );

    clearScreeningErrorHighlights();
    setIsSaving(true);
    setMessage(null);

    try {
      if (category === "KLUSTER_3") {
        // K3: Form utama adalah "Form Dewasa/Lansia"
        const utamaPayload = formPayloadsRef.current["Form Dewasa/Lansia"];
        const utamaAnswers = utamaPayload?.answers ?? {};

        // 1. Frontend validation: Form Utama Dewasa/Lansia (§6.2)
        if (!forceSave && !isPrimarySaved && !activeSharedForm) {
          if (!utamaPayload || !utamaPayload.isValid) {
            const errorMsg =
              utamaPayload?.errors?.[0] ??
              "Mohon lengkapi seluruh isian form yang wajib diisi sebelum menyimpan.";
            throw new Error(errorMsg);
          }
        }

        // Pastikan field usia selalu terisi dalam payload jawaban (§7.2)
        if (typeof utamaAnswers["usia"] !== "number") {
          utamaAnswers["usia"] = context.usia;
        }

        const payloadUtamaK3 = {
          riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
          warga_id: context.wargaId ?? 0,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Dewasa/Lansia",
          payload_jawaban: isPrimarySaved
            ? ((formPayloadsRef.current["Form Dewasa/Lansia"]?.answers ?? initialContext.primaryPayloadAnswers ?? { usia: context.usia }) as Record<string, unknown>)
            : utamaAnswers,
          kesimpulan_rujukan: utamaPayload?.kesimpulanRujukan ?? false,
          indikator_tbc_positif: utamaPayload?.indikatorTbcPositif ?? false,
          sesi_kehamilan_id: null,
        };

        // Sub-payload Form Kesehatan Jiwa (K3 tahunan)
        const kjPayloadK3 = formPayloadsRef.current["Form Kesehatan Jiwa"];
        const isSubmittingKjK3 = !skipAnnualFollowUp && activeSharedForm === "Form Kesehatan Jiwa" && Boolean(kjPayloadK3);

        if (!forceSave && activeSharedForm === "Form Kesehatan Jiwa" && !skipAnnualFollowUp) {
          if (!kjPayloadK3 || !kjPayloadK3.isValid) {
            const errorMsg =
              kjPayloadK3?.errors?.[0] ??
              "Mohon lengkapi isian Form Kesehatan Jiwa sebelum menyimpan.";
            throw new Error(errorMsg);
          }
        }

        const payloadKesehatanJiwaK3 = isSubmittingKjK3 && kjPayloadK3
          ? {
            riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
            warga_id: context.wargaId ?? 0,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form Kesehatan Jiwa",
            payload_jawaban: kjPayloadK3.answers,
            kesimpulan_rujukan: kjPayloadK3.kesimpulanRujukan,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          }
          : null;

        // Sub-payload Form SKILAS (K3 tahunan, usia ≥ 60)
        const skilasPayload = formPayloadsRef.current["Form SKILAS"];
        const isSubmittingSkilas = !skipAnnualFollowUp && activeSharedForm === "Form SKILAS" && Boolean(skilasPayload);

        if (!forceSave && activeSharedForm === "Form SKILAS" && !skipAnnualFollowUp) {
          if (!skilasPayload || !skilasPayload.isValid) {
            const errorMsg =
              skilasPayload?.errors?.[0] ??
              "Mohon lengkapi isian Form SKILAS sebelum menyimpan.";
            throw new Error(errorMsg);
          }
        }

        const payloadSkilas = isSubmittingSkilas && skilasPayload
          ? {
            riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
            warga_id: context.wargaId ?? 0,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form SKILAS",
            payload_jawaban: skilasPayload.answers,
            kesimpulan_rujukan: skilasPayload.kesimpulanRujukan,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          }
          : null;

        // Sub-payload Form AKS (K3 tahunan, usia ≥ 60)
        const aksPayload = formPayloadsRef.current["Form AKS"];
        const isSubmittingAks = !skipAnnualFollowUp && activeSharedForm === "Form AKS" && Boolean(aksPayload);

        if (!forceSave && activeSharedForm === "Form AKS" && !skipAnnualFollowUp) {
          if (!aksPayload || !aksPayload.isValid) {
            const errorMsg =
              aksPayload?.errors?.[0] ??
              "Mohon lengkapi isian Form AKS sebelum menyimpan.";
            throw new Error(errorMsg);
          }
        }

        const payloadAks = isSubmittingAks && aksPayload
          ? {
            riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
            warga_id: context.wargaId ?? 0,
            tanggal_kunjungan: new Date().toISOString().slice(0, 10),
            kategori_form_skrining: "Form AKS",
            payload_jawaban: aksPayload.answers,
            kesimpulan_rujukan: aksPayload.kesimpulanRujukan,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
          }
          : null;

        const k3Response = await fetchClient(`/api/queue/${context.queueId}/save`, {
          body: JSON.stringify({
            category,
            skipAnnualFollowUp,
            isLastAnnualForm,
            skippedAnnualForms: effectiveSkipped,
            payload: {
              payload_utama: payloadUtamaK3,
              usia_frontend: context.usia,
              sudah_terisi_kj_tahun_ini: Boolean(context.sudahTerisiKjTahunIni),
              sudah_terisi_skilas_tahun_ini: Boolean(context.sudahTerisiSkilasTahunIni),
              sudah_terisi_aks_tahun_ini: Boolean(context.sudahTerisiAksTahunIni),
              payload_kesehatan_jiwa: payloadKesehatanJiwaK3,
              payload_skilas: payloadSkilas,
              payload_aks: payloadAks,
            },
          }),
          headers: { "Content-Type": "application/json" },
          method: "POST",
          retries: 0,
          timeoutMs: 25_000,
          errorContext: "screening/save-k3",
        });

        const k3Result = await readJsonSafely<{
          code?: string;
          message?: string;
          error?: string;
          requiresAnnualFollowUp?: boolean;
          pendingAnnualForms?: string[];
        }>(k3Response);
        if (!k3Response.ok || !k3Result) {
          if (k3Result?.code === PETUGAS_REQUIRED_CODE) {
            petugasCtx?.openModal();
          }
          throw new Error(
            extractResponseErrorMessage(k3Result, "Gagal menyimpan hasil skrining."),
          );
        }

        if (k3Result.requiresAnnualFollowUp && !skipAnnualFollowUp) {
          setIsPrimarySaved(true);
          const nextPending = k3Result.pendingAnnualForms ?? [];
          setPendingAnnualFormsState(nextPending);
          if (activeSharedForm) {
            // Sudah berada dalam alur skrining susulan: langsung lanjut ke form berikutnya (§11.2)
            const nextForm = nextPending[0];
            if (nextForm) {
              setActiveSharedForm(nextForm);
              if (context.queueId) {
                saveScreeningNavigationDraft(context.queueId, {
                  activeSharedForm: nextForm,
                  skippedAnnualForms: effectiveSkipped,
                });
              }
              scrollToTop();
              return;
            }
          } else {
            // Pertama kali setelah form utama disimpan: tampilkan pop-up checklist dinamis (§9.2)
            setShowAnnualModal(true);
            return;
          }
        }

        if (context.queueId) {
          removeScreeningDraft(context.queueId);
        }
        setUnansweredSections(null);
        setLastValidatedSnapshot(null);
        setShowIncompleteConfirmModal(false);
        setActiveSharedForm(null);
        setPendingAnnualFormsState([]);
        setShowSaveSuccessModal(true);
        return;
      }

      const primaryForm =
        context.forms.find((f) => f.ownerCategory === "K2")?.jenisForm ??
        context.forms[0]?.jenisForm;
      if (!primaryForm) {
        throw new Error("Tidak ada form skrining yang tersedia untuk sasaran ini.");
      }

      const primaryPayload = formPayloadsRef.current[primaryForm];

      // 1. Frontend validation (§3.1, §16.6)
      if (!forceSave && !isPrimarySaved && !activeSharedForm) {
        if (primaryPayload && !primaryPayload.isValid) {
          const errorMsg =
            primaryPayload.errors?.[0] ??
            "Mohon lengkapi seluruh isian form yang wajib diisi sebelum menyimpan.";
          throw new Error(errorMsg);
        }
      }

      const primaryAnswers = primaryPayload?.answers ?? {};

      // 2. Age identifier verification per §7.1 / §7.2
      if (sasaranUsiaBulan.has(context.sasaranIndividu)) {
        if (typeof primaryAnswers["usia_bulan"] !== "number") {
          primaryAnswers["usia_bulan"] = context.usiaBulan;
        }
      } else {
        if (typeof primaryAnswers["usia"] !== "number") {
          primaryAnswers["usia"] = context.usia;
        }
      }

      const payloadUtama = {
        riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
        warga_id: context.wargaId ?? 0,
        tanggal_kunjungan: new Date().toISOString().slice(0, 10),
        kategori_form_skrining: primaryForm,
        payload_jawaban: isPrimarySaved
          ? ((formPayloadsRef.current[primaryForm]?.answers ?? initialContext.primaryPayloadAnswers ?? { usia: context.usia }) as Record<string, unknown>)
          : primaryAnswers,
        kesimpulan_rujukan: primaryPayload?.kesimpulanRujukan ?? false,
        indikator_tbc_positif: primaryPayload?.indikatorTbcPositif ?? false,
        sesi_kehamilan_id: context.kehamilanSiklus?.id_sesi_kehamilan ?? null,
      };

      // 3. Form Kesehatan Jiwa as shared component / split payload (§13.1, §5)
      const kjPayload = formPayloadsRef.current["Form Kesehatan Jiwa"];
      const isSubmittingKj =
        !skipAnnualFollowUp &&
        (activeSharedForm === "Form Kesehatan Jiwa" ||
          (context.forms.some((f) => f.jenisForm === "Form Kesehatan Jiwa") && Boolean(kjPayload)));

      if (!forceSave && activeSharedForm === "Form Kesehatan Jiwa" && !skipAnnualFollowUp) {
        if (!kjPayload || !kjPayload.isValid) {
          const errorMsg =
            kjPayload?.errors?.[0] ??
            "Mohon lengkapi isian Form Kesehatan Jiwa sebelum menyimpan.";
          throw new Error(errorMsg);
        }
      }

      const payloadKesehatanJiwa = (isSubmittingKj && kjPayload)
        ? {
          riwayat_pendaftaran_id: context.riwayatPendaftaranId ?? 0,
          warga_id: context.wargaId ?? 0,
          tanggal_kunjungan: new Date().toISOString().slice(0, 10),
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: kjPayload.answers,
          kesimpulan_rujukan: kjPayload.kesimpulanRujukan,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: context.kehamilanSiklus?.id_sesi_kehamilan ?? null,
        }
        : null;

      const response = await fetchClient(`/api/queue/${context.queueId}/save`, {
        body: JSON.stringify({
          category,
          skipAnnualFollowUp,
          isLastAnnualForm,
          skippedAnnualForms: effectiveSkipped,
          payload: {
            payload_utama: payloadUtama,
            usia_frontend: context.usia,
            sudah_terisi_kj_tahun_ini: Boolean(context.sudahTerisiKjTahunIni),
            payload_kesehatan_jiwa: payloadKesehatanJiwa,
          },
        }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        retries: 0,
        timeoutMs: 25_000,
        errorContext: "screening/save-k2",
      });

      const result = await readJsonSafely<{
        code?: string;
        message?: string;
        error?: string;
        requiresAnnualFollowUp?: boolean;
        pendingAnnualForms?: string[];
      }>(response);
      if (!response.ok || !result) {
        if (result?.code === PETUGAS_REQUIRED_CODE) {
          petugasCtx?.openModal();
        }
        throw new Error(
          extractResponseErrorMessage(result, "Gagal menyimpan hasil skrining."),
        );
      }

      if (result.requiresAnnualFollowUp && !skipAnnualFollowUp) {
        setIsPrimarySaved(true);
        const nextPending = result.pendingAnnualForms ?? ["Form Kesehatan Jiwa"];
        setPendingAnnualFormsState(nextPending);
        if (activeSharedForm) {
          const nextForm = nextPending[0];
          if (nextForm) {
            setActiveSharedForm(nextForm);
            if (context.queueId) {
              saveScreeningNavigationDraft(context.queueId, {
                activeSharedForm: nextForm,
                skippedAnnualForms: effectiveSkipped,
              });
            }
            scrollToTop();
            return;
          }
        } else {
          setShowAnnualModal(true);
          return;
        }
      }

      // Berhasil: tahan transisi redirect dan tampilkan pop-up card sukses sebelum kembali ke dashboard
      if (context.queueId) {
        removeScreeningDraft(context.queueId);
      }
      setUnansweredSections(null);
      setLastValidatedSnapshot(null);
      setShowIncompleteConfirmModal(false);
      setActiveSharedForm(null);
      setPendingAnnualFormsState([]);
      setShowSaveSuccessModal(true);
    } catch (error) {
      setUnansweredSections(null);
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Gagal menyimpan hasil skrining.",
          "screening/save",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function skipQueue() {
    if (isMutating) return;
    setIsMutating(true);
    try {
      const response = await fetchClient(`/api/queue/${context.queueId}/skip`, {
        body: JSON.stringify({ category }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "screening/skip",
      });
      const payload = await readJsonSafely<{ message?: string; error?: string }>(response);
      if (!response.ok) {
        throw new Error(
          extractResponseErrorMessage(payload, "Antrean tidak dapat dilewati."),
        );
      }
      if (context.queueId) {
        removeScreeningDraft(context.queueId);
      }
      window.location.assign(category === "KLUSTER_2" ? "/meja-kluster-2/antrean" : "/meja-kluster-3/antrean");
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Antrean tidak dapat dilewati.",
          "screening/skip",
        ),
      );
      setIsMutating(false);
    }
  }

  // §4.2: Tombol "Panggil Warga" harus tetap dalam kondisi enabled selama kader
  // masih berada di halaman form skrining: ketika status antrean "Dipanggil" maupun "Sedang Diperiksa".
  // Tombol tetap enabled sampai salah satu kondisi terjadi: data berhasil disimpan atau antrean dilewati.
  const isPanggilWargaDisabled =
    isSaving ||
    (isPrimarySaved && !activeSharedForm) ||
    showSaveSuccessModal ||
    isMutating ||
    isCallingAudio ||
    recallCooldown > 0 ||
    !context.nomorAntrean;

  /**
   * §4.1 - §4.4: Kontrol pemanggilan ulang audio pada halaman Form Skrining.
   * Mengirim sinyal panggilan ulang ke Meja Pendaftaran secara terpusat, tanpa memutar audio di laptop Kluster 2/3.
   */
  async function handleRekamAudio() {
    if (!context.queueId || isPanggilWargaDisabled) return;
    setIsCallingAudio(true);
    setMessage(null);
    try {
      const response = await fetchClient(`/api/queue/${context.queueId}/reannounce`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category }),
        retries: 0,
        timeoutMs: 15_000,
        errorContext: "screening/reannounce",
      });
      const payload = await readJsonSafely<{ message?: string; error?: string }>(response);
      if (!response.ok) {
        throw new Error(
          extractResponseErrorMessage(payload, "Antrean tidak dapat dipanggil ulang."),
        );
      }
      setRecallCooldown(5);
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Antrean tidak dapat dipanggil ulang.",
          "screening/reannounce",
        ),
      );
    } finally {
      setIsCallingAudio(false);
    }
  }

  return (
    <section
      className="space-y-5"
      onInput={handleFormInteraction}
      onClickCapture={handleFormInteraction}
      onChangeCapture={handleFormInteraction}
    >
      {/* ── Area Identitas Warga dan Nomor Antrean Terintegrasi (§1.3) ── */}
      <header
        style={revealStyle(OP_REVEAL_DELAY.header)}
        className="op-reveal flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 rounded-xl border border-border/70 bg-card p-4 sm:p-5 shadow-xs"
      >
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground">{context.residentName}</h1>
            <span
              className={cn(
                "inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                context.status === "DIPANGGIL"
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  : "bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300",
              )}
            >
              {context.status === "DIPANGGIL" ? "Dipanggil" : "Sedang Diperiksa"}
            </span>
          </div>
          <p className="text-xs text-muted-foreground">
            Sasaran Individu: <span className="font-medium text-foreground">{context.sasaranIndividu}</span>
          </p>
          <p className="text-xs text-muted-foreground">
            Usia Tahun:{" "}
            <span className="font-medium text-foreground">
              {typeof context.usia === "number" ? `${context.usia} tahun` : "-"}
            </span>
          </p>
          <p className="text-xs text-muted-foreground">
            Usia Bulan:{" "}
            <span className="font-medium text-foreground">
              {typeof context.usiaBulan === "number" ? `${context.usiaBulan} bulan` : "-"}
            </span>
          </p>
          {petugasCtx && (
            <p className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs text-muted-foreground">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>
                Dicatat oleh:{" "}
                <span className="font-semibold text-foreground">
                  {petugasCtx.petugasAktif?.namaSnapshot || "Belum dipilih"}
                </span>
              </span>
              <button
                type="button"
                id="btn-ganti-petugas-form-skrining"
                onClick={petugasCtx.openModal}
                className="font-semibold text-primary hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
              >
                [Ganti]
              </button>
            </p>
          )}
        </div>

        {/*
         * §1.3, §4.1, §5.1: Area nomor antrean (§1.3), kontrol
         * "Panggil Warga" (§4.1), dan tombol "Lewati" (§5.1).
         * Pada layar mobile ditata rapi secara terstruktur dan proporsional (full width & grid 2 kolom),
         * sedangkan pada layar desktop/tablet disusun rapi di area kanan atas kartu.
         * Tombol "Panggil Warga" di sini hanya memicu audio ulang;
         * tidak mengubah status antrean atau waktu_dipanggil (_Global/02.md §10.11, §4.3).
         */}
        <div className="flex flex-col gap-2.5 w-full sm:w-auto sm:items-end">
          {context.nomorAntrean ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-primary/20 bg-primary/5 px-4 py-2 text-center sm:items-end sm:text-right w-full sm:w-auto">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                Nomor Antrean
              </span>
              <span className="text-2xl font-black tracking-wider text-primary">
                {context.nomorAntrean}
              </span>
            </div>
          ) : null}

          {/* §4.1 - §4.4: Kontrol pemanggilan ulang audio dan §5.1: Kontrol Lewati */}
          <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-wrap sm:items-center sm:justify-end sm:w-auto">
            <Button
              type="button"
              size="sm"
              variant="outline"
              id="btn-panggil-warga-audio-recall"
              disabled={isPanggilWargaDisabled}
              isLoading={isCallingAudio}
              loadingLabel="Memanggil…"
              onClick={() => void handleRekamAudio()}
              aria-label="Panggil Warga — kirim sinyal panggil ulang ke Meja Pendaftaran"
              className="w-full justify-center px-2.5 text-xs sm:px-3 sm:w-auto transition-all duration-300 ease-in-out"
            >
              <PhoneCall className="mr-1.5 h-3.5 w-3.5 shrink-0 stroke-[1.75]" aria-hidden="true" />
              {recallCooldown > 0
                ? `Panggil Warga (${recallCooldown}d)`
                : "Panggil Warga"}
            </Button>
            {/* §5.1: Tombol Lewati berada di sebelah tombol Panggil Warga */}
            <Button
              type="button"
              size="sm"
              variant="danger"
              id="btn-lewati-antrean"
              disabled={isMutating || isSaving || isPrimarySaved}
              onClick={() => setShowSkipConfirmModal(true)}
              className="w-full justify-center px-2.5 text-xs sm:px-3 sm:w-auto"
            >
              Lewati Antrean
            </Button>
          </div>
        </div>
      </header>

      <div
        ref={formContainerRef}
        className={cn("space-y-3", !mounted && "[&_.op-reveal]:!animate-none")}
      >
        {formsToRender.map((form) => (
          <ScreeningFormCard
            key={`${form.jenisForm}_${context.queueId}_${mounted ? "ready" : "init"}`}
            form={form}
            queueId={context.queueId}
            category={category}
            identity={context.identity}
            sasaranIndividu={context.sasaranIndividu}
            usia={context.usia}
            usiaBulan={context.usiaBulan}
            bbLahir={context.bbLahir}
            tbLahir={context.tbLahir}
            bbBulanSebelumnya={context.bbBulanSebelumnya}
            statusPenimbanganSebelumnya={context.statusPenimbanganSebelumnya}
            riwayatKeluargaPenyakit={context.riwayatKeluargaPenyakit}
            riwayatDiriSendiri={context.riwayatDiriSendiri}
            perilakuBerisikoDiriSendiri={context.perilakuBerisikoDiriSendiri}
            riwayatEvaluasiTahunan={context.riwayatEvaluasiTahunan}
            catatanEvaluasiSebelumnya={context.catatanEvaluasiSebelumnya}
            data1xIbuHamil={context.data1xIbuHamil}
            kehamilanSiklus={context.kehamilanSiklus}
            data1xNifasMenyusui={context.data1xNifasMenyusui}
            draftAnswers={screeningDraft?.forms?.[form.jenisForm] ?? null}
            onPayloadChange={(payload) => handlePayloadChange(form.jenisForm, payload)}
            onEditStateChange={handleEditStateChange}
            onRiwayatDataAwalSaved={handleRiwayatDataAwalSaved}
            onRequirePetugas={handleRequirePetugas}
          />
        ))}
      </div>

      {message ? (
        <div
          role="alert"
          id="screening-error-alert-banner"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-sm font-medium text-destructive animate-in fade-in duration-200"
        >
          <span className="flex-1 leading-snug">{message}</span>
          {(activeErrorTarget || findScreeningErrorTarget(message)) ? (
            <button
              type="button"
              id="btn-shortcut-scroll-error"
              aria-label="Arahkan ke kolom yang belum diisi"
              title="Arahkan ke kolom yang belum diisi"
              onClick={() => {
                const target = activeErrorTarget ?? findScreeningErrorTarget(message);
                if (target) {
                  scrollAndFocusScreeningError(target);
                }
              }}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/15 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/25 active:scale-95 transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive cursor-pointer"
            >
              <ArrowUp className="size-4 animate-bounce" aria-hidden="true" />
              <span>Arahkan ke Kolom</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {unansweredSections && unansweredSections.length > 0 ? (
        <div
          role="alert"
          id="screening-unanswered-alert-banner"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-destructive animate-in fade-in duration-200 space-y-4 shadow-xs"
        >
          {unansweredSections.map((group) => (
            <div key={`section-group-${group.sectionTitle}`} className="space-y-2">
              <h3 className="text-sm font-bold tracking-wide">
                {group.sectionTitle}
              </h3>
              <div className="space-y-1.5 pl-1">
                {group.questions.map((q, idx) => (
                  <div
                    key={`${group.sectionTitle}_q_${idx}_${q.number}`}
                    className="flex items-center justify-between gap-3 text-sm font-medium"
                  >
                    <span className="leading-snug">
                      No.{q.number} ({q.text})
                    </span>
                    {q.isFirstOverall ? (
                      <button
                        type="button"
                        id="btn-shortcut-scroll-error"
                        aria-label={`Arahkan ke kolom ${q.text}`}
                        title={`Arahkan ke kolom ${q.text}`}
                        onClick={() => {
                          scrollAndFocusScreeningError(q.targetElement);
                        }}
                        className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-destructive/30 bg-destructive/15 px-3 py-1.5 text-xs font-semibold text-destructive hover:bg-destructive/25 active:scale-95 transition-all shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-destructive cursor-pointer"
                      >
                        <ArrowUp className="size-4 animate-bounce" aria-hidden="true" />
                        <span>Arahkan ke Kolom</span>
                      </button>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div
        key={`actions-${activeSharedForm ?? "primary"}-${mounted ? "ready" : "init"}`}
        style={revealStyle(180)}
        className={cn(
          "op-reveal flex flex-wrap items-center gap-3",
          !mounted && "!animate-none"
        )}
      >
        <Button
          id={
            activeSharedForm
              ? `btn-simpan-${activeSharedForm.toLowerCase().replace(/[^a-z0-9]/g, "-")}`
              : "btn-simpan-skrining"
          }
          type="button"
          isLoading={isSaving}
          className="min-w-[140px]"
          loadingLabel="Menyimpan…"
          onClick={() => {
            void handleSave();
          }}
        >
          {activeSharedForm === "Form Kesehatan Jiwa" ||
            activeSharedForm === "Form AKS" ||
            activeSharedForm === "AKS" ||
            activeSharedForm === "Form SKILAS" ||
            activeSharedForm === "SKILAS"
            ? "Simpan"
            : activeSharedForm
              ? `Simpan ${activeSharedForm}`
              : "Simpan"}
        </Button>
        {activeSharedForm ? (
          <Button
            id="btn-lewati-skrining"
            className="min-w-[140px]"
            type="button"
            variant="danger"
            isLoading={isMutating || isSaving}
            onClick={() => {
              handleSkipCurrentAnnualForm();
            }}
          >
            Lewati Skrining
          </Button>
        ) : null}
      </div>

      {/* Pop-up konfirmasi penyimpanan draf form skrining yang belum lengkap */}
      {mounted && showIncompleteConfirmModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="incomplete-confirm-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSaving) {
              setShowIncompleteConfirmModal(false);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-xl bg-card p-6 shadow-xl border border-border animate-in zoom-in-95 duration-200">
            <h2 id="incomplete-confirm-modal-title" className="text-lg font-semibold text-foreground">
              Konfirmasi Penyimpanan
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Draf pertanyaan belum lengkap dijawab, yakin ingin menyimpannya?
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <Button
                id="btn-incomplete-confirm-tidak"
                type="button"
                variant="outline"
                onClick={() => setShowIncompleteConfirmModal(false)}
                disabled={isSaving}
              >
                Tidak
              </Button>
              <Button
                id="btn-incomplete-confirm-ya"
                type="button"
                isLoading={isSaving}
                loadingLabel="Menyimpan…"
                onClick={async () => {
                  try {
                    await handleSave(false, true);
                  } finally {
                    setShowIncompleteConfirmModal(false);
                  }
                }}
              >
                Ya
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* §5.2 + §5.3: Pop-up konfirmasi Lewati antrean — di-render via portal ke document.body */}
      {mounted && showSkipConfirmModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="skip-confirm-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isMutating) {
              setShowSkipConfirmModal(false);
            }
          }}
        >
          <div className="w-full max-w-sm rounded-xl bg-card p-6 shadow-xl border border-border animate-in zoom-in-95 duration-200">
            <h2 id="skip-confirm-modal-title" className="text-lg font-semibold text-foreground">
              Lewati Antrean?
            </h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Antrean akan dialihkan ke tab <strong>Antrean Dilewati</strong> pada menu Riwayat Pendaftaran di modul Meja Pendaftaran. Data hasil skrining tidak akan dikirimkan ke menu Riwayat Skrining.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              {/* §5.2: "Tidak" — tutup pop-up konfirmasi, tidak mengubah status antrean */}
              <Button
                id="btn-skip-confirm-tidak"
                type="button"
                variant="outline"
                onClick={() => setShowSkipConfirmModal(false)}
                disabled={isMutating}
              >
                Tidak
              </Button>
              {/* §2.3: "Ya" — eksekusi Lewati, status → Dilewati + waktu_dilewati diisi */}
              <Button
                id="btn-skip-confirm-ya"
                type="button"
                variant="danger"
                isLoading={isMutating}
                loadingLabel="Melewati…"
                onClick={() => {
                  setShowSkipConfirmModal(false);
                  void skipQueue();
                }}
              >
                Ya
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {mounted && showAnnualModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="annual-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
        >
          <div className="w-full max-w-md rounded-xl bg-card p-6 shadow-xl border border-border animate-in zoom-in-95 duration-200">
            {/* 1. Judul Modal: Kewajiban Skrining Tahunan (posisi center) */}
            <h2 id="annual-modal-title" className="text-lg font-semibold text-foreground text-center">
              Kewajiban Skrining Tahunan
            </h2>

            {/* 2. Subjudul: Sasaran memiliki kewajiban skrining : (posisi tetap rata kiri) */}
            <p className="mt-2 text-sm text-muted-foreground text-left">
              Sasaran memiliki kewajiban skrining :
            </p>

            {/* 3. Daftar Skrining Dinamis: item Kesehatan Jiwa, SKILAS, AKS (posisi rata tengah) */}
            <div className="my-4 flex justify-center">
              <ul className="inline-flex flex-col space-y-1.5">
                {(pendingAnnualFormsState.length > 0
                  ? pendingAnnualFormsState
                  : ["Form Kesehatan Jiwa"]
                ).map((formName) => (
                  <li key={formName} className="flex items-center gap-2 text-sm text-foreground">
                    <span className="size-1.5 shrink-0 rounded-full bg-primary" />
                    <span>
                      {formName === "Form Kesehatan Jiwa" || formName === "Kesehatan Jiwa"
                        ? "Kesehatan Jiwa"
                        : formName === "Form SKILAS" || formName === "SKILAS"
                          ? "SKILAS"
                          : formName === "Form AKS" || formName === "AKS"
                            ? "AKS"
                            : formName}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4. Teks konfirmasi dihapus sesuai instruksi */}

            {/* 5. Tombol Aksi: Seimbang berdampingan tanpa menyisakan ruang kosong (whitespace) yang janggal */}
            <div className="mt-6 grid grid-cols-2 gap-3">
              {/* §4.3 + §6.3 — "Lewati": kewajiban susulan dilewati → status antrean Selesai + redirect Dashboard */}
              <Button
                id="btn-annual-followup-lewati"
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => {
                  setShowAnnualModal(false);
                  setActiveSharedForm(null);
                  setPendingAnnualFormsState([]);
                  void handleSave(true);
                }}
                disabled={isSaving}
              >
                Lewati
              </Button>
              {/* §4.3 + §5.2 — "Skrining": tampilkan form susulan pertama */}
              <Button
                id="btn-annual-followup-lakukan-skrining"
                type="button"
                className="w-full"
                onClick={() => {
                  const nextForm = pendingAnnualFormsState[0] ?? "Form Kesehatan Jiwa";
                  setShowAnnualModal(false);
                  setActiveSharedForm(nextForm);
                  if (context.queueId) {
                    saveScreeningNavigationDraft(context.queueId, {
                      activeSharedForm: nextForm,
                      skippedAnnualForms,
                    });
                  }
                  scrollToTop();
                }}
                disabled={isSaving}
              >
                Skrining
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}

      {/* Pop-up card sukses simpan form skrining — ditahan sampai tombol Tutup ditekan */}
      {mounted && showSaveSuccessModal && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-success-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-md p-4 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleRedirectToDashboard();
            }
          }}
        >
          <div className="w-full max-w-xs rounded-2xl bg-card p-6 shadow-2xl border border-border/80 animate-in zoom-in-95 duration-200 text-center flex flex-col items-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 ring-8 ring-emerald-50 dark:ring-emerald-950/30 mb-3 animate-in zoom-in duration-300">
              <CheckCircle2 className="h-7 w-7 stroke-[2.2]" />
            </div>
            <h2
              id="save-success-modal-title"
              className="text-base font-bold text-foreground tracking-tight"
            >
              Data form tersimpan
            </h2>
            <p className="mt-1 text-xs text-muted-foreground leading-relaxed max-w-xs">
              Hasil skrining berhasil dicatat. Silakan klik tombol di bawah untuk kembali ke menu Antrean dan memanggil warga selanjutnya.
            </p>
            <div className="mt-4 w-full">
              <Button
                id="btn-tutup-sukses-skrining"
                type="button"
                autoFocus
                onClick={handleRedirectToDashboard}
                className="w-full font-medium py-2 text-xs rounded-xl shadow-xs"
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </section>
  );
}