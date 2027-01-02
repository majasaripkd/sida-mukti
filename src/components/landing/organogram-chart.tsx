"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { Users, HeartPulse, Building2, UserRound } from "lucide-react";
import type { KaderOrganogramItem } from "@/server/kader";
import type { KelompokOrganisasiGroup } from "@/server/struktur-organisasi";
import { partitionAndGroupKaderByKategoriAndRw } from "@/lib/validations/kader";
import { isSafeAvatarSrc } from "@/lib/security";

interface OrganogramChartProps {
  kaderList: KaderOrganogramItem[];
  pkdGroups?: KelompokOrganisasiGroup[];
  fkdGroups?: KelompokOrganisasiGroup[];
}

type TimTabType = "pkd" | "fkd" | "kader";

/**
 * Kartu Anggota Standar untuk PKD dan FKD
 * Konten: Foto Profil, Nama Lengkap, dan Jabatan (revisi.md A.2)
 */
function MemberCard({
  nama,
  jabatan,
  fotoProfil,
  className = "",
  compact = false,
  largeAvatar = false,
}: {
  nama: string;
  jabatan: string;
  fotoProfil?: string | null;
  className?: string;
  compact?: boolean;
  largeAvatar?: boolean;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const rawPhoto = fotoProfil?.trim();
  const hasValidPhotoUrl = Boolean(
    rawPhoto &&
    rawPhoto !== "" &&
    rawPhoto !== "null" &&
    rawPhoto !== "undefined" &&
    isSafeAvatarSrc(rawPhoto),
  );
  const hasPhoto = Boolean(hasValidPhotoUrl && !imageFailed);

  useEffect(() => {
    setImageFailed(false);
  }, [rawPhoto]);

  const handleImageRef = useCallback((node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (
      node &&
      node.complete &&
      (node.naturalWidth === 0 || node.naturalHeight === 0)
    ) {
      setImageFailed(true);
    }
  }, []);

  return (
    <div
      tabIndex={0}
      className={[
        "group relative flex flex-col items-center justify-between text-center",
        "rounded-2xl bg-white border border-gray-100/90 soft-shadow",
        "transform-gpu transition-[transform,border-color,box-shadow] duration-300 ease-out",
        "hover:-translate-y-1 hover:border-emerald-300/90 hover:shadow-[0_12px_28px_rgba(16,185,129,0.16)]",
        "active:scale-[0.98] active:duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 focus-visible:ring-offset-2",
        compact
          ? "p-3 sm:p-4 w-full max-w-[200px] sm:max-w-none sm:w-48"
          : "p-3.5 sm:p-5 w-full max-w-[220px] sm:max-w-none sm:w-60",
        "h-full mx-auto",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* 1. Foto Profil (Top-Center simetris) */}
      <div className="relative mb-2.5 sm:mb-3 flex items-center justify-center">
        <div
          className={[
            "shrink-0 aspect-square rounded-full p-1 bg-gradient-to-tr from-emerald-500/20 to-green-300/30",
            "ring-1 ring-emerald-200/50 shadow-xs flex items-center justify-center",
            "transition-[transform,box-shadow] duration-300 ease-out",
            "group-hover:scale-105 group-hover:ring-2 group-hover:ring-emerald-400/55 group-hover:shadow-[0_6px_16px_rgba(16,185,129,0.2)]",
            "group-focus-visible:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-emerald-400/55",
            largeAvatar
              ? compact
                ? "h-14 w-14 sm:h-20 sm:w-20"
                : "h-16 w-16 sm:h-24 sm:w-24"
              : compact
                ? "h-12 w-12 sm:h-14 sm:w-14"
                : "h-14 w-14 sm:h-16 sm:w-16",
          ].join(" ")}
        >
          {hasPhoto ? (
            <div className="h-full w-full rounded-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={handleImageRef}
                src={rawPhoto}
                alt={nama}
                onError={() => setImageFailed(true)}
                onLoad={(e) => {
                  if (
                    e.currentTarget.naturalWidth === 0 ||
                    e.currentTarget.naturalHeight === 0
                  ) {
                    setImageFailed(true);
                  }
                }}
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] group-focus-visible:scale-[1.04]"
              />
            </div>
          ) : (
            <div className="h-full w-full rounded-full bg-emerald-50/80 flex items-center justify-center text-gray-900 transition-colors duration-300 group-hover:bg-emerald-50 group-focus-visible:bg-emerald-50">
              <UserRound
                className={[
                  largeAvatar
                    ? compact
                      ? "h-6 w-6 sm:h-8 sm:w-8"
                      : "h-7 w-7 sm:h-9 sm:w-9 md:h-10 md:w-10"
                    : compact
                      ? "h-5 w-5 sm:h-6 sm:w-6"
                      : "h-6 w-6 sm:h-7 sm:w-7",
                  "text-gray-900 stroke-[1.5] transition-[transform,color] duration-300 ease-out",
                  "group-hover:scale-105 group-hover:text-emerald-700 group-focus-visible:scale-105 group-focus-visible:text-emerald-700",
                ].join(" ")}
              />
            </div>
          )}
        </div>
      </div>

      {/* 2. Nama Lengkap (Label NAMA dihilangkan sesuai permintaan) */}
      <div className="w-full mb-1.5 sm:mb-2">
        <h4 className="font-bold text-gray-900 text-[11px] sm:text-base leading-snug break-words line-clamp-2 transition-colors duration-200 group-hover:text-primary group-focus-visible:text-primary">
          {nama}
        </h4>
      </div>

      {/* 3. Jabatan */}
      <div className="w-full pt-1.5 sm:pt-2 border-t border-gray-100 flex items-center justify-center transition-colors duration-200 group-hover:border-emerald-100">
        <span className="inline-block px-2 py-0.5 sm:px-2.5 rounded-full text-[9px] sm:text-[11px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200/60 shadow-xs max-w-full truncate text-center transition-colors duration-200 group-hover:bg-emerald-100/90 group-hover:border-emerald-300/90 group-hover:text-emerald-900 group-focus-visible:bg-emerald-100/90 group-focus-visible:border-emerald-300/90 group-focus-visible:text-emerald-900">
          {jabatan}
        </span>
      </div>
    </div>
  );
}

/**
 * Kartu Khusus Kader Posyandu
 * Konten: Foto Profil, Nama Lengkap, dan keterangan singkat RW saja (tanpa jabatan dan status)
 */
function KaderPosyanduCard({
  nama,
  rwLabel,
  fotoProfil,
  className = "",
}: {
  nama: string;
  rwLabel: string;
  fotoProfil?: string | null;
  className?: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const rawPhoto = fotoProfil?.trim();
  const hasValidPhotoUrl = Boolean(
    rawPhoto &&
    rawPhoto !== "" &&
    rawPhoto !== "null" &&
    rawPhoto !== "undefined" &&
    isSafeAvatarSrc(rawPhoto),
  );
  const hasPhoto = Boolean(hasValidPhotoUrl && !imageFailed);

  useEffect(() => {
    setImageFailed(false);
  }, [rawPhoto]);

  const handleImageRef = useCallback((node: HTMLImageElement | null) => {
    imgRef.current = node;
    if (
      node &&
      node.complete &&
      (node.naturalWidth === 0 || node.naturalHeight === 0)
    ) {
      setImageFailed(true);
    }
  }, []);

  return (
    <div
      tabIndex={0}
      className={[
        "group relative flex flex-col items-center justify-start text-center",
        "p-4 sm:p-5 rounded-2xl bg-white border border-gray-100/90 soft-shadow",
        "transform-gpu transition-[transform,border-color,box-shadow] duration-300 ease-out",
        "hover:-translate-y-1 hover:border-emerald-300/90 hover:shadow-[0_12px_26px_rgba(16,185,129,0.14)]",
        "active:scale-[0.98] active:duration-150",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 focus-visible:ring-offset-2",
        "w-full h-full min-h-[168px]",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {/* 1. Foto Profil (Simetris di Tengah Atas) */}
      <div className="relative mb-3 flex items-center justify-center">
        <div
          className={[
            "shrink-0 aspect-square h-16 w-16 sm:h-20 sm:w-20 rounded-full p-1",
            "bg-gradient-to-tr from-emerald-500/20 to-green-300/30 ring-1 ring-emerald-200/50 shadow-xs flex items-center justify-center",
            "transition-[transform,box-shadow] duration-300 ease-out",
            "group-hover:scale-105 group-hover:ring-2 group-hover:ring-emerald-400/55 group-hover:shadow-[0_6px_16px_rgba(16,185,129,0.18)]",
            "group-focus-visible:scale-105 group-focus-visible:ring-2 group-focus-visible:ring-emerald-400/55",
          ].join(" ")}
        >
          {hasPhoto ? (
            <div className="h-full w-full rounded-full overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                ref={handleImageRef}
                src={rawPhoto}
                alt={nama}
                onError={() => setImageFailed(true)}
                onLoad={(e) => {
                  if (
                    e.currentTarget.naturalWidth === 0 ||
                    e.currentTarget.naturalHeight === 0
                  ) {
                    setImageFailed(true);
                  }
                }}
                className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.04] group-focus-visible:scale-[1.04]"
              />
            </div>
          ) : (
            <div className="h-full w-full rounded-full bg-emerald-50/80 flex items-center justify-center text-gray-900 transition-colors duration-300 group-hover:bg-emerald-50 group-focus-visible:bg-emerald-50">
              <UserRound className="h-7 w-7 sm:h-9 sm:w-9 text-gray-900 stroke-[1.5] transition-[transform,color] duration-300 ease-out group-hover:scale-105 group-hover:text-emerald-700 group-focus-visible:scale-105 group-focus-visible:text-emerald-700" />
            </div>
          )}
        </div>
      </div>

      {/* 2. Nama Lengkap & Keterangan RW Saja (Tanpa Jabatan / Tanpa Label Status) */}
      <div className="w-full flex flex-col items-center gap-1">
        <h4 className="font-bold text-gray-900 text-[11px] sm:text-sm leading-snug break-words line-clamp-2 transition-colors duration-200 group-hover:text-primary group-focus-visible:text-primary">
          {nama}
        </h4>
        <p className="inline-block px-2 py-0.5 rounded-full border border-transparent text-[10px] sm:text-xs font-semibold text-emerald-700 leading-tight transition-colors duration-200 group-hover:bg-emerald-50 group-hover:border-emerald-200/80 group-hover:text-emerald-800 group-focus-visible:bg-emerald-50 group-focus-visible:border-emerald-200/80 group-focus-visible:text-emerald-800">
          {rwLabel}
        </p>
      </div>
    </div>
  );
}

type KaderShowcaseItem = Pick<
  KaderOrganogramItem,
  "id" | "nama_kader" | "kategori_kader" | "rt_rw" | "foto_profil"
>;

function KaderRwBlock({
  rwLabel,
  items,
  enableScrollReveal,
}: {
  rwLabel: string;
  items: KaderShowcaseItem[];
  enableScrollReveal: boolean;
}) {
  return (
    <div data-kader-rw-group={rwLabel} className="w-full space-y-2.5">
      {/* Header Baris Kelompok RW */}
      <div
        className={[
          enableScrollReveal ? "scroll-reveal" : "",
          "flex items-center gap-2.5 px-1",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold bg-emerald-50/90 text-emerald-800 border border-emerald-200/80 shrink-0">
          {rwLabel}
        </span>
        <div className="h-px flex-1 bg-emerald-100/90" />
      </div>

      {/* Grid Card Responsif per RW:
          Desktop / Laptop: maksimal 5 kartu per baris (lg:grid-cols-5, otomatis turun ke baris berikutnya jika > 5)
          Tablet & Ponsel: konsisten 2 kartu per baris (grid-cols-2) */}
      <div className="w-full grid grid-cols-2 lg:grid-cols-5 gap-3.5 sm:gap-5 py-2 px-1">
        {items.map((kader, idx) => (
          <div
            key={kader.id}
            className={enableScrollReveal ? "scroll-reveal h-full" : "h-full"}
            style={
              enableScrollReveal
                ? { transitionDelay: `${Math.min(idx * 60, 240)}ms` }
                : undefined
            }
          >
            <KaderPosyanduCard
              nama={kader.nama_kader}
              rwLabel={rwLabel}
              fotoProfil={kader.foto_profil}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

function KaderCategoryBlock({
  label,
  rwGroups,
  enableScrollReveal,
}: {
  label: string;
  rwGroups: { rwKey: string; rwLabel: string; items: KaderShowcaseItem[] }[];
  enableScrollReveal: boolean;
}) {
  return (
    <div className="w-full flex flex-col items-center">
      {/* Label Pill Hijau di Tengah (sama dengan kelompok PKD) */}
      <div className="mb-4 sm:mb-5">
        <span
          className={[
            enableScrollReveal ? "scroll-reveal" : "",
            "inline-block px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-sm",
          ]
            .filter(Boolean)
            .join(" ")}
        >
          {label}
        </span>
      </div>

      {rwGroups.length === 0 ? (
        <div
          className={[
            enableScrollReveal ? "scroll-reveal" : "",
            "w-full max-w-md mx-auto text-center py-4 px-4 bg-emerald-50/40 rounded-2xl border border-dashed border-emerald-200/70 text-[11px] sm:text-xs text-gray-500",
          ]
            .filter(Boolean)
            .join(" ")}
          style={enableScrollReveal ? { transitionDelay: "80ms" } : undefined}
        >
          Belum ada kader aktif yang terdaftar pada kelompok ini.
        </div>
      ) : (
        <div className="w-full space-y-6 sm:space-y-7">
          {rwGroups.map((rwGroup) => (
            <KaderRwBlock
              key={`${label}-${rwGroup.rwKey}`}
              rwLabel={rwGroup.rwLabel}
              items={rwGroup.items}
              enableScrollReveal={enableScrollReveal}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Tampilan Publik Kader Posyandu (Kader K2 & Kader K3) yang dikelompokkan per RW.
 * Digunakan oleh Landing Page maupun Live Preview di menu User -> Data Kader.
 */
export function KaderPosyanduShowcase({
  kaderList,
  enableScrollReveal = false,
}: {
  kaderList: KaderShowcaseItem[];
  /** Jika true, aktifkan animasi gulir global .scroll-reveal. Default false agar Live Preview langsung terlihat 100%. */
  enableScrollReveal?: boolean;
}) {
  if ((kaderList?.length ?? 0) === 0) {
    return (
      <div
        className={[
          enableScrollReveal ? "scroll-reveal" : "",
          "text-center py-12 px-6 bg-white/60 rounded-2xl border border-dashed border-gray-200 max-w-lg mx-auto",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <Users className="h-10 w-10 text-emerald-400 mx-auto mb-2" />
        <h4 className="text-base font-bold text-gray-900 mb-1">
          Data Kader Belum Tersedia
        </h4>
        <p className="text-xs text-gray-500">
          Belum ada data kader aktif yang terdaftar dalam sistem.
        </p>
      </div>
    );
  }

  const { k2Groups, k3Groups } = partitionAndGroupKaderByKategoriAndRw(kaderList);
  const kaderCategories = [
    { label: "Kader K2", rwGroups: k2Groups },
    { label: "Kader K3", rwGroups: k3Groups },
  ];

  return (
    <div className="w-full space-y-8 sm:space-y-10">
      {kaderCategories.map((category) => (
        <KaderCategoryBlock
          key={category.label}
          label={category.label}
          rwGroups={category.rwGroups}
          enableScrollReveal={enableScrollReveal}
        />
      ))}
    </div>
  );
}

function PkdGroupSection({
  group,
  isLastGroup,
  nextGroupAnggotaCount,
}: {
  group: KelompokOrganisasiGroup;
  isLastGroup: boolean;
  nextGroupAnggotaCount: number;
}) {
  const anggotaList = group?.anggota ?? [];
  const isCompact = anggotaList.length > 3;

  return (
    <div className="w-full flex flex-col items-center">
      {/* Label Kelompok */}
      <div className="mb-2.5 sm:mb-3">
        <span className="scroll-reveal inline-block px-3.5 sm:px-4 py-1 sm:py-1.5 rounded-full text-[10.5px] sm:text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 shadow-xs">
          {group.kelompok_pokja}
        </span>
      </div>

      {/* Barisan Kartu Anggota */}
      {anggotaList.length === 0 ? (
        <div
          className="scroll-reveal w-full max-w-md mx-auto text-center py-4 px-4 bg-emerald-50/40 rounded-2xl border border-dashed border-emerald-200/70 text-[11px] sm:text-xs text-gray-500"
          style={{ transitionDelay: "80ms" }}
        >
          Belum ada anggota yang terdaftar pada seksi ini.
        </div>
      ) : (
        <div
          className={
            anggotaList.length === 1
              ? "w-full flex justify-center z-10 py-2 px-1"
              : "w-full grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-6 z-10 py-2 px-1"
          }
        >
          {anggotaList.map((member, mIdx) => (
            <div
              key={member.id}
              className={[
                "scroll-reveal h-full mx-auto w-full",
                isCompact
                  ? "max-w-[200px] sm:max-w-none sm:w-48"
                  : "max-w-[220px] sm:max-w-none sm:w-60",
              ].join(" ")}
              style={{ transitionDelay: `${Math.min(mIdx * 80, 240)}ms` }}
            >
              <MemberCard
                nama={member.nama_anggota}
                jabatan={member.jabatan}
                fotoProfil={member.foto_profil}
                compact={isCompact}
              />
            </div>
          ))}
        </div>
      )}

      {/* Garis Percabangan Pohon Klasik (Tree Connector Lines) Menuju Blok Berikutnya */}
      {!isLastGroup && (
        <div className="flex flex-col items-center my-3 sm:my-4 w-full">
          {/* Batang vertikal atas dari parent */}
          <div
            className="scroll-reveal w-0.5 h-6 bg-emerald-300"
            style={{ transitionDelay: "80ms" }}
          />

          {/* Garis horizontal percabangan jika grup anak memiliki lebih dari 1 anggota */}
          {nextGroupAnggotaCount > 1 && (
            <div
              className="scroll-reveal hidden md:block h-0.5 bg-emerald-300 rounded-full max-w-[calc(100vw-3rem)]"
              style={{
                width: `${Math.min(nextGroupAnggotaCount * 240, 850)}px`,
                transitionDelay: "120ms",
              }}
            />
          )}

          {/* Batang vertikal turun menuju anak */}
          <div
            className="scroll-reveal w-0.5 h-6 bg-emerald-300"
            style={{
              transitionDelay: nextGroupAnggotaCount > 1 ? "160ms" : "120ms",
            }}
          />
        </div>
      )}
    </div>
  );
}

function FkdGroupSection({
  group,
  groupIdx,
}: {
  group: KelompokOrganisasiGroup;
  groupIdx: number;
}) {
  const anggotaList = group?.anggota ?? [];
  const anggotaCount = anggotaList.length;
  const isCompact = anggotaCount > 4;

  return (
    <div className="p-4 sm:p-7 rounded-3xl bg-white/80 border border-gray-200/80 shadow-xs relative">
      {/* Header Kelompok Pokja */}
      <div className="scroll-reveal flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 sm:mb-4 border-b border-gray-100">
        <div className="flex items-center gap-2.5">
          <span className="flex h-6 w-6 sm:h-7 sm:w-7 items-center justify-center rounded-xl bg-emerald-600 text-white font-bold text-[11px] sm:text-xs shadow-xs shrink-0">
            {groupIdx + 1}
          </span>
          <h4 className="text-sm sm:text-lg font-bold text-gray-900">
            {group.kelompok_pokja}
          </h4>
        </div>
        <span className="self-start sm:self-auto text-[10.5px] sm:text-xs font-semibold text-gray-500 bg-gray-50 px-2.5 sm:px-3 py-0.5 sm:py-1 rounded-full border border-gray-100 shrink-0">
          {anggotaCount} Pengurus
        </span>
      </div>

      {/* Susunan Kartu Anggota Pokja */}
      {anggotaCount === 0 ? (
        <div
          className="scroll-reveal w-full text-center py-6 px-4 bg-gray-50/70 rounded-2xl border border-dashed border-gray-200 text-[11px] sm:text-xs text-gray-500"
          style={{ transitionDelay: "80ms" }}
        >
          Belum ada pengurus yang terdaftar pada seksi ini.
        </div>
      ) : (
        <div
          className={
            anggotaCount === 1
              ? "w-full flex justify-center py-2 px-1"
              : "w-full grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-center sm:justify-center sm:gap-6 py-2 px-1"
          }
        >
          {anggotaList.map((member, mIdx) => (
            <div
              key={member.id}
              className={[
                "scroll-reveal h-full mx-auto w-full",
                isCompact
                  ? "max-w-[200px] sm:max-w-none sm:w-48"
                  : "max-w-[220px] sm:max-w-none sm:w-60",
              ].join(" ")}
              style={{ transitionDelay: `${Math.min(mIdx * 80, 240)}ms` }}
            >
              <MemberCard
                nama={member.nama_anggota}
                jabatan={member.jabatan}
                fotoProfil={member.foto_profil}
                compact={isCompact}
                largeAvatar={true}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function OrganogramChart({
  kaderList,
  pkdGroups = [],
  fkdGroups = [],
}: OrganogramChartProps) {
  // Tab 1 (PKD) dijadikan tampilan utama (revisi.md A.2)
  const [activeTab, setActiveTab] = useState<TimTabType>("pkd");

  // Sliding pill indicator refs & state (SSR & jsdom safe)
  const tablistRef = useRef<HTMLDivElement | null>(null);
  const tabButtonRefs = useRef<Partial<Record<TimTabType, HTMLButtonElement | null>>>({});
  const hasMeasuredIndicatorRef = useRef(false);
  const [indicator, setIndicator] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    ready: boolean;
    animate: boolean;
  }>({
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    ready: false,
    animate: false,
  });

  // Tab definitions
  const tabs = [
    {
      id: "pkd" as TimTabType,
      label: "Poliklinik Kesehatan Desa (PKD)",
      shortLabel: "Struktur PKD",
      icon: HeartPulse,
      count: pkdGroups.reduce((acc, g) => acc + (g?.anggota?.length ?? 0), 0),
    },
    {
      id: "fkd" as TimTabType,
      label: "Forum Kesehatan Desa (FKD)",
      shortLabel: "Struktur FKD",
      icon: Building2,
      count: fkdGroups.reduce((acc, g) => acc + (g?.anggota?.length ?? 0), 0),
    },
    {
      id: "kader" as TimTabType,
      label: "Kader Posyandu",
      shortLabel: "Kader Posyandu",
      icon: Users,
      count: kaderList?.length ?? 0,
    },
  ];

  const handleSelectTab = (tabId: TimTabType) => {
    if (tabId === activeTab) return;
    setActiveTab(tabId);
  };

  const measureIndicator = useCallback(() => {
    const activeBtn = tabButtonRefs.current[activeTab];
    const container = tablistRef.current;
    if (!activeBtn || !container) return;

    const width = activeBtn.offsetWidth;
    const height = activeBtn.offsetHeight;
    // Fallback aman untuk jsdom atau kondisi sebelum layout siap
    if (width <= 0 || height <= 0) return;

    const left = activeBtn.offsetLeft;
    const top = activeBtn.offsetTop;
    const shouldAnimate = hasMeasuredIndicatorRef.current;
    hasMeasuredIndicatorRef.current = true;

    setIndicator((prev) => {
      if (
        prev.ready &&
        prev.left === left &&
        prev.top === top &&
        prev.width === width &&
        prev.height === height &&
        prev.animate === shouldAnimate
      ) {
        return prev;
      }
      return { left, top, width, height, ready: true, animate: shouldAnimate };
    });
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let isMounted = true;

    const safeMeasure = () => {
      if (!isMounted) return;
      measureIndicator();
    };

    safeMeasure();
    window.addEventListener("resize", safeMeasure, { passive: true });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(safeMeasure);
      if (tablistRef.current) {
        resizeObserver.observe(tablistRef.current);
      }
      for (const tabKey of ["pkd", "fkd", "kader"] as TimTabType[]) {
        const btn = tabButtonRefs.current[tabKey];
        if (btn) resizeObserver.observe(btn);
      }
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(safeMeasure).catch(() => undefined);
    }

    return () => {
      isMounted = false;
      window.removeEventListener("resize", safeMeasure);
      resizeObserver?.disconnect();
    };
  }, [measureIndicator]);

  return (
    <div className="w-full max-w-full overflow-x-clip">
      {/* ── HEADER SECTION TIM KESEHATAN DESA ── */}
      <div className="text-center mb-5 sm:mb-6">
        <span className="inline-flex items-center justify-center rounded-full bg-green-100 px-3 sm:px-3.5 py-1 text-[10px] sm:text-xs font-semibold uppercase tracking-widest text-primary mb-2">
          Struktur Pengurus
        </span>
        <h2 className="scroll-reveal text-3xl font-extrabold text-gray-900 tracking-tight md:text-4xl text-center">
          Tim Kesehatan Desa Majasari
        </h2>
      </div>

      {/* ── 3 TAB KONTEN NAVIGASI (revisi.md A.2) ── */}
      <div className="flex items-center justify-center mb-6 sm:mb-8">
        <div
          ref={tablistRef}
          role="tablist"
          aria-label="Kategori Tim Kesehatan Desa"
          className="relative flex flex-wrap items-center justify-center gap-1.5 sm:gap-2 p-1.5 bg-gray-100/90 rounded-2xl border border-gray-200/80 shadow-xs max-w-full"
        >
          {indicator.ready && (
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute left-0 top-0 z-0 rounded-xl bg-white shadow-sm ring-1 ring-emerald-400/30 ${
                indicator.animate ? "org-tab-indicator" : ""
              }`}
              style={{
                width: `${indicator.width}px`,
                height: `${indicator.height}px`,
                transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
              }}
            />
          )}

          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabButtonRefs.current[tab.id] = el;
                }}
                id={`org-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={`org-panel-${tab.id}`}
                onClick={() => handleSelectTab(tab.id)}
                className={[
                  "relative z-10 flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-sm font-bold whitespace-nowrap",
                  "transition-[color,background-color,transform] duration-200 ease-out",
                  "active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400/70 focus-visible:ring-offset-1",
                  isActive
                    ? indicator.ready
                      ? "bg-transparent text-emerald-800"
                      : "bg-white text-emerald-800 shadow-sm ring-1 ring-emerald-400/30"
                    : "text-gray-600 hover:text-gray-900 hover:bg-white/60",
                ].join(" ")}
              >
                <Icon
                  className={`h-3.5 w-3.5 sm:h-4 sm:w-4 shrink-0 transition-colors duration-200 ${
                    isActive ? "text-emerald-600" : "text-gray-400"
                  }`}
                />
                <span className="hidden sm:inline">{tab.label}</span>
                <span className="sm:hidden">{tab.shortLabel}</span>
                {tab.count > 0 && (
                  <span
                    className={`ml-1 px-1.5 py-0.2 rounded-full text-[9px] sm:text-[10px] font-bold transition-colors duration-200 ${
                      isActive
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-gray-200 text-gray-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* ── TAB CONTENT ── */}
      <div className="w-full max-w-full">
        {/* ══════════════════════════════════════════════════════════════════
            TAB 1: STRUKTUR POLIKLINIK KESEHATAN DESA (PKD)
            Format: Diagram Pohon Klasik (Organizational Tree)
            revisi.md A.2 Tab 1 (Tampilan Utama)
            ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "pkd" && (
          <div
            key="pkd"
            id="org-panel-pkd"
            role="tabpanel"
            aria-labelledby="org-tab-pkd"
          >
            {pkdGroups.length === 0 ? (
              <div className="scroll-reveal text-center py-12 px-6 bg-white/60 rounded-2xl border border-dashed border-gray-200 max-w-lg mx-auto">
                <HeartPulse className="h-10 w-10 text-emerald-400 mx-auto mb-2" />
                <h4 className="text-base font-bold text-gray-900 mb-1">
                  Struktur PKD Belum Ditetapkan
                </h4>
                <p className="text-xs text-gray-500">
                  Data struktur Poliklinik Kesehatan Desa akan segera ditampilkan.
                </p>
              </div>
            ) : (
              <div className="w-full flex flex-col items-center">
                {pkdGroups.map((group, groupIdx) => (
                  <PkdGroupSection
                    key={group.kelompok_pokja}
                    group={group}
                    isLastGroup={groupIdx === pkdGroups.length - 1}
                    nextGroupAnggotaCount={pkdGroups[groupIdx + 1]?.anggota?.length ?? 0}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 2: STRUKTUR FORUM KESEHATAN DESA (FKD)
            Format: Bagan Bertingkat Kelompok / Hibrida
            revisi.md A.2 Tab 2
            ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "fkd" && (
          <div
            key="fkd"
            id="org-panel-fkd"
            role="tabpanel"
            aria-labelledby="org-tab-fkd"
          >
            {fkdGroups.length === 0 ? (
              <div className="scroll-reveal text-center py-12 px-6 bg-white/60 rounded-2xl border border-dashed border-gray-200 max-w-lg mx-auto">
                <Building2 className="h-10 w-10 text-emerald-400 mx-auto mb-2" />
                <h4 className="text-base font-bold text-gray-900 mb-1">
                  Struktur FKD Belum Ditetapkan
                </h4>
                <p className="text-xs text-gray-500">
                  Data kepengurusan Forum Kesehatan Desa akan segera ditampilkan.
                </p>
              </div>
            ) : (
              <div className="w-full space-y-6 sm:space-y-8 py-1 px-1">
                {fkdGroups.map((group, gIdx) => (
                  <FkdGroupSection
                    key={group.kelompok_pokja}
                    group={group}
                    groupIdx={gIdx}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════════
            TAB 3: KADER POSYANDU
            Format: Terbagi atas kelompok Kader K2 & Kader K3, dikelompokkan per RW
            Grid Card Responsif: 5 per baris di Desktop, 2 di Ponsel/Tablet
            Konten kartu: Foto Profil, Nama Lengkap, dan Keterangan RW
            ══════════════════════════════════════════════════════════════════ */}
        {activeTab === "kader" && (
          <div
            key="kader"
            id="org-panel-kader"
            role="tabpanel"
            aria-labelledby="org-tab-kader"
          >
            <KaderPosyanduShowcase kaderList={kaderList} enableScrollReveal={true} />
          </div>
        )}
      </div>
    </div>
  );
}
