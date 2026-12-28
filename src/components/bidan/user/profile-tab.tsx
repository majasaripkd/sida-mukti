"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  getBidanProfileAction,
  getRiwayatBidanAction,
} from "@/server/actions";
import {
  UserRound,
  Pencil,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  Clock,
  ShieldCheck,
  ArrowLeftRight,
  History,
  Lock,
  Mail,
  FileText,
  AlertCircle,
  RefreshCw,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { EditProfileModal } from "./edit-profile-modal";
import { GantiBidanModal } from "./ganti-bidan-modal";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import type {
  BidanWithDerived,
  RiwayatBidanItem,
} from "@/server/bidan-profile";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface ProfileTabProps {
  initialProfile: BidanWithDerived | null;
  initialRiwayat?: RiwayatBidanItem[];
}

function isSafeAvatarSrc(src: string | null | undefined): src is string {
  if (!src) return false;
  const trimmed = src.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) return true;
  return false;
}

function RiwayatFotoThumbnail({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  const [hasError, setHasError] = useState(false);
  const safeSrc = isSafeAvatarSrc(src) ? src.trim() : null;

  useEffect(() => {
    setHasError(false);
  }, [safeSrc]);

  if (safeSrc && !hasError) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={safeSrc}
        alt={alt}
        onError={() => setHasError(true)}
        className="w-full h-full aspect-square object-cover"
      />
    );
  }

  return (
    <div className="flex flex-col items-center justify-center p-2 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-100/80 text-gray-800 border border-emerald-200/80">
        <UserRound className="h-5 w-5 stroke-[1.5]" />
      </div>
    </div>
  );
}

/**
 * Format tanggal Indonesia (contoh: 15 Mei 1985).
 */
function formatTanggalLahir(dateVal: Date | string | null | undefined): string {
  if (!dateVal) return "-";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "-";
    return new Intl.DateTimeFormat("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(d);
  } catch {
    return "-";
  }
}

/**
 * Format tanggal & waktu pembaruan terakhir.
 */
function formatUpdatedAt(dateVal: Date | string | null | undefined): string {
  if (!dateVal) return "Belum pernah diperbarui";
  try {
    const d = new Date(dateVal);
    if (isNaN(d.getTime())) return "Belum pernah diperbarui";
    return new Intl.DateTimeFormat("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    }).format(d);
  } catch {
    return "Belum pernah diperbarui";
  }
}

/**
 * Tab Profile Bidan — Dokumen Spesifik §5.1–§5.5, Global 01 §14.5, Global 02 §8, Global 03 §14.2, §15.1, §16.1, §17.2.
 *
 * - Menampilkan rincian informasi data diri Bidan secara komprehensif dalam Card View (§5.1).
 * - Profil menggunakan tanpa tampilan kartu depan (§5.1).
 * - Foto profil berbentuk persegi, sudut membulat, di pojok kiri atas (§5.1).
 * - Placeholder avatar perempuan jika foto_profil = NULL (§5.3, Global 03 §15.1).
 * - Informasi data diri terstruktur sesuai field yang tersedia (§5.1).
 * - Sumber field nama menggunakan label tampilan "Nama" (Global 03 §14.2).
 * - Tombol Edit:
 *   - Desktop: pojok kanan bawah (§5.2)
 *   - Tablet & Mobile: membentang memenuhi lebar bawah kartu (§5.2)
 */
export function ProfileTab({
  initialProfile,
  initialRiwayat,
}: ProfileTabProps) {
  const [profile, setProfile] = useState<BidanWithDerived | null>(initialProfile);
  const [isLoading, setIsLoading] = useState<boolean>(!initialProfile);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isGantiModalOpen, setIsGantiModalOpen] = useState(false);

  const [riwayatList, setRiwayatList] = useState<RiwayatBidanItem[]>(
    initialRiwayat ?? [],
  );
  const [isLoadingRiwayat, setIsLoadingRiwayat] = useState<boolean>(
    initialRiwayat === undefined,
  );
  const [riwayatError, setRiwayatError] = useState<string | null>(null);

  const loadRiwayat = useCallback(async () => {
    setIsLoadingRiwayat(true);
    setRiwayatError(null);
    try {
      const res = await getRiwayatBidanAction();
      if (res.success && res.data) {
        setRiwayatList(res.data);
      } else {
        setRiwayatError(res.error || "Gagal memuat riwayat arsip Bidan.");
      }
    } catch (err) {
      setRiwayatError(
        getFriendlyErrorMessage(
          err,
          "Gagal memuat riwayat arsip Bidan.",
          "bidan/user/riwayat-load",
        ),
      );
    } finally {
      setIsLoadingRiwayat(false);
    }
  }, []);

  // Pemuatan bertahap (dynamic fetching) saat tab dipilih jika initial data kosong
  useEffect(() => {
    if (!initialProfile && !profile) {
      let isMounted = true;
      setIsLoading(true);
      getBidanProfileAction()
        .then((res) => {
          if (isMounted && res.success && res.data) {
            setProfile(res.data);
          }
        })
        .catch((err) => {
          console.warn(
            "[ProfileTab] Gagal memuat profil Bidan:",
            getFriendlyErrorMessage(err, "Gagal memuat profil Bidan.", "bidan/user/profile-load"),
          );
        })
        .finally(() => {
          if (isMounted) setIsLoading(false);
        });
      return () => {
        isMounted = false;
      };
    }
  }, [initialProfile, profile]);

  useEffect(() => {
    if (initialRiwayat === undefined) {
      void loadRiwayat();
    }
  }, [initialRiwayat, loadRiwayat]);

  const dispatchBidanSyncEvents = (updated: BidanWithDerived) => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("bidan-profile-updated", {
          detail: {
            foto_profil: updated.foto_profil,
            nama_bidan: updated.nama_bidan,
          },
        }),
      );
      window.dispatchEvent(new CustomEvent("sida_mukti_bidan_updated"));
      try {
        localStorage.setItem(
          "sida_mukti_bidan_sync_ts",
          Date.now().toString(),
        );
      } catch {
        // Ignore localStorage errors
      }
    }
  };

  const handleEditSuccess = (updated: BidanWithDerived) => {
    setProfile(updated);
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("bidan-profile-updated", {
          detail: {
            foto_profil: updated.foto_profil,
            nama_bidan: updated.nama_bidan,
          },
        }),
      );
    }
  };

  const handleGantiSuccess = (updated: BidanWithDerived) => {
    setProfile(updated);
    dispatchBidanSyncEvents(updated);
    void loadRiwayat();
  };

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Memuat data Profil Bidan">
        <div
          style={skeletonStaggerStyle(0)}
          className="skeleton-stagger bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm"
        >
          <div className="h-20 w-full shimmer-soft" />
          <div className="p-6 space-y-6">
            <div className="flex flex-col md:flex-row gap-6">
              <div className="h-32 w-32 md:h-36 md:w-36 rounded-2xl shimmer-soft shrink-0" />
              <div className="space-y-4 flex-1">
                <div className="space-y-2 border-b border-gray-100 pb-4">
                  <div className="h-3 w-16 rounded shimmer-soft" />
                  <div className="h-7 w-52 rounded-md shimmer-soft" />
                  <div className="h-4 w-72 rounded shimmer-soft" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="h-28 rounded-xl shimmer-soft" />
                  <div className="h-28 rounded-xl shimmer-soft" />
                </div>
              </div>
            </div>
            <div className="pt-4 border-t border-gray-100 flex justify-end">
              <div className="h-10 w-32 rounded-xl shimmer-soft" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div
        style={revealStyle(20)}
        className="op-reveal flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-dashed border-gray-200 text-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-gray-400 mb-3">
          <UserRound className="h-6 w-6 stroke-[1.5]" />
        </div>
        <p className="text-sm font-semibold text-gray-800">
          Data Profil Bidan Belum Tersedia
        </p>
        <p className="text-xs text-gray-400 mt-1 max-w-sm">
          Sistem belum menginisialisasi record canonical Bidan. Silakan hubungi administrator sistem.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* ── CARD VIEW PROFIL KOMPREHENSIF (§5.1) ── */}
      <div
        style={revealStyle(20)}
        className="op-reveal bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden transition-[box-shadow] duration-200 hover:shadow-md"
      >
        {/* Top Header Banner Card */}
        <div className="bg-gradient-to-r from-emerald-600 via-green-600 to-emerald-700 px-6 py-5 text-white flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 backdrop-blur-xs border border-white/20">
              <ShieldCheck className="h-5 w-5 text-emerald-50" />
            </div>
            <div>
              <h3 className="text-base font-bold tracking-tight">Profil Bidan Desa</h3>
              <p className="text-xs text-emerald-100/90 font-light">
                Penanggung Jawab Medis & Operasional Posyandu Desa Majasari
              </p>
            </div>
          </div>
        </div>

        {/* Card Body */}
        <div className="p-6">
          <div className="flex flex-col md:flex-row gap-6">
            {/* Foto Profil di Pojok Kiri Atas: Persegi, Sudut Membulat (§5.1, §5.3) */}
            <div className="shrink-0">
              <div className="relative group">
                <div className="w-32 h-32 md:w-36 md:h-36 aspect-square rounded-2xl overflow-hidden border-2 border-emerald-100 shadow-sm bg-gradient-to-br from-emerald-50 to-green-50 flex items-center justify-center">
                  {profile.foto_profil ? (
                    <img
                      src={profile.foto_profil}
                      alt={profile.nama_bidan}
                      className="w-full h-full aspect-square object-cover"
                    />
                  ) : (
                    /* Placeholder Avatar Default Bidan */
                    <div className="flex flex-col items-center justify-center p-4 text-center">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100/90 text-gray-900 mb-1.5 border border-emerald-200">
                        <UserRound className="h-8 w-8 text-gray-900 stroke-[1.5]" />
                      </div>
                      <span className="text-[10px] font-medium text-emerald-800/80">
                        Avatar Bidan
                      </span>
                    </div>
                  )}
                </div>
                {/* ID Badge disembunyikan dari tampilan */}
              </div>
            </div>

            {/* Rincian Informasi Data Diri Terstruktur (§5.1) */}
            <div className="flex-1 min-w-0 space-y-5">
              {/* Identitas Nama: Label "Nama" per _Global/03.md §14.2 */}
              <div style={revealStyle(65)} className="op-reveal border-b border-gray-100 pb-4">
                <div className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">
                  Nama
                </div>
                <h2 className="text-xl md:text-2xl font-bold text-gray-900 tracking-tight mt-0.5">
                  {profile.nama_bidan}
                </h2>
                <div className="flex flex-wrap items-center gap-3 mt-2 text-xs text-gray-500">
                  <span className="flex items-center gap-1.5 font-mono">
                    <CreditCard className="h-3.5 w-3.5 text-gray-400" />
                    NIK: <strong className="text-gray-800 font-semibold">{profile.nik}</strong>
                  </span>
                  <span className="text-gray-300">•</span>
                  <span className="flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-gray-400" />
                    {formatTanggalLahir(profile.tanggal_lahir)}
                  </span>
                  <span className="text-gray-300">•</span>
                  {/* Derived Attribute: Usia dalam tahun (§8.5) */}
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-medium text-xs border border-emerald-200">
                    {profile.usia} Tahun
                  </span>
                </div>
              </div>

              {/* Grid 2 Kolom: Kontak & Domisili Terstruktur */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                {/* Kontak */}
                <div
                  style={revealStyle(115)}
                  className="op-reveal space-y-3 p-3.5 rounded-xl bg-gray-50/70 border border-gray-100"
                >
                  <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                    <Phone className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Kontak & Komunikasi</span>
                  </div>
                  <div className="space-y-2">
                    <div>
                      <span className="text-gray-400 text-[11px] block">No. HP / WhatsApp</span>
                      <span className="font-semibold text-gray-800 font-mono text-[13px]">
                        {profile.no_hp}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 text-[11px] block">Email Akun & Publik</span>
                      <span className="font-semibold text-gray-800 break-all text-[13px]">
                        {profile.email}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Domisili */}
                <div
                  style={revealStyle(155)}
                  className="op-reveal space-y-3 p-3.5 rounded-xl bg-gray-50/70 border border-gray-100"
                >
                  <div className="font-semibold text-gray-900 flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-emerald-600" />
                    <span>Domisili & Wilayah</span>
                  </div>
                  <div className="space-y-2">
                    <div>
                      <span className="text-gray-400 text-[11px] block">Alamat Lengkap</span>
                      <span className="font-medium text-gray-800 line-clamp-2 leading-relaxed">
                        {profile.alamat}
                      </span>
                    </div>
                    <div>
                      <span className="text-gray-400 text-[11px] block">RT / RW</span>
                      <span className="font-semibold text-gray-800 font-mono">
                        {profile.rt_rw}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Catatan Sinkronisasi & Timestamp */}
              <div className="flex flex-wrap items-center justify-between text-[11px] text-gray-400 pt-1">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-gray-400" />
                  <span>Terakhir diperbarui: {formatUpdatedAt(profile.updated_at)}</span>
                </div>
                <span className="text-emerald-700/80 font-medium">
                  Tersinkronisasi dengan Landing Page & Akun Modul
                </span>
              </div>
            </div>
          </div>

          {/* ── TOMBOL AKSI EDIT PROFIL & PERGANTIAN BIDAN RESPONSIVE (§5.2) ──
              - Desktop: ditempatkan berdampingan di pojok kanan bawah
              - Tablet & Mobile: tersusun penuh memenuhi lebar bawah kartu */}
          <div
            style={revealStyle(195)}
            className="op-reveal mt-6 pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:justify-end gap-2.5"
          >
            <Button
              id="btn-ganti-bidan"
              type="button"
              variant="outline"
              onClick={() => setIsGantiModalOpen(true)}
              className="w-full sm:w-auto flex items-center justify-center gap-2 border-amber-300 bg-amber-50/70 hover:bg-amber-100 text-amber-900 hover:text-amber-950 px-5 py-2.5 rounded-xl shadow-xs transition-all duration-200"
            >
              <ArrowLeftRight className="h-4 w-4 stroke-[1.75]" />
              <span>Pergantian Bidan</span>
            </Button>
            <Button
              id="btn-edit-profil"
              type="button"
              variant="default"
              onClick={() => setIsEditModalOpen(true)}
              className="w-full sm:w-auto flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-2.5 rounded-xl shadow-xs transition-all duration-200"
            >
              <Pencil className="h-4 w-4 stroke-[1.75]" />
              <span>Edit Profil</span>
            </Button>
          </div>
        </div>
      </div>

      {/* ── RIWAYAT BIDAN SEBELUMNYA (ARSIP - HANYA BACA) ── */}
      <section
        aria-labelledby="riwayat-bidan-heading"
        style={revealStyle(235)}
        className="op-reveal bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-gray-100 bg-gray-50/60 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-100">
              <History className="h-4.5 w-4.5 stroke-[1.75]" />
            </div>
            <div className="min-w-0">
              <h3
                id="riwayat-bidan-heading"
                className="text-sm sm:text-base font-bold text-gray-900 tracking-tight"
              >
                Riwayat Bidan Sebelumnya (Arsip)
              </h3>
              <p className="text-[11px] text-gray-500">
                Catatan historis serah terima jabatan — terkunci dan tidak dapat diubah atau dihapus.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-gray-600">
              <Lock className="h-3 w-3 text-gray-500" />
              Arsip (Hanya Baca)
            </span>
            {!isLoadingRiwayat && !riwayatError && (
              <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 tabular-nums">
                {riwayatList.length} Arsip
              </span>
            )}
          </div>
        </div>

        <div className="p-6">
          {isLoadingRiwayat ? (
            <div className="space-y-3" aria-busy="true" aria-label="Memuat arsip riwayat Bidan">
              <div className="h-28 rounded-xl shimmer-soft" />
              <div className="h-28 rounded-xl shimmer-soft" />
            </div>
          ) : riwayatError ? (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-800">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-red-600" />
                <span>{riwayatError}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadRiwayat()}
                className="border-red-200 bg-white hover:bg-red-50 text-red-700 shrink-0"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Coba Lagi
              </Button>
            </div>
          ) : riwayatList.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-gray-200 bg-gray-50/40 px-6 py-10 text-center">
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-gray-100 text-gray-400 mb-3">
                <History className="h-5 w-5 stroke-[1.5]" />
              </div>
              <p className="text-sm font-semibold text-gray-800">
                Belum Ada Riwayat Bidan Sebelumnya
              </p>
              <p className="text-xs text-gray-500 mt-1 max-w-md leading-relaxed">
                Arsip akan tercatat secara otomatis setiap kali Anda melakukan serah terima jabatan melalui tombol{" "}
                <strong>Pergantian Bidan</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {riwayatList.map((item) => {
                const periodeLabel = item.tanggal_mulai
                  ? `${formatTanggalLahir(item.tanggal_mulai)} – ${formatTanggalLahir(item.tanggal_selesai)}`
                  : `Awal pencatatan sistem – ${formatTanggalLahir(item.tanggal_selesai)}`;

                return (
                  <article
                    key={item.id}
                    data-testid={`riwayat-bidan-card-${item.id}`}
                    className="rounded-xl border border-gray-200/90 bg-gray-50/40 p-4 sm:p-5 transition-colors hover:border-emerald-200/80"
                  >
                    <div className="flex flex-col sm:flex-row gap-4">
                      {/* Foto Historis */}
                      <div className="shrink-0">
                        <div className="w-20 h-20 sm:w-24 sm:h-24 aspect-square rounded-xl overflow-hidden border border-gray-200 bg-emerald-50/60 flex items-center justify-center">
                          <RiwayatFotoThumbnail
                            src={item.foto_profil}
                            alt={`Foto arsip ${item.nama_bidan}`}
                          />
                        </div>
                      </div>

                      {/* Rincian Historis */}
                      <div className="flex-1 min-w-0 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-gray-200/70 pb-2.5">
                          <div className="min-w-0">
                            <h4 className="text-base font-bold text-gray-900 break-words leading-snug">
                              {item.nama_bidan}
                            </h4>
                            <p className="text-xs text-emerald-800 font-medium mt-0.5 flex items-center gap-1.5">
                              <Calendar className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <span>Masa tugas: {periodeLabel}</span>
                            </p>
                          </div>
                          <span className="inline-flex items-center gap-1 rounded-md bg-white border border-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-500 shrink-0">
                            <Lock className="h-2.5 w-2.5" />
                            Hanya Baca
                          </span>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
                          <div className="space-y-1 min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1">
                              <CreditCard className="h-3 w-3" />
                              Identitas
                            </span>
                            <p className="font-mono font-semibold text-gray-800 break-all">
                              NIK: {item.nik}
                            </p>
                            <p className="text-gray-600">
                              Lahir: {formatTanggalLahir(item.tanggal_lahir)}
                            </p>
                          </div>

                          <div className="space-y-1 min-w-0">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1">
                              <Phone className="h-3 w-3" />
                              Kontak Historis
                            </span>
                            <p className="font-mono font-medium text-gray-800">
                              {item.no_hp}
                            </p>
                            <p className="text-gray-600 break-all flex items-start gap-1">
                              <Mail className="h-3 w-3 mt-0.5 shrink-0 text-gray-400" />
                              <span className="min-w-0 break-all">{item.email}</span>
                            </p>
                          </div>

                          <div className="space-y-1 min-w-0 md:col-span-2 lg:col-span-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 flex items-center gap-1">
                              <MapPin className="h-3 w-3" />
                              Domisili Historis
                            </span>
                            <p className="text-gray-800 break-words leading-relaxed">
                              {item.alamat}
                            </p>
                            <p className="font-mono text-gray-600">
                              RT/RW: {item.rt_rw}
                            </p>
                          </div>
                        </div>

                        {item.alasan_pergantian && (
                          <div className="flex items-start gap-2 rounded-lg bg-white border border-gray-200/80 px-3 py-2 text-xs text-gray-700">
                            <FileText className="h-3.5 w-3.5 mt-0.5 shrink-0 text-emerald-600" />
                            <p className="break-words leading-relaxed min-w-0">
                              <strong className="text-gray-900">
                                Alasan / Catatan:
                              </strong>{" "}
                              {item.alasan_pergantian}
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-gray-400">
                          <span className="break-words">
                            Diarsipkan oleh: {item.diarsipkan_oleh_snapshot}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            {formatUpdatedAt(item.diarsipkan_pada)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ── MODAL EDIT PROFIL BIDAN (§17.2, §18.1) ── */}
      <EditProfileModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        profile={profile}
        onSuccess={handleEditSuccess}
      />

      {/* ── MODAL PERGANTIAN BIDAN / SERAH TERIMA JABATAN ── */}
      <GantiBidanModal
        isOpen={isGantiModalOpen}
        onClose={() => setIsGantiModalOpen(false)}
        currentProfile={profile}
        latestTanggalSelesai={riwayatList[0]?.tanggal_selesai ?? null}
        onSuccess={handleGantiSuccess}
      />
    </div>
  );
}
