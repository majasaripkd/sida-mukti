"use client";

import { useState, useEffect, useCallback } from "react";

export interface LayananDraftData {
  serviceId: number;
  judul_layanan: string;
  deskripsi_layanan: string;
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
  sessionId: string = "bidan"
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
  data: { judul_layanan: string; deskripsi_layanan: string },
  sessionId: string = "bidan"
): void {
  if (typeof window === "undefined") return;
  try {
    const draft: LayananDraftData = {
      serviceId,
      judul_layanan: data.judul_layanan,
      deskripsi_layanan: data.deskripsi_layanan,
      updatedAt: Date.now(),
    };
    localStorage.setItem(
      getLayananDraftKey(serviceId, sessionId),
      JSON.stringify(draft)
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
  sessionId: string = "bidan"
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
  current: { judul_layanan: string; deskripsi_layanan: string }
): boolean {
  if (!draft) return false;
  return (
    draft.judul_layanan !== current.judul_layanan ||
    draft.deskripsi_layanan !== current.deskripsi_layanan
  );
}

/**
 * React Hook untuk mengelola draft layanan kesehatan.
 */
export function useLayananDrafts(sessionId: string = "bidan") {
  const [draftsMap, setDraftsMap] = useState<Record<number, LayananDraftData>>({});

  // Muat semua draft saat mount
  const refreshDrafts = useCallback(() => {
    if (typeof window === "undefined") return;
    const newMap: Record<number, LayananDraftData> = {};
    for (let i = 1; i <= 20; i++) {
      const d = loadLayananDraft(i, sessionId);
      if (d) {
        newMap[i] = d;
      }
    }
    setDraftsMap(newMap);
  }, [sessionId]);

  useEffect(() => {
    refreshDrafts();
  }, [refreshDrafts]);

  const saveDraft = useCallback(
    (serviceId: number, data: { judul_layanan: string; deskripsi_layanan: string }) => {
      saveLayananDraft(serviceId, data, sessionId);
      setDraftsMap((prev) => ({
        ...prev,
        [serviceId]: {
          serviceId,
          judul_layanan: data.judul_layanan,
          deskripsi_layanan: data.deskripsi_layanan,
          updatedAt: Date.now(),
        },
      }));
    },
    [sessionId]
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
    [sessionId]
  );

  const getDraft = useCallback(
    (serviceId: number): LayananDraftData | null => {
      return draftsMap[serviceId] || loadLayananDraft(serviceId, sessionId);
    },
    [draftsMap, sessionId]
  );

  return {
    draftsMap,
    getDraft,
    saveDraft,
    clearDraft,
    refreshDrafts,
  };
}
