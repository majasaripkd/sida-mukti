"use client";

import React, { useState, useEffect } from "react";
import { getBidanProfileAction } from "@/server/actions";
import {
  UserRound,
  Pencil,
  Phone,
  MapPin,
  Calendar,
  CreditCard,
  Clock,
  ShieldCheck,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { EditProfileModal } from "./edit-profile-modal";
import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import type { BidanWithDerived } from "@/server/bidan-profile";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface ProfileTabProps {
  initialProfile: BidanWithDerived | null;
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
export function ProfileTab({ initialProfile }: ProfileTabProps) {
  const [profile, setProfile] = useState<BidanWithDerived | null>(initialProfile);
  const [isLoading, setIsLoading] = useState<boolean>(!initialProfile);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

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

          {/* ── TOMBOL AKSI EDIT PROFIL RESPONSIVE (§5.2) ──
              - Desktop: ditempatkan di pojok kanan bawah
              - Tablet & Mobile: membentang memenuhi lebar bawah kartu */}
          <div
            style={revealStyle(195)}
            className="op-reveal mt-6 pt-4 border-t border-gray-100 flex flex-col sm:flex-row sm:justify-end gap-2.5"
          >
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

      {/* ── MODAL EDIT PROFIL BIDAN (§17.2, §18.1) ── */}
      <EditProfileModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        profile={profile}
        onSuccess={handleEditSuccess}
      />
    </div>
  );
}
