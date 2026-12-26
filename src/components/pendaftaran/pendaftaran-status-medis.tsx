"use client";

import { useEffect, useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  readJsonSafely,
} from "@/lib/fetch-client";
import { canUseStatusMedis, type FormEligible } from "@/lib/skrining";
import { usePetugasAktifOptional } from "@/components/petugas-aktif-provider";
import { PETUGAS_REQUIRED_CODE } from "@/lib/petugas-format";

interface EligibilityState {
  forms: FormEligible[];
  kategori_pelayanan_utama: "K2" | "K3";
}

export interface WargaPendaftaran {
  eligibility: EligibilityState;
  id: number;
  jenis_kelamin: string;
  nama: string;
  sasaran_individu: string;
  status_medis: string | null;
  usia: number;
  usia_bulan: number;
}

interface PendaftaranStatusMedisProps {
  warga: WargaPendaftaran[];
}

interface StatusMedisResponse {
  eligibility: EligibilityState;
  warga: Pick<WargaPendaftaran, "id" | "jenis_kelamin" | "sasaran_individu" | "status_medis" | "usia" | "usia_bulan">;
}

interface QueueReceiptAllocation {
  allocationId: string;
  category: "KLUSTER_2" | "KLUSTER_3";
  confirmed: boolean;
  queueNumber: number;
  receiptNumber: string;
}

const statusMedisOptions = [
  { label: "Tidak ada status medis", value: "" },
  { label: "Ibu Hamil", value: "Ibu Hamil" },
  { label: "Ibu Nifas", value: "Ibu Nifas" },
  { label: "Ibu Menyusui", value: "Ibu Menyusui" },
] as const;

function newIdempotencyKey(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

/**
 * Registration-side control for the manual status_medis lifecycle and queue
 * receipt confirmation. Eligibility and queue category are always recomputed
 * by the server; client data is presentational only.
 */
export function PendaftaranStatusMedis({ warga: initialWarga }: Readonly<PendaftaranStatusMedisProps>) {
  const [warga, setWarga] = useState(initialWarga);
  const [selectedId, setSelectedId] = useState<number | null>(initialWarga[0]?.id ?? null);
  const [statusMedis, setStatusMedis] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isAllocating, setIsAllocating] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<QueueReceiptAllocation | null>(null);
  const petugasCtx = usePetugasAktifOptional();

  const selectedWarga = useMemo(() => warga.find((item) => item.id === selectedId) ?? null, [selectedId, warga]);
  const statusMedisEnabled = selectedWarga ? canUseStatusMedis(selectedWarga.jenis_kelamin, selectedWarga.usia) : false;

  useEffect(() => {
    setStatusMedis(selectedWarga?.status_medis ?? "");
    setMessage(null);
  }, [selectedWarga]);

  async function saveStatusMedis(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedWarga || !statusMedisEnabled) return;
    setIsSaving(true);
    setMessage(null);
    try {
      const response = await fetchClient(`/api/warga/${selectedWarga.id}/status-medis`, {
        body: JSON.stringify({ status_medis: statusMedis || null }),
        headers: { "Content-Type": "application/json" },
        method: "PATCH",
        errorContext: "PendaftaranStatusMedis.saveStatusMedis",
      });
      const payload = await readJsonSafely<StatusMedisResponse & { message?: string; error?: string }>(response);
      if (!response.ok || !payload) {
        throw new Error(
          extractResponseErrorMessage(payload, "Status medis tidak dapat diperbarui."),
        );
      }
      setWarga((current) => current.map((item) => item.id === payload.warga.id ? { ...item, ...payload.warga, eligibility: payload.eligibility } : item));
      setMessage("Status medis berhasil diperbarui.");
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Status medis tidak dapat diperbarui.",
          "PendaftaranStatusMedis.saveStatusMedis",
        ),
      );
    } finally {
      setIsSaving(false);
    }
  }

  async function registerResident() {
    if (!selectedWarga) return;
    setIsAllocating(true);
    setMessage(null);
    try {
      const response = await fetchClient("/api/queue/registration/allocation", {
        body: JSON.stringify({ idempotencyKey: newIdempotencyKey(), wargaId: selectedWarga.id }),
        headers: { "Content-Type": "application/json" },
        method: "POST",
        errorContext: "PendaftaranStatusMedis.registerResident",
      });
      const payload = await readJsonSafely<QueueReceiptAllocation & { message?: string; error?: string }>(response);
      if (!response.ok || !payload) {
        throw new Error(
          extractResponseErrorMessage(payload, "Nomor antrean tidak dapat dialokasikan."),
        );
      }
      setReceipt(payload);
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Nomor antrean tidak dapat dialokasikan.",
          "PendaftaranStatusMedis.registerResident",
        ),
      );
    } finally {
      setIsAllocating(false);
    }
  }

  async function confirmReceipt(shouldPrint: boolean) {
    if (!receipt) return;
    setIsConfirming(true);
    try {
      const response = await fetchClient(`/api/queue/registration/${receipt.allocationId}/confirm`, {
        method: "POST",
        errorContext: "PendaftaranStatusMedis.confirmReceipt",
      });
      const payload = await readJsonSafely<{ code?: string; message?: string; error?: string; receiptNumber?: string }>(response);
      if (!response.ok) {
        if (payload?.code === PETUGAS_REQUIRED_CODE) {
          petugasCtx?.openModal();
        }
        throw new Error(
          extractResponseErrorMessage(payload, "Antrean tidak dapat dikonfirmasi."),
        );
      }
      if (shouldPrint) window.print();
      setReceipt(null);
      setMessage(`Antrean ${payload?.receiptNumber ?? receipt.receiptNumber} telah terdaftar dengan status Menunggu.`);
    } catch (error) {
      setMessage(
        getFriendlyErrorMessage(
          error,
          "Antrean tidak dapat dikonfirmasi.",
          "PendaftaranStatusMedis.confirmReceipt",
        ),
      );
    } finally {
      setIsConfirming(false);
    }
  }

  if (warga.length === 0) {
    return <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">Belum ada warga yang dapat dipilih.</p>;
  }

  return (
    <section aria-label="Pendaftaran dan eligibility skrining" className="grid gap-6 lg:grid-cols-2">
      <form onSubmit={saveStatusMedis} className="space-y-4 rounded-lg border bg-card p-5 shadow-sm">
        <div>
          <h2 className="text-lg font-semibold">Status Medis Warga</h2>
          <p className="mt-1 text-sm text-muted-foreground">Status medis ditetapkan manual di Meja Pendaftaran.</p>
        </div>
        <label className="grid gap-2 text-sm font-medium" htmlFor="warga">
          Warga
          <select id="warga" className="h-10 rounded-md border border-input bg-background px-3 text-sm" value={selectedId ?? ""} onChange={(event) => setSelectedId(Number(event.target.value))}>
            {warga.map((item) => <option key={item.id} value={item.id}>{item.nama} — {item.usia} tahun</option>)}
          </select>
        </label>
        {selectedWarga ? <>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-md bg-muted/50 p-3 text-sm">
            <div><dt className="text-muted-foreground">Sasaran Individu</dt><dd className="font-medium">{selectedWarga.sasaran_individu}</dd></div>
            <div><dt className="text-muted-foreground">Kategori Utama</dt><dd className="font-medium">{selectedWarga.eligibility.kategori_pelayanan_utama}</dd></div>
          </dl>
          <label className="grid gap-2 text-sm font-medium" htmlFor="status-medis">
            Status Medis
            <select id="status-medis" className="h-10 rounded-md border border-input bg-background px-3 text-sm disabled:cursor-not-allowed disabled:opacity-50" disabled={!statusMedisEnabled} value={statusMedis} onChange={(event) => setStatusMedis(event.target.value)}>
              {statusMedisOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          {!statusMedisEnabled ? <p className="text-sm text-muted-foreground">Pilihan status medis dikunci karena warga bukan perempuan berusia 0–59 tahun.</p> : null}
        </> : null}
        <Button type="submit" isLoading={isSaving} disabled={!statusMedisEnabled}>Simpan Status Medis</Button>
      </form>

      {selectedWarga ? <aside className="space-y-4 rounded-lg border bg-card p-5 shadow-sm" aria-live="polite">
        <div>
          <h2 className="text-lg font-semibold">Form Skrining Eligible</h2>
          <p className="mt-1 text-sm text-muted-foreground">Ditentukan ulang oleh backend dari tanggal lahir, jenis kelamin, dan status medis.</p>
        </div>
        <ul className="space-y-2">
          {selectedWarga.eligibility.forms.map((form) => <li key={form.jenis_form} className="flex items-center justify-between rounded-md bg-muted/50 px-3 py-2 text-sm"><span>{form.jenis_form}</span><span className="font-medium text-muted-foreground">{form.kategori_pelayanan}</span></li>)}
        </ul>
        <Button type="button" isLoading={isAllocating} onClick={() => void registerResident()}>Daftarkan Warga</Button>
      </aside> : null}

      {message ? <p role="status" className="text-sm lg:col-span-2">{message}</p> : null}
      <Modal isOpen={receipt !== null} onClose={() => setReceipt(null)} title="Struk Antrean">
        {receipt ? <div className="space-y-5 text-center">
          <p className="text-sm text-muted-foreground">Nomor antrean untuk {selectedWarga?.nama ?? "warga"}</p>
          <p className="text-4xl font-bold tracking-wide">{receipt.receiptNumber}</p>
          <p className="text-sm text-muted-foreground">{receipt.category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3"}</p>
          <p className="text-left text-sm text-muted-foreground">Antrean disimpan permanen dan berstatus Menunggu setelah salah satu pilihan di bawah ditekan.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button type="button" variant="outline" isLoading={isConfirming} onClick={() => void confirmReceipt(true)}>Cetak Struk</Button>
            <Button type="button" isLoading={isConfirming} onClick={() => void confirmReceipt(false)}>Lanjutkan Tanpa Cetak Struk</Button>
          </div>
        </div> : null}
      </Modal>
    </section>
  );
}