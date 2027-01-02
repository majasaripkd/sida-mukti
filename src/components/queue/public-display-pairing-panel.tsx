"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchClient, getFriendlyErrorMessage } from "@/lib/fetch-client";

import {
  type CreatedPublicDisplayPairing,
  type PublicDisplayPairingStatus,
  type PublicDisplayScope
} from "@/types/queue";

const scopeLabels: Record<PublicDisplayScope, string> = {
  KLUSTER_2: "Kluster 2",
  KLUSTER_3: "Kluster 3",
  KLUSTER_2_AND_3: "Kluster 2 dan 3"
};

async function readResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    throw new Error(`Display pairing request failed with status ${response.status}.`);
  }

  return (await response.json()) as T;
}

export function PublicDisplayPairingPanel() {
  const [pairings, setPairings] = useState<PublicDisplayPairingStatus[]>([]);
  const [scope, setScope] = useState<PublicDisplayScope>("KLUSTER_2_AND_3");
  const [createdPairing, setCreatedPairing] =
    useState<CreatedPublicDisplayPairing | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPairings = useCallback(async () => {
    const response = await fetchClient("/api/v1/public-display/pairings", {
      cache: "no-store",
      credentials: "same-origin",
      retries: 1,
      errorContext: "PublicDisplayPairingPanel.loadPairings",
    });
    const items = await readResponse<PublicDisplayPairingStatus[]>(response);
    setPairings(items);
  }, []);

  useEffect(() => {
    void loadPairings().catch((err) => {
      setError(
        getFriendlyErrorMessage(
          err,
          "Daftar pairing display belum dapat dimuat.",
          "PublicDisplayPairingPanel.init",
        ),
      );
    });
  }, [loadPairings]);

  async function createPairing() {
    setIsWorking(true);
    setError(null);

    try {
      const response = await fetchClient("/api/v1/public-display/pairings", {
        body: JSON.stringify({ scope }),
        cache: "no-store",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        method: "POST",
        errorContext: "PublicDisplayPairingPanel.createPairing",
      });
      const pairing = await readResponse<CreatedPublicDisplayPairing>(response);
      setCreatedPairing(pairing);
      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          "Pairing display tidak dapat dibuat.",
          "PublicDisplayPairingPanel.createPairing",
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function changeConnection(displayId: string, action: "connect" | "disconnect") {
    setIsWorking(true);
    setError(null);

    try {
      const response = await fetchClient(
        `/api/v1/public-display/pairings/${encodeURIComponent(displayId)}`,
        {
          body: JSON.stringify({ action }),
          cache: "no-store",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          method: "PATCH",
          errorContext: "PublicDisplayPairingPanel.changeConnection",
        }
      );

      if (!response.ok && response.status !== 204) {
        throw new Error("Status display tidak dapat diperbarui.");
      }

      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          "Status display tidak dapat diperbarui.",
          "PublicDisplayPairingPanel.changeConnection",
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function cancelPairing(displayId: string) {
    setIsWorking(true);
    setError(null);

    try {
      const response = await fetchClient(
        `/api/v1/public-display/pairings/${encodeURIComponent(displayId)}`,
        {
          cache: "no-store",
          credentials: "same-origin",
          method: "DELETE",
          errorContext: "PublicDisplayPairingPanel.cancelPairing",
        }
      );

      if (!response.ok && response.status !== 204) {
        throw new Error("Pairing display tidak dapat diakhiri.");
      }

      await loadPairings();
    } catch (err) {
      setError(
        getFriendlyErrorMessage(
          err,
          "Pairing display tidak dapat diakhiri.",
          "PublicDisplayPairingPanel.cancelPairing",
        ),
      );
    } finally {
      setIsWorking(false);
    }
  }

  const displayUrl =
    createdPairing && typeof window !== "undefined"
      ? `${window.location.origin}/public-display?displayId=${encodeURIComponent(createdPairing.displayId)}#credential=${encodeURIComponent(createdPairing.credential)}`
      : null;

  return (
    <section aria-labelledby="public-display-heading" className="space-y-4 rounded-lg border bg-background p-4">
      <div>
        <h2 className="text-lg font-semibold" id="public-display-heading">
          Public Queue Display
        </h2>
        <p className="text-sm text-muted-foreground">
          Buat pairing terpisah untuk TV atau proyektor. Display hanya menerima nomor aktif, total, dan jumlah menunggu.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="grid gap-1 text-sm font-medium">
          Cakupan display
          <select
            className="h-10 rounded-md border bg-background px-3"
            onChange={(event) => setScope(event.target.value as PublicDisplayScope)}
            value={scope}
          >
            {(Object.keys(scopeLabels) as PublicDisplayScope[]).map((option) => (
              <option key={option} value={option}>
                {scopeLabels[option]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
          disabled={isWorking}
          onClick={() => void createPairing()}
          type="button"
        >
          Buat pairing
        </button>
      </div>

      {displayUrl ? (
        <div className="space-y-2 rounded-md border border-sky-500/40 bg-sky-50 p-3 text-sm dark:bg-sky-950/20">
          <p className="font-medium">Tautan pairing baru</p>
          <a className="break-all text-primary underline" href={displayUrl} rel="noreferrer" target="_blank">
            {displayUrl}
          </a>
          <p className="text-muted-foreground">
            Kredensial hanya ada pada tautan ini dan tidak disimpan ulang oleh dashboard. Masa sesi 24 jam dimulai setelah display memverifikasi credential.
          </p>
        </div>
      ) : null}

      {error ? <p className="text-sm text-destructive" role="alert">{error}</p> : null}

      <ul className="divide-y rounded-md border">
        {pairings.length === 0 ? (
          <li className="p-3 text-sm text-muted-foreground">Belum ada display yang dipairing.</li>
        ) : (
          pairings.map((pairing) => (
            <li className="flex flex-wrap items-center justify-between gap-3 p-3" key={pairing.displayId}>
              <div className="text-sm">
                <p className="font-medium">{scopeLabels[pairing.scope]}</p>
                <p className="text-muted-foreground">
                  {pairing.status} · {pairing.expiresAt ? `berakhir ${new Date(pairing.expiresAt).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })}` : "menunggu verifikasi display"}
                </p>
              </div>
              {pairing.status === "EXPIRED" ? null : (
                <div className="flex gap-2">
                  <button
                    className="rounded-md border px-3 py-2 text-sm disabled:opacity-60"
                    disabled={isWorking}
                    onClick={() =>
                      void changeConnection(
                        pairing.displayId,
                        pairing.status === "DISCONNECTED" ? "connect" : "disconnect"
                      )
                    }
                    type="button"
                  >
                    {pairing.status === "DISCONNECTED" ? "Aktifkan kembali" : "Putuskan"}
                  </button>
                  <button
                    className="rounded-md border border-destructive/40 px-3 py-2 text-sm text-destructive disabled:opacity-60"
                    disabled={isWorking}
                    onClick={() => void cancelPairing(pairing.displayId)}
                    type="button"
                  >
                    Akhiri pairing
                  </button>
                </div>
              )}
            </li>
          ))
        )}
      </ul>
    </section>
  );
}
