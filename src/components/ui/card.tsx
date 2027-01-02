"use client";

import React from "react";
import { cn, formatJenisKelamin } from "@/lib/utils";
import { UserRound } from "lucide-react";
import { CardActions, CardActionConfig } from "./card-actions";
import { NikSementaraBadge } from "./nik-sementara-badge";
import { cardStaggerStyle } from "./stagger";
import { isSafeAvatarSrc } from "@/lib/security";

// ─── Types ──────────────────────────────────────────────────────────────────

/** Tipe entitas untuk menentukan avatar (§15.1) */
export type CardEntityType = "warga" | "bidan" | "kader";

/** Jenis kelamin dinamis untuk warga (§15.1) */
export type JenisKelamin = "Laki-laki" | "Perempuan" | string | null | undefined;

/**
 * Konfigurasi satu field yang tampil di kartu depan.
 * Maksimal 5 field utama (§14.1).
 */
export interface CardFieldConfig {
  key: string;
  label: string;
  value: string | number | boolean | null | undefined;
  /**
   * Slot khusus untuk field bawaan yang memiliki aturan posisi.
   * - "id"           → pojok kiri atas (§14.1.1)
   * - "nama"         → tengah atas, bersebelahan id, bold (§14.1.2)
   * - "nik"          → field ketiga (§14.1.3)
   * - "jenis_kelamin"→ field keempat, khusus master_warga (§14.1.4)
   * - "rt_rw"        → field kelima (§14.1.5)
   * - "status"       → indikator titik status keaktifan di samping nama
   * - undefined      → field override tambahan
   */
  slot?: "id" | "nama" | "nik" | "jenis_kelamin" | "rt_rw" | "status";
  /** Flag untuk menandai NIK Sementara (§21) */
  isNikSementara?: boolean;
}

export interface DataCardProps {
  /**
   * Daftar field yang ditampilkan di kartu depan.
   * Jika ada slot khusus (id, nama, nik, jenis_kelamin, rt_rw) mereka
   * otomatis diposisikan sesuai §14.1.
   * Override konfigurasi (§14.3) dilakukan dengan mengirim fields custom.
   */
  fields: CardFieldConfig[];

  /** Tipe entitas pemilik card untuk logika avatar (§15.1) */
  entityType?: CardEntityType;

  /** Tombol aksi yang dirender di pojok kanan bawah (§16.1) */
  actions?: CardActionConfig[];

  /** Tombol aksi opsional di pojok kiri bawah kartu (mis. pengurutan) */
  leftActions?: CardActionConfig[];

  /** URL foto profil jika tersedia (§2.3 Dokumen Spesifik) */
  avatarUrl?: string | null;

  className?: string;

  /** Callback saat card diklik (§6.1 Trigger Pemilihan) */
  onClick?: () => void;

  /** Callback spesifik saat nama atau area baris nama diklik (§6.1) */
  onNameClick?: () => void;

  /**
   * §18.7 Animated List — index urutan card dalam list.
   * Digunakan untuk stagger delay animasi masuk.
   */
  animationIndex?: number;

  /** Jeda awal sebelum kartu pertama muncul (ms) */
  animationBaseDelay?: number;

  /** Ukuran batch per halaman untuk pembatasan jeda infinite scroll */
  animationBatchSize?: number;

  /** Style inline opsional untuk kartu */
  style?: React.CSSProperties;

  /** Flag penanda warga telah didaftarkan ke antrean */
  isRegistered?: boolean;

  /** Status keaktifan (misal: "Aktif" | "Nonaktif" atau boolean) untuk indikator titik status */
  status?: string | boolean | number | null;

  /**
   * Menyeragamkan ukuran font teks kartu depan dengan ukuran teks nomor NIK pada visual mobile (10px)
   */
  uniformTextSize?: boolean;
}

// ─── Avatar Helper ───────────────────────────────────────────────────────────

function resolveAvatarGender(
  entityType: CardEntityType,
  fields: CardFieldConfig[]
): "laki-laki" | "perempuan" | null {
  if (entityType === "bidan" || entityType === "kader") return "perempuan";
  if (entityType === "warga") {
    const jkField = fields.find(
      (f) =>
        f.slot === "jenis_kelamin" ||
        f.key === "jenis_kelamin" ||
        f.label?.toLowerCase() === "jenis kelamin"
    );
    // §15.2: jika konfigurasi 5 field tidak menyertakan jenis_kelamin,
    // tidak perlu merender ikon wajah/avatar.
    if (!jkField || !jkField.value) return null;
    const jk = String(jkField.value).trim().toLowerCase();
    if (jk.startsWith("l") || jk.includes("laki") || jk === "pria" || jk === "male") return "laki-laki";
    if (jk.startsWith("p") || jk.includes("perempuan") || jk === "wanita" || jk === "female") return "perempuan";
    return "perempuan";
  }
  return null;
}

/**
 * Outline Icon Karakter/Wajah Warga Laki-laki
 */
export function MaleAvatarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("stroke-[1.5] mx-auto block shrink-0", className)}
      aria-hidden="true"
    >
      {/* Rambut pria: belah samping rapi */}
      <path d="M6.5 10c0-3.5 2.5-6 5.5-6 3.5 0 5.5 2.5 5.5 6" />
      <path d="M6.5 9c2.5-1.5 5-1.5 7.5 0 1.2.7 2.3.5 3.5-.5" />
      {/* Garis rahang & dagu */}
      <path d="M7 10v2a5 5 0 0 0 10 0v-2" />
      {/* Telinga */}
      <path d="M7 10.5H6a1 1 0 0 0 0 2h1" />
      <path d="M17 10.5h1a1 1 0 0 1 0 2h-1" />
      {/* Leher & Bahu */}
      <path d="M10 16.5v1.2a2 2 0 0 0 4 0v-1.2" />
      <path d="M4.5 21c1-2.2 3.5-3.5 7.5-3.5s6.5 1.3 7.5 3.5" />
    </svg>
  );
}

/**
 * Outline Icon Karakter/Wajah Warga Perempuan
 */
export function FemaleAvatarIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("stroke-[1.5] mx-auto block shrink-0", className)}
      aria-hidden="true"
    >
      {/* Rambut atas & poni wanita terurai membingkai wajah */}
      <path d="M5.5 12.5C5.5 7.5 8 4 12 4s6.5 3.5 6.5 8.5" />
      <path d="M6.5 9.5c2-1.5 3.8-1.5 5.5.2 1.7-1.7 3.5-1.7 5.5-.2" />
      {/* Kontur wajah lembut */}
      <path d="M7.5 10v2a4.5 4.5 0 0 0 9 0v-2" />
      {/* Helaian rambut samping terurai melewati telinga/pipi */}
      <path d="M5.5 12.5c0 3 1 5.5 2.5 6.5" />
      <path d="M18.5 12.5c0 3-1 5.5-2.5 6.5" />
      {/* Bahu wanita */}
      <path d="M5 21a7 7 0 0 1 14 0" />
    </svg>
  );
}

export function AvatarIcon({
  gender,
  className,
}: {
  gender: "laki-laki" | "perempuan";
  className?: string;
}) {
  return gender === "perempuan" ? (
    <FemaleAvatarIcon className={cn("text-pink-500", className)} />
  ) : (
    <MaleAvatarIcon className={cn("text-blue-500", className)} />
  );
}

// ─── Gender Symbol ────────────────────────────────────────────────────────────

function GenderSymbol({
  gender,
  className,
}: {
  gender: "laki-laki" | "perempuan";
  className?: string;
}) {
  return gender === "perempuan" ? (
    <span
      className={cn(
        "text-pink-500 text-xs sm:text-sm font-bold leading-none select-none inline-flex items-center",
        className
      )}
      aria-label="Perempuan"
    >
      ♀
    </span>
  ) : (
    <span
      className={cn(
        "text-blue-500 text-xs sm:text-sm font-bold leading-none select-none inline-flex items-center",
        className
      )}
      aria-label="Laki-laki"
    >
      ♂
    </span>
  );
}

// ─── Field Slot Extraction ────────────────────────────────────────────────────

function getSlot(
  fields: CardFieldConfig[],
  slot: CardFieldConfig["slot"]
): CardFieldConfig | undefined {
  return fields.find((f) => f.slot === slot);
}

function formatValue(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined || value === "") return "-";
  return String(value);
}

/** Fields yang tidak memiliki slot khusus (override / tambahan) */
function getExtraFields(fields: CardFieldConfig[]): CardFieldConfig[] {
  const knownSlots = ["id", "nama", "nik", "jenis_kelamin", "rt_rw", "status"];
  return fields.filter(
    (f) =>
      (!f.slot || !knownSlots.includes(f.slot)) &&
      f.key !== "status" &&
      f.key !== "status_keaktifan_kader" &&
      f.label?.toLowerCase() !== "status"
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

/**
 * DataCard — §13, §14, §15, §16, §17, §18.7
 *
 * Kartu depan data dengan:
 * - Maks 5 field utama (§14.1)
 * - Avatar adaptif entitas dan jenis kelamin (§15)
 * - Tombol aksi dinamis di pojok kanan bawah (§16)
 * - §18.4 ease-in-out pada seluruh transisi interaktif
 * - §18.7 Animated List: entrance animasi (slide+fade) dengan stagger
 * - §18.7 Magic Bento: glow hijau daun segar saat hover
 * - Responsive: Desktop (4 kolom), Tablet/Mobile (2 kolom) diatur CardGrid (§13.2)
 */
export function DataCard({
  fields,
  entityType = "warga",
  actions = [],
  leftActions = [],
  avatarUrl,
  className,
  onClick,
  onNameClick,
  animationIndex = 0,
  animationBaseDelay = 0,
  animationBatchSize = 16,
  style,
  isRegistered = false,
  status,
  uniformTextSize = false,
}: DataCardProps) {
  // ID disembunyikan dari tampilan kartu depan
  const namaField = getSlot(fields, "nama");
  const nikField = getSlot(fields, "nik");
  const jkField = getSlot(fields, "jenis_kelamin");
  const rtRwField = getSlot(fields, "rt_rw");
  const extraFields = getExtraFields(fields);

  // Status keaktifan
  const rawStatus =
    status ??
    fields.find(
      (f) =>
        f.slot === "status" ||
        f.key === "status" ||
        f.key === "status_keaktifan_kader" ||
        f.label?.toLowerCase() === "status"
    )?.value;

  const hasStatus = rawStatus !== undefined && rawStatus !== null && rawStatus !== "";
  const isActive =
    hasStatus &&
    (rawStatus === true ||
      rawStatus === 1 ||
      String(rawStatus).trim().toLowerCase() === "aktif" ||
      String(rawStatus).trim().toLowerCase() === "active" ||
      String(rawStatus).trim().toLowerCase() === "true" ||
      String(rawStatus).trim() === "1");

  const avatarGender = resolveAvatarGender(entityType, fields);

  // Semua field yang akan tampil di area body bawah header (NIK, JK, RT/RW + extra)
  const bodyFields: CardFieldConfig[] = [
    ...(nikField ? [nikField] : []),
    ...(jkField ? [jkField] : []),
    ...(rtRwField ? [rtRwField] : []),
    ...extraFields,
  ];

  const isClickable = Boolean(onClick || onNameClick);

  return (
    <div
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onClick();
            }
          }
          : undefined
      }
      style={{
        ...cardStaggerStyle(animationIndex, {
          baseDelayMs: animationBaseDelay,
          batchSize: animationBatchSize,
        }),
        ...style,
      }}
      className={cn(
        // §18.7 Animated List entrance: slide-up + fade-in seragam (backwards agar hover transform bebas)
        "op-reveal",
        // Base card style
        "group relative flex flex-col rounded-2xl bg-white",
        "border border-gray-100/80 shadow-sm",
        isClickable && "cursor-pointer select-none",
        // §18.4 ease-in-out on hover/focus/active/disabled, 300ms (visual + opacity selaras)
        "transition-[box-shadow,transform,border-color,background-color,opacity] duration-300 ease-in-out",
        // §18.7 Magic Bento hover — glow hijau daun segar
        "hover:shadow-[0_0_0_2px_rgba(34,197,94,0.30),0_8px_32px_rgba(34,197,94,0.15)]",
        "hover:-translate-y-1 hover:z-10",
        // Magic bento subtle green tint on hover
        "hover:border-green-200/60",
        className
      )}
    >
      {/* ── HEADER SECTION ────────────────────────────────────────────── */}
      <div
        className={cn(
          "relative flex items-center gap-2.5 sm:gap-3 px-2.5 sm:px-4 border-b border-gray-100",
          isRegistered
            ? "pt-3.5 pb-2.5 sm:pt-4 sm:pb-3 min-h-[68px] sm:min-h-[72px]"
            : "py-2.5 sm:py-3 min-h-[64px] sm:min-h-[68px]"
        )}
      >
        {/* Avatar Profil (§15.1, §15.3 — center secara horizontal & vertikal) */}
        {avatarGender && (
          <div className="flex items-center justify-center shrink-0">
            <div
              className={cn(
                "flex h-8 w-8 sm:h-10 sm:w-10 items-center justify-center rounded-full bg-gray-50 border border-gray-200 overflow-hidden shrink-0",
                entityType === "kader" || entityType === "bidan"
                  ? "text-gray-900"
                  : avatarGender === "perempuan"
                    ? "text-pink-500"
                    : "text-blue-500"
              )}
            >
              {isSafeAvatarSrc(avatarUrl) ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={avatarUrl.trim()}
                  alt="Foto Profil"
                  className="h-full w-full object-cover"
                />
              ) : entityType === "kader" || entityType === "bidan" ? (
                <UserRound className="h-5 w-5 sm:h-6 sm:w-6 text-gray-900 stroke-[1.5]" />
              ) : (
                <AvatarIcon gender={avatarGender} className="h-5 w-5 sm:h-6 sm:w-6" />
              )}
            </div>
          </div>
        )}

        {/* Nama — §14.1.2: tengah atas, bold, bersebelahan dengan ID/Avatar */}
        <div
          className={cn(
            "flex-1 min-w-0 flex items-center gap-1.5 sm:gap-2 min-h-[38px] sm:min-h-[40px]",
            isRegistered && "pt-1.5 sm:pt-2",
            onNameClick && "cursor-pointer"
          )}
          onClick={
            onNameClick
              ? (e) => {
                e.stopPropagation();
                onNameClick();
              }
              : undefined
          }
        >
          {/* Indikator Titik Status (di sebelah kiri nama, di antara foto profil dan teks nama) */}
          {hasStatus && (
            <div className="flex items-center justify-center shrink-0" aria-hidden="true">
              {isActive ? (
                <span
                  className="relative flex h-2 w-2 sm:h-2.5 sm:w-2.5 shrink-0"
                  title="Status: Aktif"
                >
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-emerald-500 animate-pulse" />
                </span>
              ) : (
                <span
                  className="inline-flex h-2 w-2 sm:h-2.5 sm:w-2.5 rounded-full bg-gray-400 shrink-0"
                  title="Status: Nonaktif"
                />
              )}
            </div>
          )}

          {namaField && (
            <p
              title={formatValue(namaField.value)}
              className={cn(
                "text-xs sm:text-[13px] font-bold text-gray-900 leading-snug line-clamp-3 break-words transition-colors duration-200",
                (onNameClick || onClick) && "group-hover:text-green-600"
              )}
            >
              {formatValue(namaField.value)}
            </p>
          )}
        </div>

        {/* Badge Telah Didaftarkan di pojok kanan atas kartu */}
        {isRegistered && (
          <span className="absolute top-1.5 right-2 sm:top-1.5 sm:right-2.5 inline-flex items-center px-1.5 py-0.5 rounded-full text-[7.5px] sm:text-[8px] font-semibold bg-green-600 text-white leading-none shadow-xs select-none pointer-events-none tracking-tight">
            Telah didaftarkan
          </span>
        )}
      </div>

      {/* ── BODY SECTION ─────────────────────────────────────────────── */}
      {bodyFields.length > 0 && (
        <div className="flex-1 flex flex-col px-2.5 py-2.5 sm:px-4 sm:py-3 gap-y-1.5">
          {bodyFields.map((field, i) => {
            if (field.slot === "nik") {
              return (
                <div
                  key={i}
                  className="flex items-start sm:items-center justify-between gap-1 sm:gap-1.5"
                >
                  <span
                    className={cn(
                      "text-gray-400 whitespace-nowrap shrink-0 pt-0.5 sm:pt-0",
                      uniformTextSize ? "text-[10px] sm:text-xs" : "text-[11px] sm:text-xs"
                    )}
                  >
                    {field.label}
                  </span>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-0.5 sm:gap-1 min-w-0">
                    {field.isNikSementara && (
                      <NikSementaraBadge className="text-[9px] px-1.5 py-0.5 leading-none shrink-0" />
                    )}
                    <div className="flex items-center gap-1 justify-end shrink-0">
                      {avatarGender && (
                        <span className="shrink-0 inline-flex items-center">
                          <GenderSymbol
                            gender={avatarGender}
                            className={field.isNikSementara ? "text-xs sm:text-xs" : undefined}
                          />
                        </span>
                      )}
                      <span
                        className={cn(
                          "font-medium text-gray-700 text-right whitespace-nowrap tracking-tight tabular-nums",
                          field.isNikSementara
                            ? "text-[10px] sm:text-[10.5px]"
                            : "text-[10px] sm:text-xs"
                        )}
                      >
                        {formatValue(field.value)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            }

            const isJenisKelaminField =
              field.slot === "jenis_kelamin" ||
              field.key === "jenis_kelamin" ||
              field.label?.trim().toLowerCase() === "jenis kelamin";

            return (
              <div
                key={i}
                className="flex items-center justify-between gap-1 sm:gap-1.5"
              >
                <span
                  className={cn(
                    "text-gray-400 whitespace-nowrap shrink-0",
                    uniformTextSize ? "text-[10px] sm:text-xs" : "text-[11px] sm:text-xs"
                  )}
                >
                  {field.label}
                </span>
                <div className="flex items-center gap-1 sm:gap-1.5 justify-end min-w-0">
                  <span
                    className={cn(
                      "font-medium text-gray-700 text-right truncate",
                      uniformTextSize ? "text-[10px] sm:text-xs" : "text-[11px] sm:text-xs"
                    )}
                  >
                    {isJenisKelaminField
                      ? formatJenisKelamin(field.value)
                      : formatValue(field.value)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── FOOTER — Action Buttons pojok kanan bawah — §16.1 ─────────── */}
      {(actions.length > 0 || leftActions.length > 0) && (
        <div
          className={cn(
            "mt-auto flex items-center px-2.5 pb-2.5 sm:px-4 sm:pb-3",
            leftActions.length > 0 ? "justify-between gap-2" : "justify-end",
            bodyFields.length === 0 && "pt-2.5 sm:pt-3"
          )}
        >
          {leftActions.length > 0 && (
            <CardActions actions={leftActions} tooltipAlign="left" />
          )}
          {actions.length > 0 && <CardActions actions={actions} />}
        </div>
      )}
    </div>
  );
}
