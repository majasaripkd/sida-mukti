"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Plus,
  Search,
  UserX,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Eye,
  Settings2,
  Pencil,
  UserRound,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { OP_REVEAL_DELAY, cardStaggerStyle, revealStyle } from "@/components/ui/stagger";
import { TambahKaderModal } from "./tambah-kader-modal";
import { LihatKaderModal } from "./lihat-kader-modal";
import { EditKaderModal } from "./edit-kader-modal";
import { KaderPosyanduShowcase } from "@/components/landing/organogram-chart";
import { isSafeAvatarSrc } from "@/lib/security";
import { reorderKaderAction } from "@/server/actions";
import type { KaderWithDerived } from "@/server/kader";
import {
  flattenKategoriRwGroups,
  partitionAndGroupKaderByKategoriAndRw,
  type KaderKategoriRwGroups,
  type KategoriKader,
} from "@/lib/validations/kader";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";
import { cn } from "@/lib/utils";

interface DataKaderTabProps {
  initialKaderList: KaderWithDerived[];
  /** Tampilkan MenuHeaderCard terintegrasi dengan badge dan tombol aksi (default: true). */
  showMenuHeader?: boolean;
}

const FILTER_REORDER_BLOCKED_TOOLTIP =
  "Kosongkan pencarian dan pilih filter 'Semua' untuk mengubah urutan";

function sortKaderList(list: KaderWithDerived[]): KaderWithDerived[] {
  return [...list].sort((a, b) => a.urutan_tampil - b.urutan_tampil || a.id - b.id);
}

/**
 * Pembagian kolom kartu kader bergaya PKD dalam grid 6 kolom agar tampilan simetris dan proporsional.
 */
function getKaderCardColSpan(totalCount: number, index: number): string {
  if (totalCount === 1) {
    return "col-span-1 sm:col-span-6 lg:col-span-6 max-w-md";
  }
  if (totalCount === 2) {
    return "col-span-1 sm:col-span-3 lg:col-span-3";
  }
  if (totalCount === 3) {
    return index === 2
      ? "col-span-1 sm:col-span-6 lg:col-span-2"
      : "col-span-1 sm:col-span-3 lg:col-span-2";
  }
  if (totalCount === 4) {
    return "col-span-1 sm:col-span-3 lg:col-span-3";
  }
  if (totalCount === 5) {
    if (index < 3) {
      return index === 2
        ? "col-span-1 sm:col-span-6 lg:col-span-2"
        : "col-span-1 sm:col-span-3 lg:col-span-2";
    }
    return "col-span-1 sm:col-span-3 lg:col-span-3";
  }

  const remainder = totalCount % 3;
  if (remainder === 0) {
    return "col-span-1 sm:col-span-3 lg:col-span-2";
  }
  if (remainder === 2) {
    if (index >= totalCount - 2) {
      return "col-span-1 sm:col-span-3 lg:col-span-3";
    }
    return "col-span-1 sm:col-span-3 lg:col-span-2";
  }
  if (remainder === 1) {
    if (index >= totalCount - 4 && totalCount >= 4) {
      return "col-span-1 sm:col-span-3 lg:col-span-3";
    }
    return "col-span-1 sm:col-span-3 lg:col-span-2";
  }

  return "col-span-1 sm:col-span-3 lg:col-span-2";
}

function TooltipIconButton({
  tooltip,
  disabled = false,
  onClick,
  className,
  children,
  alignRight = true,
}: {
  tooltip: string;
  disabled?: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
  alignRight?: boolean;
}) {
  const [showTooltip, setShowTooltip] = useState(false);

  return (
    <div
      className="relative inline-flex"
      onMouseEnter={() => setShowTooltip(true)}
      onMouseLeave={() => setShowTooltip(false)}
    >
      <button
        type="button"
        disabled={disabled}
        aria-disabled={disabled}
        aria-label={tooltip}
        title={tooltip}
        onClick={(e) => {
          if (disabled) {
            e.preventDefault();
            return;
          }
          onClick();
        }}
        onFocus={() => setShowTooltip(true)}
        onBlur={() => setShowTooltip(false)}
        className={cn(
          "transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed",
          className,
        )}
      >
        {children}
      </button>

      {showTooltip && (
        <div
          role="tooltip"
          className={cn(
            "absolute bottom-full z-50 mb-1.5 pointer-events-none",
            alignRight ? "right-0" : "left-1/2 -translate-x-1/2",
          )}
        >
          <div className="relative w-max max-w-[200px] whitespace-normal text-center leading-tight break-words rounded-md bg-gray-800 px-2.5 py-1 text-[11px] font-medium text-white shadow-lg">
            {tooltip}
            <span
              className={cn(
                "absolute top-full border-4 border-transparent border-t-gray-800",
                alignRight ? "right-2.5" : "left-1/2 -translate-x-1/2",
              )}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function DataKaderTab({
  initialKaderList,
  showMenuHeader = true,
}: DataKaderTabProps) {
  const [kaderList, setKaderList] = useState<KaderWithDerived[]>(() =>
    sortKaderList(initialKaderList),
  );
  const [activeKategori, setActiveKategori] = useState<KategoriKader>("Kader K2");
  const [viewMode, setViewMode] = useState<"builder" | "preview">("builder");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Semua" | "Aktif" | "Nonaktif">("Semua");

  const lastConfirmedListRef = useRef<KaderWithDerived[]>(sortKaderList(initialKaderList));
  const reorderSeqRef = useRef(0);
  const inFlightReorderCountRef = useRef(0);

  // Modal states
  const [isTambahOpen, setIsTambahOpen] = useState(false);
  const [viewingKader, setViewingKader] = useState<KaderWithDerived | null>(null);
  const [editingKader, setEditingKader] = useState<KaderWithDerived | null>(null);

  // Notification banner
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Sync with server revalidation when no reorder request is currently in flight
  useEffect(() => {
    if (inFlightReorderCountRef.current === 0) {
      const sorted = sortKaderList(initialKaderList);
      setKaderList(sorted);
      lastConfirmedListRef.current = sorted;
    }
  }, [initialKaderList]);

  // Debounce search query 350ms (_Global/03.md §6.2)
  useEffect(() => {
    if (!searchQuery.trim()) {
      setDebouncedQuery("");
      return;
    }
    const handler = setTimeout(() => {
      setDebouncedQuery(searchQuery.trim().toLowerCase());
    }, 350);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  // Auto-clear notification after 4 seconds
  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // Partisi kader ke Kader K2 & Kader K3 lalu kelompokkan per RW sesuai urutan tampil
  const partitionedGroups = useMemo(
    () => partitionAndGroupKaderByKategoriAndRw(kaderList),
    [kaderList],
  );

  const activeCategoryRwGroups =
    activeKategori === "Kader K2"
      ? partitionedGroups.k2Groups
      : partitionedGroups.k3Groups;

  const activeCategoryTotalKaders = useMemo(
    () => activeCategoryRwGroups.reduce((acc, g) => acc + g.items.length, 0),
    [activeCategoryRwGroups],
  );

  const isReorderBlocked =
    Boolean(searchQuery.trim()) ||
    Boolean(debouncedQuery) ||
    statusFilter !== "Semua";

  // Terapkan pencarian (prefix huruf awal nama) & filter status pada mode Form Builder
  const displayedRwGroups = useMemo(() => {
    if (!debouncedQuery && statusFilter === "Semua") {
      return activeCategoryRwGroups;
    }

    return activeCategoryRwGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((k) => {
          const matchStatus =
            statusFilter === "Semua" ? true : k.status_keaktifan_kader === statusFilter;
          if (!matchStatus) return false;
          if (!debouncedQuery) return true;
          return k.nama_kader.toLowerCase().startsWith(debouncedQuery);
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [activeCategoryRwGroups, debouncedQuery, statusFilter]);

  const filteredKaderCount = useMemo(
    () => displayedRwGroups.reduce((acc, g) => acc + g.items.length, 0),
    [displayedRwGroups],
  );

  // Data untuk Live Preview publik: hanya kader Aktif, mengikuti urutan kategori & RW dari Form Builder
  const previewActiveKaders = useMemo(
    () =>
      flattenKategoriRwGroups(partitionedGroups).filter(
        (k) => k.status_keaktifan_kader === "Aktif",
      ),
    [partitionedGroups],
  );

  // Handlers
  const handleTambahSuccess = (newKader: KaderWithDerived) => {
    setKaderList((prev) => {
      const next = sortKaderList([...prev.filter((k) => k.id !== newKader.id), newKader]);
      lastConfirmedListRef.current = next;
      return next;
    });
    setActiveKategori(newKader.kategori_kader);
  };

  const handleEditSuccess = (updatedKader: KaderWithDerived) => {
    setKaderList((prev) => {
      const next = sortKaderList(
        prev.map((k) => (k.id === updatedKader.id ? updatedKader : k)),
      );
      lastConfirmedListRef.current = next;
      return next;
    });
    setActiveKategori(updatedKader.kategori_kader);
  };

  const commitReorderedGroups = async (
    nextAllGroups: KaderKategoriRwGroups<KaderWithDerived>,
  ) => {
    const flattened = flattenKategoriRwGroups(nextAllGroups);
    const reindexed = flattened.map((k, idx) => ({
      ...k,
      urutan_tampil: idx + 1,
    }));

    setKaderList(reindexed);
    const seq = ++reorderSeqRef.current;
    inFlightReorderCountRef.current += 1;

    try {
      const res = await reorderKaderAction(reindexed.map((k) => k.id));
      if (res.success && res.data) {
        const sortedData = sortKaderList(res.data);
        lastConfirmedListRef.current = sortedData;
        if (seq === reorderSeqRef.current) {
          setKaderList(sortedData);
        }
      } else if (seq === reorderSeqRef.current) {
        setKaderList(lastConfirmedListRef.current);
        setNotification({
          type: "error",
          message: res.error || "Gagal menyimpan perubahan urutan kader ke database.",
        });
      }
    } catch (err) {
      if (seq === reorderSeqRef.current) {
        setKaderList(lastConfirmedListRef.current);
        setNotification({
          type: "error",
          message: getFriendlyErrorMessage(
            err,
            "Terjadi kesalahan saat menyimpan urutan kader.",
            "bidan/user/kader-reorder",
          ),
        });
      }
    } finally {
      inFlightReorderCountRef.current = Math.max(0, inFlightReorderCountRef.current - 1);
    }
  };

  const handleMoveRwGroup = async (groupIdx: number, direction: "up" | "down") => {
    if (isReorderBlocked) return;

    const currentGroups =
      activeKategori === "Kader K2"
        ? partitionedGroups.k2Groups
        : partitionedGroups.k3Groups;
    const targetIdx = direction === "up" ? groupIdx - 1 : groupIdx + 1;
    if (targetIdx < 0 || targetIdx >= currentGroups.length) return;

    const updatedCategoryGroups = [...currentGroups];
    const moved = updatedCategoryGroups[groupIdx]!;
    updatedCategoryGroups[groupIdx] = updatedCategoryGroups[targetIdx]!;
    updatedCategoryGroups[targetIdx] = moved;

    const nextAllGroups: KaderKategoriRwGroups<KaderWithDerived> =
      activeKategori === "Kader K2"
        ? { k2Groups: updatedCategoryGroups, k3Groups: partitionedGroups.k3Groups }
        : { k2Groups: partitionedGroups.k2Groups, k3Groups: updatedCategoryGroups };

    await commitReorderedGroups(nextAllGroups);
  };

  const handleMoveKaderInRw = async (
    groupIdx: number,
    memberIdx: number,
    direction: "up" | "down",
  ) => {
    if (isReorderBlocked) return;

    const currentGroups =
      activeKategori === "Kader K2"
        ? partitionedGroups.k2Groups
        : partitionedGroups.k3Groups;
    const group = currentGroups[groupIdx];
    if (!group) return;

    const targetIdx = direction === "up" ? memberIdx - 1 : memberIdx + 1;
    if (targetIdx < 0 || targetIdx >= group.items.length) return;

    const updatedItems = [...group.items];
    const moved = updatedItems[memberIdx]!;
    updatedItems[memberIdx] = updatedItems[targetIdx]!;
    updatedItems[targetIdx] = moved;

    const updatedCategoryGroups = currentGroups.map((g, idx) =>
      idx === groupIdx ? { ...g, items: updatedItems } : g,
    );

    const nextAllGroups: KaderKategoriRwGroups<KaderWithDerived> =
      activeKategori === "Kader K2"
        ? { k2Groups: updatedCategoryGroups, k3Groups: partitionedGroups.k3Groups }
        : { k2Groups: partitionedGroups.k2Groups, k3Groups: updatedCategoryGroups };

    await commitReorderedGroups(nextAllGroups);
  };

  const headerBadgeLabel = viewMode === "preview" ? "K2 & K3" : activeKategori;

  const kategoriBadge = (
    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 whitespace-nowrap">
      {headerBadgeLabel}
    </span>
  );

  const headerActions = (
    <>
      {/* View Mode Toggle */}
      <div
        role="group"
        aria-label="Mode tampilan data kader"
        className="flex w-full items-center p-1 bg-gray-100 rounded-xl sm:w-auto"
      >
        <button
          type="button"
          aria-pressed={viewMode === "builder"}
          onClick={() => setViewMode("builder")}
          className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
            viewMode === "builder"
              ? "bg-white text-gray-900 font-semibold shadow-sm"
              : "text-gray-500 hover:text-gray-900"
          }`}
        >
          <Settings2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Form Builder</span>
        </button>
        <button
          type="button"
          aria-pressed={viewMode === "preview"}
          onClick={() => setViewMode("preview")}
          className={`flex flex-1 sm:flex-none items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
            viewMode === "preview"
              ? "bg-white text-gray-900 font-semibold shadow-sm"
              : "text-gray-500 hover:text-gray-900"
          }`}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Live Preview</span>
        </button>
      </div>

      {/* Tombol Tambah Kader */}
      <Button
        id="btn-tambah-kader"
        type="button"
        variant="default"
        onClick={() => setIsTambahOpen(true)}
        className="text-xs h-9 w-full sm:w-auto px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm shrink-0 gap-1"
      >
        <Plus className="h-3.5 w-3.5 stroke-[2]" aria-hidden="true" />
        <span>Tambah Kader</span>
      </Button>
    </>
  );

  return (
    <div className="space-y-4">
      {/* ── HEADER TERINTEGRASI (MODE SUBMENU) ATAU BARIS KONTROL RINGKAS (MODE TAB DEFAULT) ── */}
      {showMenuHeader ? (
        <MenuHeaderCard
          icon={UsersRound}
          title="Data Kader"
          titleBadge={kategoriBadge}
          description="Kelola daftar, status keaktifan, dan urutan tampil kader posyandu."
          actions={headerActions}
          delayMs={OP_REVEAL_DELAY.banner}
          className="sm:flex-col sm:items-stretch sm:!gap-3 lg:flex-row lg:items-center lg:justify-between lg:!gap-4"
          actionsClassName="flex-col items-stretch sm:flex-row sm:items-center sm:w-full sm:!justify-start lg:w-auto lg:!justify-end"
        />
      ) : (
        <div
          style={revealStyle(OP_REVEAL_DELAY.banner)}
          className="op-reveal flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex flex-wrap items-center gap-2">
            {kategoriBadge}
          </div>
          <div className="flex w-full flex-col items-stretch gap-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center sm:justify-end">
            {headerActions}
          </div>
        </div>
      )}

      {/* ── NOTIFICATION BANNER ── */}
      {notification && (
        <div
          role={notification.type === "error" ? "alert" : "status"}
          className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl text-xs font-medium transition-all duration-300 ${
            notification.type === "success"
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

      {/* ── KONTROL TINGKAT 1: PEMILIHAN KATEGORI (Kader K2 vs Kader K3) ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal flex flex-col gap-2.5 p-3 sm:p-3.5 bg-white rounded-2xl border border-gray-100 shadow-sm"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-xs font-bold text-gray-700">Pilih Kategori:</span>
            <div className="flex items-center gap-1.5">
              {(["Kader K2", "Kader K3"] as const).map((kategori) => (
                <button
                  key={kategori}
                  type="button"
                  onClick={() => setActiveKategori(kategori)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${
                    activeKategori === kategori
                      ? "bg-emerald-600 text-white shadow-sm ring-2 ring-emerald-500/20"
                      : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                  }`}
                >
                  {kategori}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-500 font-medium">
              Total <strong className="text-gray-800">{activeCategoryRwGroups.length}</strong> kelompok RW,{" "}
              <strong className="text-gray-800">{activeCategoryTotalKaders}</strong> kader
            </span>
          </div>
        </div>

        {viewMode === "preview" && (
          <p className="text-[11px] text-emerald-700 border-t border-gray-100 pt-2">
            Live Preview menampilkan seluruh kader aktif dari K2 dan K3 secara bersamaan. Pilihan kategori di atas berlaku untuk mode Form Builder.
          </p>
        )}
      </div>

      {/* ── VIEW 1: FORM BUILDER MODE ── */}
      {viewMode === "builder" && (
        <div className="space-y-4">
          {/* Search & Status Filter Controls */}
          <div
            style={revealStyle(OP_REVEAL_DELAY.controls)}
            className="op-reveal space-y-2"
          >
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Bilah Pencarian */}
              <div className="relative flex-1">
                <Input
                  type="text"
                  placeholder="Cari berdasarkan Nama"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 text-xs md:text-xs placeholder:text-xs h-9 [&::-webkit-search-cancel-button]:hidden"
                />
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
              </div>

              {/* Choice Chips Filter Status Keaktifan */}
              <div className="flex items-center gap-1.5 p-1 bg-gray-100 rounded-xl shrink-0 self-start sm:self-auto">
                {(["Semua", "Aktif", "Nonaktif"] as const).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 ${
                      statusFilter === status
                        ? "bg-white text-gray-900 font-semibold shadow-sm"
                        : "text-gray-500 hover:text-gray-800"
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>

            <p className="text-xs text-gray-500">
              Menampilkan {filteredKaderCount} dari total {activeCategoryTotalKaders} kader pada{" "}
              {activeKategori}
            </p>
          </div>

          {/* Daftar Kelompok RW */}
          {displayedRwGroups.length === 0 ? (
            <div
              style={revealStyle(OP_REVEAL_DELAY.content)}
              className="op-reveal flex flex-col items-center justify-center p-12 bg-white rounded-2xl border border-dashed border-gray-200 text-center"
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-gray-50 text-gray-400 mb-3">
                <UserX className="h-6 w-6 stroke-[1.5]" />
              </div>
              <p className="text-sm font-semibold text-gray-800">
                Tidak ada data kader ditemukan
              </p>
              <p className="text-xs text-gray-400 mt-1 max-w-sm">
                {searchQuery || statusFilter !== "Semua"
                  ? `Tidak ada kader pada ${activeKategori} yang cocok dengan pencarian atau filter status.`
                  : `Belum ada kader yang terdaftar pada kategori ${activeKategori}. Klik 'Tambah Kader' untuk menambahkan kader baru.`}
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {displayedRwGroups.map((group, groupIdx) => {
                const isFirstGroup = groupIdx === 0;
                const isLastGroup = groupIdx === displayedRwGroups.length - 1;

                const groupUpTooltip = isReorderBlocked
                  ? FILTER_REORDER_BLOCKED_TOOLTIP
                  : isFirstGroup
                    ? "Kelompok RW sudah di urutan paling atas"
                    : "Geser kelompok RW ke atas";

                const groupDownTooltip = isReorderBlocked
                  ? FILTER_REORDER_BLOCKED_TOOLTIP
                  : isLastGroup
                    ? "Kelompok RW sudah di urutan paling bawah"
                    : "Geser kelompok RW ke bawah";

                return (
                  <div
                    key={`${activeKategori}-${group.rwKey}`}
                    data-rw-builder-group={group.rwLabel}
                    style={cardStaggerStyle(groupIdx, {
                      baseDelayMs: 20,
                      stepMs: 55,
                      maxDelayMs: 200,
                    })}
                    className="op-reveal bg-white rounded-2xl border border-gray-200/90 shadow-sm overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-emerald-200"
                  >
                    {/* Header Blok Kelompok RW (tanpa tombol hapus kelompok) */}
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-gray-50/80 border-b border-gray-200/70">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold">
                          {groupIdx + 1}
                        </span>
                        <div>
                          <h4 className="text-sm font-bold text-gray-900 leading-tight">
                            {group.rwLabel}
                          </h4>
                          <p className="text-[11px] text-gray-500">
                            {group.items.length} kader di kelompok ini
                          </p>
                        </div>
                      </div>

                      {/* Kontrol Geser Urutan Kelompok RW (↑ ↓) */}
                      <div className="flex items-center gap-1.5">
                        <TooltipIconButton
                          tooltip={groupUpTooltip}
                          disabled={isReorderBlocked || isFirstGroup}
                          onClick={() => void handleMoveRwGroup(groupIdx, "up")}
                          className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </TooltipIconButton>
                        <TooltipIconButton
                          tooltip={groupDownTooltip}
                          disabled={isReorderBlocked || isLastGroup}
                          onClick={() => void handleMoveRwGroup(groupIdx, "down")}
                          className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </TooltipIconButton>
                      </div>
                    </div>

                    {/* Grid Kartu Kader Dalam Kelompok RW (Gaya Horizontal PKD) */}
                    <div className="p-4">
                      <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                        {group.items.map((kader, mIdx) => {
                          const isFirstMember = mIdx === 0;
                          const isLastMember = mIdx === group.items.length - 1;
                          const isAktif = kader.status_keaktifan_kader === "Aktif";

                          const memberUpTooltip = isReorderBlocked
                            ? FILTER_REORDER_BLOCKED_TOOLTIP
                            : isFirstMember
                              ? "Sudah di urutan paling atas"
                              : "Urutan ke atas";

                          const memberDownTooltip = isReorderBlocked
                            ? FILTER_REORDER_BLOCKED_TOOLTIP
                            : isLastMember
                              ? "Sudah di urutan paling bawah"
                              : "Urutan ke bawah";

                          return (
                            <div
                              key={kader.id}
                              data-kader-card-id={kader.id}
                              className={getKaderCardColSpan(group.items.length, mIdx)}
                            >
                              <div className="relative flex items-center justify-between gap-3 p-3.5 rounded-xl border bg-white border-gray-200/80 hover:border-gray-300 shadow-sm transition-all h-[76px]">
                                {/* Kiri: Foto Profil Bulat */}
                                <div className="relative h-11 w-11 rounded-full overflow-hidden bg-gray-100 border border-gray-200 shrink-0 flex items-center justify-center">
                                  {isSafeAvatarSrc(kader.foto_profil) ? (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img
                                      src={kader.foto_profil.trim()}
                                      alt={kader.nama_kader}
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <div className="h-full w-full flex items-center justify-center bg-gray-50 text-gray-900">
                                      <UserRound className="h-6 w-6 text-gray-900 stroke-[1.5]" />
                                    </div>
                                  )}
                                </div>

                                {/* Tengah: Nama Kader + Titik Status Keaktifan + Keterangan Singkat RW */}
                                <div className="flex-1 min-w-0 pr-1">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    {isAktif ? (
                                      <span
                                        className="relative flex h-2 w-2 shrink-0"
                                        title="Status: Aktif"
                                        aria-label="Status: Aktif"
                                      >
                                        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                                        <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                                      </span>
                                    ) : (
                                      <span
                                        className="inline-flex h-2 w-2 rounded-full bg-gray-400 shrink-0"
                                        title="Status: Nonaktif"
                                        aria-label="Status: Nonaktif"
                                      />
                                    )}
                                    <h5
                                      className="text-xs font-bold text-gray-900 truncate leading-snug"
                                      title={kader.nama_kader}
                                    >
                                      {kader.nama_kader}
                                    </h5>
                                  </div>
                                  <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                                    <p className="text-[11px] font-semibold text-emerald-700 truncate leading-tight">
                                      {group.rwLabel}
                                    </p>
                                  </div>
                                </div>

                                {/* Kanan: Kontrol Urutan (↑ ↓) dan Tombol Aksi (Lihat & Edit) */}
                                <div className="flex flex-col items-center gap-1 shrink-0">
                                  <div className="flex items-center gap-0.5">
                                    <TooltipIconButton
                                      tooltip={memberUpTooltip}
                                      disabled={isReorderBlocked || isFirstMember}
                                      onClick={() =>
                                        void handleMoveKaderInRw(groupIdx, mIdx, "up")
                                      }
                                      className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                                    >
                                      <ArrowUp className="h-3 w-3" />
                                    </TooltipIconButton>
                                    <TooltipIconButton
                                      tooltip={memberDownTooltip}
                                      disabled={isReorderBlocked || isLastMember}
                                      onClick={() =>
                                        void handleMoveKaderInRw(groupIdx, mIdx, "down")
                                      }
                                      className="p-1 rounded text-gray-400 hover:text-gray-700 hover:bg-gray-100"
                                    >
                                      <ArrowDown className="h-3 w-3" />
                                    </TooltipIconButton>
                                  </div>
                                  <div className="flex items-center gap-0.5">
                                    <TooltipIconButton
                                      tooltip="Lihat Detail"
                                      onClick={() => setViewingKader(kader)}
                                      className="p-1 rounded text-gray-500 hover:text-emerald-600 hover:bg-emerald-50"
                                    >
                                      <Eye className="h-3 w-3" />
                                    </TooltipIconButton>
                                    <TooltipIconButton
                                      tooltip="Edit Data"
                                      onClick={() => setEditingKader(kader)}
                                      className="p-1 rounded text-gray-500 hover:text-emerald-600 hover:bg-emerald-50"
                                    >
                                      <Pencil className="h-3 w-3" />
                                    </TooltipIconButton>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── VIEW 2: LIVE PREVIEW MODE (Pratinjau Langsung Publik) ── */}
      {viewMode === "preview" && (
        <div
          style={revealStyle(20)}
          className="op-reveal p-6 bg-gradient-to-br from-emerald-50/30 via-white to-green-50/20 rounded-2xl border border-emerald-100 shadow-sm space-y-8"
        >
          <div className="text-center max-w-xl mx-auto">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wider mb-2">
              Pratinjau Langsung Publik
            </span>
            <h4 className="text-xl font-extrabold text-gray-900">
              Susunan Kader Posyandu (K2 &amp; K3)
            </h4>
            <p className="text-xs text-gray-500 mt-1">
              Tampilan kelompok Kader K2 dan Kader K3 berdasarkan baris RW sebagaimana tampil pada Landing Page.
            </p>
          </div>

          <KaderPosyanduShowcase kaderList={previewActiveKaders} />
        </div>
      )}

      {/* ── POP-UP TAMBAH KADER (§2.2) ── */}
      <TambahKaderModal
        isOpen={isTambahOpen}
        onClose={() => setIsTambahOpen(false)}
        onSuccess={handleTambahSuccess}
      />

      {/* ── POP-UP LIHAT DATA KADER (§17.1) ── */}
      <LihatKaderModal
        isOpen={viewingKader !== null}
        onClose={() => setViewingKader(null)}
        kader={viewingKader}
      />

      {/* ── POP-UP EDIT DATA KADER (§17.2) ── */}
      <EditKaderModal
        isOpen={editingKader !== null}
        onClose={() => setEditingKader(null)}
        kader={editingKader}
        onSuccess={handleEditSuccess}
      />
    </div>
  );
}
