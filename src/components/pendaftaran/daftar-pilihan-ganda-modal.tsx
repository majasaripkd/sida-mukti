"use client";

import React from "react";
import { Users, Check } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { NikSementaraBadge } from "@/components/ui/nik-sementara-badge";
import { formatJenisKelamin } from "@/lib/utils";
import type { WargaWithDerived } from "@/server/data";

interface DaftarPilihanGandaModalProps {
  isOpen: boolean;
  onClose: () => void;
  nama: string;
  pilihanWarga: WargaWithDerived[];
  onSelectWarga: (warga: WargaWithDerived) => void;
}

/**
 * Modal Daftar Pilihan Hasil Pencarian Ganda
 *
 * Source:
 * - _Spesifik/Pendaftaran_Pendaftaran.md: §3.3 Penanganan Nama Duplikat
 * - _Global/03.md: §18.1 Modal
 */
export function DaftarPilihanGandaModal({
  isOpen,
  onClose,
  nama,
  pilihanWarga,
  onSelectWarga,
}: DaftarPilihanGandaModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      title={
        <div className="flex items-center gap-2 text-gray-900 font-bold text-lg">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600 border border-amber-200">
            <Users className="h-5 w-5 stroke-[2]" />
          </div>
          <span>Daftar Pilihan Hasil Pencarian Ganda</span>
        </div>
      }
      description={
        <span>
          Ditemukan {pilihanWarga.length} warga dengan nama{" "}
          <strong className="text-gray-900">“{nama}”</strong>. Silakan pilih warga
          yang tepat berdasarkan NIK, No. KK, atau RT/RW sebelum melanjutkan ke proses
          pemilihan warga.
        </span>
      }
    >
      <div className="flex flex-col gap-3 max-h-[60vh] overflow-y-auto pr-1 py-1">
        {pilihanWarga.map((warga, index) => {
          const tanggalLahirStr =
            warga.tanggal_lahir instanceof Date
              ? warga.tanggal_lahir.toISOString().split("T")[0]
              : String(warga.tanggal_lahir || "").split("T")[0];

          return (
            <div
              key={warga.id || index}
              className="group flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/40 transition-all duration-200"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-gray-900 text-base">
                    {warga.nama}
                  </span>
                  {/* ID disembunyikan dari tampilan */}
                  <span className="text-xs px-2 py-0.5 rounded-md font-medium bg-blue-50 text-blue-700 border border-blue-100">
                    {formatJenisKelamin(warga.jenis_kelamin)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-gray-600 mt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">NIK:</span>
                    <span className="font-semibold text-gray-800 tracking-wide font-mono">
                      {warga.nik}
                    </span>
                    {warga.is_nik_sementara && <NikSementaraBadge />}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">No. KK:</span>
                    <span className="font-mono text-gray-700">{warga.no_kk}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">RT/RW:</span>
                    <span className="font-medium text-gray-800">{warga.rt_rw}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">Usia / Tgl Lahir:</span>
                    <span>
                      {warga.usia} thn ({tanggalLahirStr})
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">Status Keluarga:</span>
                    <span>{warga.status_keluarga}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-gray-400 font-medium">Status Keaktifan:</span>
                    <span
                      className={
                        warga.status_keaktifan_warga === "Aktif"
                          ? "text-green-700 font-semibold"
                          : "text-red-600 font-semibold"
                      }
                    >
                      {warga.status_keaktifan_warga}
                    </span>
                  </div>
                </div>
              </div>

              <div className="shrink-0 sm:self-center">
                <Button
                  type="button"
                  onClick={() => onSelectWarga(warga)}
                  className="w-full sm:w-auto bg-green-600 hover:bg-green-700 text-white font-medium text-xs px-4 py-2 rounded-lg flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Check className="h-4 w-4 stroke-[2.5]" />
                  <span>Pilih Warga</span>
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 pt-3 border-t border-gray-100 flex justify-end">
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          className="text-xs text-gray-600 hover:text-gray-900 border-gray-200"
        >
          Kembali
        </Button>
      </div>
    </Modal>
  );
}
