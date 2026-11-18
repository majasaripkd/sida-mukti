"use client";

import React, { useState, useEffect } from "react";
import { listAkunModulAction } from "@/server/actions";
import {
  KeyRound,
  ClipboardList,
  Baby,
  Activity,
  UserCheck,
  ShieldCheck,
  Clock,
  Mail,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { CardGrid } from "@/components/ui/card-grid";
import { CardActions, CardActionConfig } from "@/components/ui/card-actions";
import { FormUbahSandiModal } from "./form-ubah-sandi-modal";
import type { AkunModulItem } from "@/lib/validations/account";

interface AccountTabProps {
  initialAkunList: AkunModulItem[];
}

/**
 * Mendapatkan outline icon dan background adaptif sesuai nama modul (§4.2, _Global/03.md §2.4).
 */
function getModuleIconAndStyle(namaModul: string): {
  icon: React.ReactNode;
  bgClass: string;
  textClass: string;
  borderClass: string;
} {
  switch (namaModul) {
    case "Bidan":
      return {
        icon: <UserCheck className="h-6 w-6 stroke-[1.5]" />,
        bgClass: "bg-emerald-50",
        textClass: "text-emerald-700",
        borderClass: "border-emerald-200",
      };
    case "Meja Pendaftaran":
      return {
        icon: <ClipboardList className="h-6 w-6 stroke-[1.5]" />,
        bgClass: "bg-teal-50",
        textClass: "text-teal-700",
        borderClass: "border-teal-200",
      };
    case "Meja Kluster 2":
      return {
        icon: <Baby className="h-6 w-6 stroke-[1.5]" />,
        bgClass: "bg-blue-50",
        textClass: "text-blue-700",
        borderClass: "border-blue-200",
      };
    case "Meja Kluster 3":
      return {
        icon: <Activity className="h-6 w-6 stroke-[1.5]" />,
        bgClass: "bg-purple-50",
        textClass: "text-purple-700",
        borderClass: "border-purple-200",
      };
    default:
      return {
        icon: <ShieldCheck className="h-6 w-6 stroke-[1.5]" />,
        bgClass: "bg-gray-50",
        textClass: "text-gray-700",
        borderClass: "border-gray-200",
      };
  }
}

/**
 * Format tanggal terakhir sandi diubah (§4.6, Global 02 §9.5).
 */
function formatUpdatedAt(dateVal: Date | string | null): string {
  if (!dateVal) return "Belum pernah diubah";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "Belum pernah diubah";
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(d);
  } catch {
    return "Belum pernah diubah";
  }
}

/**
 * Tab Account — Dokumen Spesifik §4.1–§4.6.
 *
 * - Menampilkan Card View informasi akun modul (§4.1).
 * - Sumber data dari tabel akun_modul (§4.1).
 * - Field password tersembunyi dan tidak ditampilkan pada kartu depan (§4.1).
 * - Ikon modul adaptif sesuai nama modul canonical (§4.2).
 * - Tombol aksi Ubah Sandi di pojok kanan bawah (§4.2, _Global/03.md §16.1).
 */
export function AccountTab({ initialAkunList = [] }: AccountTabProps) {
  const [akunList, setAkunList] = useState<AkunModulItem[]>(initialAkunList);
  const [isLoading, setIsLoading] = useState<boolean>(initialAkunList.length === 0);
  const [selectedAccount, setSelectedAccount] = useState<AkunModulItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Pemuatan bertahap (dynamic fetching) saat tab dipilih jika initial data kosong
  useEffect(() => {
    if (initialAkunList.length === 0 && akunList.length === 0) {
      setIsLoading(true);
      listAkunModulAction()
        .then((res) => {
          if (res.success && res.data) {
            setAkunList(res.data);
          }
        })
        .finally(() => setIsLoading(false));
    }
  }, [initialAkunList.length, akunList.length]);

  const handleOpenUbahSandi = (account: AkunModulItem) => {
    setSelectedAccount(account);
    setIsModalOpen(true);
  };

  const handleSuccessUbahSandi = (updatedAccount: AkunModulItem) => {
    setAkunList((prev) =>
      prev.map((acc) => (acc.id === updatedAccount.id ? updatedAccount : acc))
    );
    setNotification({
      type: "success",
      message: `Kata sandi akun modul '${updatedAccount.nama_modul}' berhasil diperbarui.`,
    });
  };

  return (
    <div className="space-y-4">
      {/* ── NOTIFIKASI BANNER ── */}
      {notification && (
        <div
          className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl text-xs font-medium transition-all duration-300 ${notification.type === "success"
            ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
            : "bg-red-50 text-red-800 border border-red-200"
            }`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* ── HEADER TAB ACCOUNT ── */}
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-gray-900 leading-tight">
          Akun operasional
        </h3>
      </div>

      {/* ── CARD VIEW INFORMASI AKUN / MODUL (§4.1) ── */}
      {isLoading && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-44 rounded-2xl border border-border/60 bg-card p-6 shadow-xs" />
          ))}
        </div>
      )}

      {!isLoading && (
        <CardGrid onLoadMore={() => { }} hasMore={false} isLoading={false}>
          {akunList.map((account, idx) => {
            const style = getModuleIconAndStyle(account.nama_modul);

            const actions: CardActionConfig[] = [
              {
                type: "edit",
                label: "Ubah Sandi",
                icon: <KeyRound className="h-4 w-4" />,
                onClick: () => handleOpenUbahSandi(account),
                className: "hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-700 focus:ring-emerald-500",
              },
            ];

            return (
              <div
                key={account.id}
                id={`account-card-${account.id}`}
                className="relative flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-4 sm:p-5 shadow-sm transition-all duration-300 ease-in-out hover:shadow-md hover:border-gray-300"
                style={{
                  animationDelay: `${idx * 60}ms`,
                }}
              >
                <div>
                  {/* Header Card: ID Badge + Module Icon (§4.2) */}
                  <div className="flex items-start justify-between gap-2.5 sm:gap-3 mb-3 sm:mb-4">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                      <div
                        className={`flex h-11 w-11 sm:h-12 sm:w-12 items-center justify-center rounded-xl sm:rounded-2xl border ${style.bgClass} ${style.textClass} ${style.borderClass} shadow-xs shrink-0`}
                      >
                        {style.icon}
                      </div>
                      <div className="min-w-0">
                        {/* ID disembunyikan dari tampilan kartu depan */}
                        <h4 className="text-sm font-bold text-gray-900 leading-snug truncate">
                          {account.nama_modul}
                        </h4>
                      </div>
                    </div>
                  </div>

                  {/* Konten Field: Email & Status Pembaruan Sandi (Password TIDAK ditampilkan §4.1) */}
                  <div className="space-y-3 pt-3 border-t border-gray-100 text-xs">
                    {/* Field Email */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-gray-500 font-medium text-[11px] mb-0.5">
                        <Mail className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                        <span>Email:</span>
                      </div>
                      <p
                        className="font-semibold text-gray-800 truncate text-xs"
                        title={account.email_modul}
                      >
                        {account.email_modul}
                      </p>
                    </div>

                    {/* Field Sandi Terakhir Diubah */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-gray-500 font-medium text-[11px] mb-0.5">
                        <Clock className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                        <span>Sandi Terakhir Diubah:</span>
                      </div>
                      <p className="font-medium text-gray-700 text-xs leading-snug">
                        {formatUpdatedAt(account.updated_at)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Footer Card: Tombol Aksi di Pojok Kanan Bawah (§16.1, §4.2) */}
                <div className="flex items-center justify-between pt-3 mt-3 sm:pt-4 sm:mt-4 border-t border-gray-100">
                  <span className="text-[11px] text-gray-400 italic">
                    Kredensial Aman
                  </span>

                  <CardActions actions={actions} />
                </div>
              </div>
            );
          })}
        </CardGrid>
      )}

      {/* ── MODAL FORM UBAH SANDI (§4.3, §4.4, §4.5, §4.6) ── */}
      <FormUbahSandiModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        account={selectedAccount}
        onSuccess={handleSuccessUbahSandi}
      />
    </div>
  );
}
