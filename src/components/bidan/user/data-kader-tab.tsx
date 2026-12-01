"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { Plus, Search, UserX, CheckCircle2, AlertCircle, ArrowUp, ArrowDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CardGrid } from "@/components/ui/card-grid";
import { DataCard, CardFieldConfig } from "@/components/ui/card";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { TambahKaderModal } from "./tambah-kader-modal";
import { LihatKaderModal } from "./lihat-kader-modal";
import { EditKaderModal } from "./edit-kader-modal";
import { reorderKaderAction } from "@/server/actions";
import type { KaderWithDerived } from "@/server/kader";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface DataKaderTabProps {
  initialKaderList: KaderWithDerived[];
}

function sortKaderList(list: KaderWithDerived[]): KaderWithDerived[] {
  return [...list].sort((a, b) => a.urutan_tampil - b.urutan_tampil || a.id - b.id);
}

export function DataKaderTab({ initialKaderList }: DataKaderTabProps) {
  const [kaderList, setKaderList] = useState<KaderWithDerived[]>(initialKaderList);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"Semua" | "Aktif" | "Nonaktif">("Semua");

  const lastConfirmedListRef = useRef<KaderWithDerived[]>(initialKaderList);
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
      setKaderList(initialKaderList);
      lastConfirmedListRef.current = initialKaderList;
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

  // Filtered list based on search and statusFilter
  const filteredKaderList = useMemo(() => {
    return kaderList.filter((k) => {
      const matchStatus =
        statusFilter === "Semua" ? true : k.status_keaktifan_kader === statusFilter;

      if (!matchStatus) return false;

      if (!debouncedQuery) return true;

      return k.nama_kader.toLowerCase().startsWith(debouncedQuery);
    });
  }, [kaderList, debouncedQuery, statusFilter]);

  const isReorderBlocked =
    Boolean(searchQuery.trim()) ||
    Boolean(debouncedQuery) ||
    statusFilter !== "Semua";

  // Handlers
  const handleTambahSuccess = (newKader: KaderWithDerived) => {
    setKaderList((prev) => {
      const next = sortKaderList([...prev.filter((k) => k.id !== newKader.id), newKader]);
      lastConfirmedListRef.current = next;
      return next;
    });
  };

  const handleEditSuccess = (updatedKader: KaderWithDerived) => {
    setKaderList((prev) => {
      const next = sortKaderList(
        prev.map((k) => (k.id === updatedKader.id ? updatedKader : k)),
      );
      lastConfirmedListRef.current = next;
      return next;
    });
  };

  const handleMoveKader = async (index: number, direction: "up" | "down") => {
    if (isReorderBlocked) return;

    const targetIdx = direction === "up" ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= kaderList.length) return;

    const updated = [...kaderList];
    const currentItem = updated[index]!;
    updated[index] = updated[targetIdx]!;
    updated[targetIdx] = currentItem;

    const reindexed = updated.map((k, idx) => ({
      ...k,
      urutan_tampil: idx + 1,
    }));

    setKaderList(reindexed);
    const seq = ++reorderSeqRef.current;
    inFlightReorderCountRef.current += 1;

    try {
      const res = await reorderKaderAction(reindexed.map((k) => k.id));
      if (seq !== reorderSeqRef.current) return;

      if (res.success && res.data) {
        lastConfirmedListRef.current = res.data;
        setKaderList(res.data);
      } else {
        setKaderList(lastConfirmedListRef.current);
        setNotification({
          type: "error",
          message: res.error || "Gagal menyimpan perubahan urutan kader ke database.",
        });
      }
    } catch (err) {
      if (seq !== reorderSeqRef.current) return;
      setKaderList(lastConfirmedListRef.current);
      setNotification({
        type: "error",
        message: getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat menyimpan urutan kader.",
          "bidan/user/kader-reorder",
        ),
      });
    } finally {
      inFlightReorderCountRef.current = Math.max(0, inFlightReorderCountRef.current - 1);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── NOTIFICATION BANNER ── */}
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

      {/* ── AREA PENGELOLAAN / HEADER TAB DATA KADER (§2.2) ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.banner)}
        className="op-reveal flex items-center justify-between gap-3"
      >
        <h3 className="text-base font-bold text-gray-900 leading-tight">
          Daftar Data Kader Posyandu
        </h3>

        {/* Tombol Tambah Kader — §2.2 */}
        <Button
          id="btn-tambah-kader"
          type="button"
          variant="default"
          onClick={() => setIsTambahOpen(true)}
          className="shrink-0"
        >
          <Plus className="h-4 w-4 stroke-[2]" />
          Tambah Kader
        </Button>
      </div>

      {/* ── SEARCH & FILTER CONTROLS ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal space-y-2"
      >
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Bilah Pencarian — Partial Search (§6.1, §6.2) */}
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
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 ${statusFilter === status
                  ? "bg-white text-gray-900 font-semibold shadow-xs"
                  : "text-gray-500 hover:text-gray-800"
                  }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        {/* Informasi Jumlah Data Kader */}
        <p className="text-xs text-gray-500">
          Menampilkan {filteredKaderList.length} dari total {kaderList.length} kader terdaftar
        </p>
      </div>

      {/* ── TAMPILAN DATA KADER: CARD VIEW (§2.3, _Global/03.md §13.2) ── */}
      {filteredKaderList.length === 0 ? (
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
            {searchQuery
              ? "Tidak ada kader yang cocok dengan kata kunci pencarian Anda."
              : "Belum ada data kader yang terdaftar. Klik 'Tambah Kader' untuk menambahkan kader baru."}
          </p>
        </div>
      ) : (
        /* CardGrid: 4 kolom horizontal pada Desktop, 2 kolom pada Tablet/Mobile (§13.2) */
        <CardGrid
          isLoading={false}
          hasMore={false}
          baseDelayMs={OP_REVEAL_DELAY.content}
          batchSize={16}
          onLoadMore={() => { }}
        >
          {filteredKaderList.map((kader, idx) => {
            // Tepat 5 field pada kartu depan (§2.3 Dokumen Spesifik):
            // 1. ID
            // 2. NIK
            // 3. Nama
            // 4. Foto Profil (ditampilkan via avatarUrl)
            const fields: CardFieldConfig[] = [
              { key: "id", label: "ID", value: kader.id, slot: "id" },
              { key: "nama", label: "Nama", value: kader.nama_kader, slot: "nama" },
            ];

            const filterTooltip = isReorderBlocked
              ? "Kosongkan pencarian dan pilih filter 'Semua' untuk mengubah urutan"
              : undefined;

            return (
              <DataCard
                key={kader.id}
                fields={fields}
                status={kader.status_keaktifan_kader}
                entityType="kader"
                avatarUrl={kader.foto_profil}
                leftActions={[
                  {
                    type: "move-up",
                    label: "Urutan ke atas",
                    tooltip:
                      filterTooltip ??
                      (idx === 0 ? "Sudah di urutan paling atas" : "Urutan ke atas"),
                    icon: <ArrowUp className="h-3.5 w-3.5" />,
                    disabled: isReorderBlocked || idx === 0,
                    onClick: () => void handleMoveKader(idx, "up"),
                    className:
                      "h-7 w-7 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 hover:text-gray-800",
                  },
                  {
                    type: "move-down",
                    label: "Urutan ke bawah",
                    tooltip:
                      filterTooltip ??
                      (idx === filteredKaderList.length - 1
                        ? "Sudah di urutan paling bawah"
                        : "Urutan ke bawah"),
                    icon: <ArrowDown className="h-3.5 w-3.5" />,
                    disabled: isReorderBlocked || idx === filteredKaderList.length - 1,
                    onClick: () => void handleMoveKader(idx, "down"),
                    className:
                      "h-7 w-7 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 hover:text-gray-800",
                  },
                ]}
                actions={[
                  {
                    type: "lihat",
                    label: "Lihat Detail",
                    onClick: () => setViewingKader(kader),
                  },
                  {
                    type: "edit",
                    label: "Edit Data",
                    onClick: () => setEditingKader(kader),
                  },
                ]}
              />
            );
          })}
        </CardGrid>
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
