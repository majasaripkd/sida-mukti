"use client";

import React from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { UserRound } from "lucide-react";
import type { KaderWithDerived } from "@/server/kader";
import { isSafeAvatarSrc } from "@/lib/security";

interface LihatKaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  kader: KaderWithDerived | null;
}

export function LihatKaderModal({
  isOpen,
  onClose,
  kader,
}: LihatKaderModalProps) {
  if (!kader) return null;

  const tglLahirFormatted = kader.tanggal_lahir
    ? new Date(kader.tanggal_lahir).toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "-";

  const createdAtFormatted = kader.created_at
    ? new Date(kader.created_at).toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

  const updatedAtFormatted = kader.updated_at
    ? new Date(kader.updated_at).toLocaleDateString("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "-";

  const fields: { label: string; value: React.ReactNode }[] = [
    // ID Kader disembunyikan dari tampilan
    { label: "NIK", value: kader.nik },
    { label: "Nama Lengkap", value: kader.nama_kader },
    { label: "Jabatan", value: kader.jabatan },
    {
      label: "Kategori Kader",
      value: (
        <Badge
          variant="outline"
          className="bg-emerald-50 text-emerald-800 border-emerald-200"
        >
          {kader.kategori_kader}
        </Badge>
      ),
    },
    { label: "Tanggal Lahir", value: tglLahirFormatted },
    {
      label: "Usia",
      value:
        kader.usia !== null && kader.usia !== undefined ? `${kader.usia} tahun` : "-",
    },
    { label: "RT / RW", value: kader.rt_rw },
    { label: "Nomor HP", value: kader.no_hp || "-" },
    {
      label: "Status Keaktifan",
      value: (
        <Badge
          variant={kader.status_keaktifan_kader === "Aktif" ? "success" : "outline"}
          className={
            kader.status_keaktifan_kader === "Aktif"
              ? "bg-emerald-100 text-emerald-800 border-emerald-200"
              : "bg-gray-100 text-gray-700 border-gray-200"
          }
        >
          {kader.status_keaktifan_kader}
        </Badge>
      ),
    },
    { label: "Waktu Ditambahkan", value: createdAtFormatted },
    { label: "Waktu Terakhir Diperbarui", value: updatedAtFormatted },
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Detail - ${kader.nama_kader}`}
      hideCloseButton={true}
      closeOnBackdropClick={false}
      closeOnEsc={false}
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="outline" onClick={onClose}>
            Tutup
          </Button>
        </div>
      }
    >
      <div className="flex flex-col space-y-4">
        {/* Header Profil Card dalam Modal */}
        <div className="flex items-center gap-3.5 p-3 rounded-2xl bg-gray-50 border border-gray-100">
          <div className="h-14 w-14 rounded-full bg-white border border-gray-200 overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
            {isSafeAvatarSrc(kader.foto_profil) ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={kader.foto_profil.trim()}
                alt={kader.nama_kader}
                className="h-full w-full object-cover"
              />
            ) : (
              <UserRound className="h-7 w-7 text-gray-900 stroke-[1.5]" />
            )}
          </div>
          <div>
            <h4 className="text-sm font-bold text-gray-900 leading-tight">
              {kader.nama_kader}
            </h4>
          </div>
        </div>

        {/* List Field Data: Label & Nilai terstruktur (§17.1) */}
        <div className="space-y-2.5">
          {fields.map((f, idx) => (
            <div
              key={idx}
              className="flex flex-col sm:flex-row sm:justify-between sm:items-center py-2 border-b border-gray-100/80 last:border-0"
            >
              <span className="text-xs font-medium text-gray-500 sm:w-1/3">
                {f.label}
              </span>
              <span className="text-xs font-semibold text-gray-900 sm:w-2/3 sm:text-right mt-0.5 sm:mt-0">
                {f.value === null || f.value === undefined || f.value === ""
                  ? "-"
                  : f.value}
              </span>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
