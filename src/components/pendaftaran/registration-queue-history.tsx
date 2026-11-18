"use client";

import { RiwayatPendaftaranContainer } from "@/components/pendaftaran/riwayat-pendaftaran-container";

/**
 * Compatibility wrapper for RegistrationQueueHistory.
 * Delegates directly to the canonical RiwayatPendaftaranContainer per Dokumen Spesifik §1.1.
 */
export function RegistrationQueueHistory() {
  return <RiwayatPendaftaranContainer />;
}

export { RiwayatPendaftaranContainer };