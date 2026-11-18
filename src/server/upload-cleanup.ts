/**
 * Utility Server-Side — Pembersihan / Penghapusan Otomatis Berkas Fisik Upload
 * 
 * server-only: dilarang diimpor oleh Client Components.
 */

import "server-only";
import { deleteUploadedFileFromStorage } from "@/lib/storage";

/**
 * Menghapus file lama dari penyimpanan (Lokal maupun Cloud Storage)
 * Dilengkapi pengamanan ketat:
 * 1. Hanya mengizinkan target di dalam folder uploads atau URL cloud storage valid
 * 2. Mencegah directory traversal (../)
 * 3. Melindungi aset bawaan sistem (placeholder, logo, default)
 * 4. Error-safe (tidak melempar uncaught exception jika berkas sudah tidak ada / ENOENT)
 *
 * @param relativeUrlPath Path relatif berkas (/uploads/...) atau Cloud URL
 * @returns boolean true jika berhasil dihapus, false jika dilewati atau gagal
 */
export async function deleteUploadedFile(
  relativeUrlPath?: string | null,
): Promise<boolean> {
  return deleteUploadedFileFromStorage(relativeUrlPath);
}

