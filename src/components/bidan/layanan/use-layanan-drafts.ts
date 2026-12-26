"use client";

import { useState, useEffect, useCallback } from "react";

export interface LayananDraftData {
  serviceId: number;
  judul_layanan: string;
  deskripsi_layanan: string;
  label_fokus?: string | null;
  ikon_key?: string | null;
  updatedAt: number;
}

const STORAGE_PREFIX = "sida_mukti_draft_layanan";

/**
 * Mendapatkan key storage unik per layanan dan per sesi pengguna Bidan (§2.7).
 */
export function getLayananDraftKey(serviceId: number, sessionId: string = "bidan"): string {
  return `${STORAGE_PREFIX}_${sessionId}_${serviceId}`;
}

/**
 * Mengambil draft tersimpan dari localStorage.
 */
export function loadLayananDraft(
  serviceId: number,
  sessionId: string = "bidan",
): LayananDraftData | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(getLayananDraftKey(serviceId, sessionId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      parsed.serviceId === serviceId &&
      typeof parsed.judul_layanan === "string" &&
      typeof parsed.deskripsi_layanan === "string"
    ) {
      return parsed as LayananDraftData;
    }
  } catch (e) {
    console.warn("Failed to load draft from localStorage:", e);
  }
  return null;
}

/**
 * Menyimpan draft ke localStorage (§2.7).
 */
export function saveLayananDraft(
  serviceId: number,
  data: {
    judul_layanan: string;
    deskripsi_layanan: string;
    label_fokus?: string | null;
    ikon_key?: string | null;
  },
  sessionId: string = "bidan",
): void {
  if (typeof window === "undefined") return;
  try {
    const draft: LayananDraftData = {
      serviceId,
      judul_layanan: data.judul_layanan,
      deskripsi_layanan: data.deskripsi_layanan,
      label_fokus: data.label_fokus,
      ikon_key: data.ikon_key,
      updatedAt: Date.now(),
    };
    localStorage.setItem(
      getLayananDraftKey(serviceId, sessionId),
      JSON.stringify(draft),
    );
  } catch (e) {
    console.warn("Failed to save draft to localStorage:", e);
  }
}

/**
 * Menghapus draft dari localStorage (§2.7, §2.8.1).
 */
export function removeLayananDraft(
  serviceId: number,
  sessionId: string = "bidan",
): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(getLayananDraftKey(serviceId, sessionId));
  } catch (e) {
    console.warn("Failed to remove draft from localStorage:", e);
  }
}

/**
 * Memeriksa apakah draft memiliki perbedaan dengan data database yang tersimpan.
 */
export function isDraftDiffers(
  draft: LayananDraftData | null,
  current: {
    judul_layanan: string;
    deskripsi_layanan: string;
    label_fokus?: string | null;
    ikon_key?: string | null;
  },
): boolean {
  if (!draft) return false;
  if (
    draft.judul_layanan !== current.judul_layanan ||
    draft.deskripsi_layanan !== current.deskripsi_layanan
  ) {
    return true;
  }
  if (
    draft.label_fokus !== undefined &&
    (draft.label_fokus ?? "") !== (current.label_fokus ?? "")
  ) {
    return true;
  }
  if (
    draft.ikon_key !== undefined &&
    (draft.ikon_key ?? "") !== (current.ikon_key ?? "")
  ) {
    return true;
  }
  return false;
}

/**
 * React Hook untuk mengelola draft layanan kesehatan tanpa batas hardcode ID 1..20.
 */
export function useLayananDrafts(sessionId: string = "bidan") {
  const [draftsMap, setDraftsMap] = useState<Record<number, LayananDraftData>>({});

  // Pindai seluruh key localStorage yang cocok dengan prefix sesi aktif (mendukung ID > 20)
  const refreshDrafts = useCallback(() => {
    if (typeof window === "undefined") return;
    const prefix = `${STORAGE_PREFIX}_${sessionId}_`;
    const newMap: Record<number, LayananDraftData> = {};

    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(prefix)) continue;

        const idPart = key.slice(prefix.length);
        if (!/^\d+$/.test(idPart)) continue;

        const serviceId = Number(idPart);
        if (!Number.isSafeInteger(serviceId) || serviceId <= 0) continue;

        const d = loadLayananDraft(serviceId, sessionId);
        if (d) {
          newMap[serviceId] = d;
        }
      }
    } catch (e) {
      console.warn("Failed to scan drafts from localStorage:", e);
    }

    setDraftsMap(newMap);
  }, [sessionId]);

  useEffect(() => {
    refreshDrafts();
  }, [refreshDrafts]);

  const saveDraft = useCallback(
    (
      serviceId: number,
      data: {
        judul_layanan: string;
        deskripsi_layanan: string;
        label_fokus?: string | null;
        ikon_key?: string | null;
      },
    ) => {
      saveLayananDraft(serviceId, data, sessionId);
      setDraftsMap((prev) => ({
        ...prev,
        [serviceId]: {
          serviceId,
          judul_layanan: data.judul_layanan,
          deskripsi_layanan: data.deskripsi_layanan,
          label_fokus: data.label_fokus,
          ikon_key: data.ikon_key,
          updatedAt: Date.now(),
        },
      }));
    },
    [sessionId],
  );

  const clearDraft = useCallback(
    (serviceId: number) => {
      removeLayananDraft(serviceId, sessionId);
      setDraftsMap((prev) => {
        const copy = { ...prev };
        delete copy[serviceId];
        return copy;
      });
    },
    [sessionId],
  );

  const getDraft = useCallback(
    (serviceId: number): LayananDraftData | null => {
      return draftsMap[serviceId] || loadLayananDraft(serviceId, sessionId);
    },
    [draftsMap, sessionId],
  );

  return {
    draftsMap,
    getDraft,
    saveDraft,
    clearDraft,
    refreshDrafts,
  };
}
