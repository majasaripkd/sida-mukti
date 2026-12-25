"use client";

import { useState, useEffect, useCallback } from "react";
import { fetchClient } from "@/lib/fetch-client";
import {
  buildDefaultWilayahOptionsPayload,
  type WilayahOptionsPayload,
} from "@/lib/wilayah-config";

export const WILAYAH_UPDATED_EVENT = "sida-mukti:wilayah-updated";

export function dispatchWilayahUpdatedEvent(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(WILAYAH_UPDATED_EVENT));
  }
}

export interface UseWilayahOptionsParams {
  includeHistorical?: boolean;
  initialData?: WilayahOptionsPayload | null;
}

export interface UseWilayahOptionsReturn {
  wilayah: WilayahOptionsPayload;
  isLoading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Shared client hook untuk mengambil opsi RW & RT dinamis dari `/api/wilayah`.
 * Otomatis menyinkronkan ulang saat event `sida-mukti:wilayah-updated` dipicu
 * dari modal Kelola RT/RW tanpa perlu reload halaman penuh.
 */
export function useWilayahOptions(
  params?: UseWilayahOptionsParams,
): UseWilayahOptionsReturn {
  const includeHistorical = Boolean(params?.includeHistorical);
  const [wilayah, setWilayah] = useState<WilayahOptionsPayload>(
    () => params?.initialData ?? buildDefaultWilayahOptionsPayload(),
  );
  const [isLoading, setIsLoading] = useState<boolean>(!params?.initialData);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const qs = includeHistorical ? "?include_historical=true" : "";
        const res = await fetchClient(`/api/wilayah${qs}`, {
          cache: "no-store",
          retries: 1,
          timeoutMs: 10000,
          errorContext: "useWilayahOptions",
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const json = await res.json();
        if (json?.success && json.data) {
          setWilayah(json.data as WilayahOptionsPayload);
          setError(null);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Gagal memuat daftar wilayah RT/RW.",
        );
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [includeHistorical],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleUpdated = () => {
      void load(true);
    };
    window.addEventListener(WILAYAH_UPDATED_EVENT, handleUpdated);
    return () => {
      window.removeEventListener(WILAYAH_UPDATED_EVENT, handleUpdated);
    };
  }, [load]);

  const refresh = useCallback(async () => {
    await load(false);
  }, [load]);

  return { wilayah, isLoading, error, refresh };
}
