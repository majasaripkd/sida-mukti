"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Users,
  Plus,
  ArrowUp,
  ArrowDown,
  Trash2,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Eye,
  Settings2,
  Upload,
  X,
  UserRound,
  Network,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { isSafeAvatarSrc } from "@/lib/security";
import {
  OP_REVEAL_DELAY,
  cardStaggerStyle,
  revealStyle,
  skeletonStaggerStyle,
} from "@/components/ui/stagger";
import {
  getStrukturOrganisasiGroupedAction,
  saveStrukturOrganisasiBatchAction,
  uploadFotoStrukturAction,
  getBidanProfileAction,
} from "@/server/actions";
import type { KelompokOrganisasiGroup } from "@/server/struktur-organisasi";
import type { BidanWithDerived } from "@/server/bidan-profile";
import type { KategoriOrganisasi } from "@/lib/validations/struktur-organisasi";
import { getFriendlyErrorMessage } from "@/lib/fetch-client";

interface StrukturOrganisasiTabProps {
  initialPkdGroups?: KelompokOrganisasiGroup[];
  initialFkdGroups?: KelompokOrganisasiGroup[];
  bidanProfile?: BidanWithDerived | null;
  /** Tampilkan MenuHeaderCard terintegrasi dengan badge dan tombol aksi (default: true). */
  showMenuHeader?: boolean;
}

interface DraftMember {
  id?: number;
  tempId: string;
  nama_anggota: string;
  jabatan: string;
  is_bidan: boolean;
  urutan_tampil: number;
  foto_profil: string | null;
  nik: string | null;
  no_hp: string | null;
}

interface DraftGroup {
  tempId: string;
  kelompok_pokja: string;
  urutan_kelompok: number;
  anggota: DraftMember[];
}

/**
 * Helper untuk menentukan pembagian kolom kartu anggota dalam grid 6 kolom.
 * Mengeliminasi kekosongan janggal di sisi kanan saat jumlah anggota tidak kelipatan 3 (misal 5 anggota).
 */
function getMemberCardColSpan(totalCount: number, index: number): string {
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

  // Untuk jumlah anggota > 5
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

const EMPTY_STRUKTUR_GROUPS: KelompokOrganisasiGroup[] = [];

export function StrukturOrganisasiTab({
  initialPkdGroups = EMPTY_STRUKTUR_GROUPS,
  initialFkdGroups = EMPTY_STRUKTUR_GROUPS,
  bidanProfile: propBidanProfile,
  showMenuHeader = true,
}: StrukturOrganisasiTabProps) {
  const [activeKategori, setActiveKategori] = useState<KategoriOrganisasi>("PKD");
  const [viewMode, setViewMode] = useState<"builder" | "preview">("builder");

  // Groups state for both categories
  const [pkdGroups, setPkdGroups] = useState<DraftGroup[]>([]);
  const [fkdGroups, setFkdGroups] = useState<DraftGroup[]>([]);
  const [bidanProfile, setBidanProfile] = useState<BidanWithDerived | null>(propBidanProfile || null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const hasLoadedInitialRef = useRef(false);

  // Notification (Error only)
  const [notification, setNotification] = useState<{
    type: "error";
    message: string;
  } | null>(null);

  // Modal Member state
  const [isMemberModalOpen, setIsMemberModalOpen] = useState(false);
  const [editingGroupIdx, setEditingGroupIdx] = useState<number | null>(null);
  const [editingMemberIdx, setEditingMemberIdx] = useState<number | null>(null);
  const [memberActionFeedback, setMemberActionFeedback] = useState<{
    title: string;
    description?: string;
  } | null>(null);
  const [memberFormData, setMemberFormData] = useState<{
    is_bidan: boolean;
    nama_anggota: string;
    jabatan: string;
    nik: string;
    no_hp: string;
    foto_profil: string | null;
  }>({
    is_bidan: false,
    nama_anggota: "",
    jabatan: "",
    nik: "",
    no_hp: "",
    foto_profil: null,
  });

  // Modal Group (Tambah & Edit Nama Kelompok) state
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [editingGroupTargetIdx, setEditingGroupTargetIdx] = useState<number | null>(null);
  const [groupNameInput, setGroupNameInput] = useState("");
  const [groupModalError, setGroupModalError] = useState<string | null>(null);
  const [isSavingGroup, setIsSavingGroup] = useState(false);

  // Modal Delete Group state
  const [deletingGroupIdx, setDeletingGroupIdx] = useState<number | null>(null);
  const [deletingGroupName, setDeletingGroupName] = useState<string | null>(null);
  const [isDeletingGroup, setIsDeletingGroup] = useState(false);

  // Modal Delete Member state
  const [deletingMember, setDeletingMember] = useState<{
    groupIdx: number;
    memberIdx: number;
    nama: string;
  } | null>(null);
  const [isDeletingMember, setIsDeletingMember] = useState(false);
  const [isSavingMember, setIsSavingMember] = useState(false);

  // Convert server groups to draft state
  const convertToDraft = (serverGroups: KelompokOrganisasiGroup[]): DraftGroup[] => {
    return serverGroups.map((g, gIdx) => ({
      tempId: `grp-${g.kelompok_pokja}-${g.urutan_kelompok || gIdx + 1}`,
      kelompok_pokja: g.kelompok_pokja,
      urutan_kelompok: g.urutan_kelompok || gIdx + 1,
      anggota: g.anggota.map((m, mIdx) => ({
        id: m.id,
        tempId: m.id ? `mbr-${m.id}` : `mbr-${mIdx}-${m.nama_anggota}`,
        nama_anggota: m.nama_anggota,
        jabatan: m.jabatan,
        is_bidan: m.is_bidan,
        urutan_tampil: m.urutan_tampil || mIdx + 1,
        foto_profil: m.foto_profil,
        nik: m.nik,
        no_hp: m.no_hp,
      })),
    }));
  };

  // Initial load (dijaga hasLoadedInitialRef agar re-render parent dari revalidatePath tidak menimpa state lokal)
  useEffect(() => {
    if (hasLoadedInitialRef.current) return;
    let isCancelled = false;

    async function loadData() {
      try {
        const [pkdResult, fkdResult, profileResult] = await Promise.all([
          initialPkdGroups.length > 0
            ? Promise.resolve({ success: true, data: initialPkdGroups })
            : getStrukturOrganisasiGroupedAction("PKD"),
          initialFkdGroups.length > 0
            ? Promise.resolve({ success: true, data: initialFkdGroups })
            : getStrukturOrganisasiGroupedAction("FKD"),
          propBidanProfile
            ? Promise.resolve({ success: true, data: propBidanProfile })
            : getBidanProfileAction(),
        ]);

        if (isCancelled) return;

        if (pkdResult.success && pkdResult.data) {
          setPkdGroups(convertToDraft(pkdResult.data));
        }
        if (fkdResult.success && fkdResult.data) {
          setFkdGroups(convertToDraft(fkdResult.data));
        }
        if (profileResult.success && profileResult.data) {
          setBidanProfile(profileResult.data);
        }

        hasLoadedInitialRef.current = true;
      } catch (err) {
        if (!isCancelled) {
          console.error("Failed to load initial struktur:", err);
        }
      } finally {
        if (!isCancelled) {
          setIsLoaded(true);
        }
      }
    }

    void loadData();

    return () => {
      isCancelled = true;
    };
  }, [initialPkdGroups, initialFkdGroups, propBidanProfile]);

  // Current active groups based on selected category
  const currentGroups = activeKategori === "PKD" ? pkdGroups : fkdGroups;
  const setGroupsForKategori = (kategori: KategoriOrganisasi, newGroups: DraftGroup[]) => {
    if (kategori === "PKD") {
      setPkdGroups(newGroups);
    } else {
      setFkdGroups(newGroups);
    }
  };

  // Auto-dismiss notification
  useEffect(() => {
    if (notification) {
      const t = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(t);
    }
  }, [notification]);

  // ─── Persistence Helper ───────────────────────────────────────────────────

  const persistGroups = async (
    groupsToSave: DraftGroup[],
    targetKategori: KategoriOrganisasi = activeKategori,
  ): Promise<boolean> => {
    try {
      const payloadGroups = groupsToSave.map((g, gIdx) => ({
        kelompok_pokja: g.kelompok_pokja.trim(),
        urutan_kelompok: gIdx + 1,
        anggota: g.anggota.map((m, mIdx) => ({
          kategori_organisasi: targetKategori,
          kelompok_pokja: g.kelompok_pokja.trim(),
          nama_anggota: m.nama_anggota.trim(),
          jabatan: m.jabatan.trim(),
          is_bidan: m.is_bidan,
          urutan_tampil: mIdx + 1,
          foto_profil: m.foto_profil,
          nik: m.nik,
          no_hp: m.no_hp,
        })),
      }));

      const res = await saveStrukturOrganisasiBatchAction(targetKategori, payloadGroups);
      if (res.success && res.data) {
        setGroupsForKategori(targetKategori, convertToDraft(res.data));
        return true;
      } else {
        setNotification({
          type: "error",
          message: res.error || "Gagal menyimpan perubahan ke database.",
        });
        return false;
      }
    } catch (err) {
      setNotification({
        type: "error",
        message: getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan pada server.",
          "bidan/user/struktur-save",
        ),
      });
      return false;
    }
  };

  const commitOptimisticGroups = async (
    targetKategori: KategoriOrganisasi,
    previousGroups: DraftGroup[],
    updated: DraftGroup[],
  ): Promise<boolean> => {
    setGroupsForKategori(targetKategori, updated);
    const saved = await persistGroups(updated, targetKategori);
    if (!saved) {
      setGroupsForKategori(targetKategori, previousGroups);
      return false;
    }
    return true;
  };

  // ─── Group Manipulation Handlers ──────────────────────────────────────────

  const isEditingGroup = editingGroupTargetIdx !== null;

  const handleOpenGroupModal = () => {
    if (!isLoaded) return;
    setEditingGroupTargetIdx(null);
    setGroupModalError(null);
    setGroupNameInput("");
    setIsGroupModalOpen(true);
  };

  const handleOpenEditGroup = (groupIdx: number) => {
    if (!isLoaded) return;
    const targetGroup = currentGroups[groupIdx];
    if (!targetGroup) return;

    setEditingGroupTargetIdx(groupIdx);
    setGroupModalError(null);
    setGroupNameInput(targetGroup.kelompok_pokja);
    setIsGroupModalOpen(true);
  };

  const handleCloseGroupModal = () => {
    if (isSavingGroup) return;
    setGroupModalError(null);
    setEditingGroupTargetIdx(null);
    setGroupNameInput("");
    setIsGroupModalOpen(false);
  };

  const handleSaveGroup = async () => {
    if (!isLoaded || isSavingGroup) return;

    const trimmed = groupNameInput.trim();
    if (!trimmed) {
      setGroupModalError("Nama kelompok tidak boleh kosong.");
      return;
    }

    if (trimmed.length > 100) {
      setGroupModalError("Nama kelompok maksimal 100 karakter.");
      return;
    }

    const targetKategori = activeKategori;
    const previousGroups = targetKategori === "PKD" ? pkdGroups : fkdGroups;
    const isEditing = editingGroupTargetIdx !== null;

    if (isEditing) {
      const targetGroup = previousGroups[editingGroupTargetIdx];
      if (!targetGroup) {
        handleCloseGroupModal();
        return;
      }

      if (trimmed === targetGroup.kelompok_pokja.trim()) {
        handleCloseGroupModal();
        return;
      }
    }

    const isDuplicate = previousGroups.some(
      (g, idx) =>
        idx !== editingGroupTargetIdx &&
        g.kelompok_pokja.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (isDuplicate) {
      setGroupModalError(`Kelompok "${trimmed}" sudah ada di ${targetKategori}.`);
      return;
    }

    const updated = isEditing
      ? previousGroups.map((g, idx) =>
          idx === editingGroupTargetIdx
            ? {
                ...g,
                kelompok_pokja: trimmed,
              }
            : g,
        )
      : [
          ...previousGroups,
          {
            tempId: `grp-new-${Date.now()}`,
            kelompok_pokja: trimmed,
            urutan_kelompok: previousGroups.length + 1,
            anggota: [],
          },
        ];

    setGroupModalError(null);
    setIsSavingGroup(true);

    try {
      const saved = await commitOptimisticGroups(targetKategori, previousGroups, updated);
      setIsGroupModalOpen(false);
      setEditingGroupTargetIdx(null);
      setGroupNameInput("");
      if (!saved) return;

      setMemberActionFeedback(
        isEditing
          ? {
              title: "Nama kelompok telah diperbarui",
              description: "Perubahan nama kelompok berhasil disimpan ke dalam bagan struktur.",
            }
          : {
              title: "Kelompok baru telah ditambahkan",
            },
      );
    } finally {
      setIsSavingGroup(false);
    }
  };

  const handleDeleteGroup = (groupIdx: number) => {
    setDeletingGroupIdx(groupIdx);
    setDeletingGroupName(currentGroups[groupIdx]?.kelompok_pokja ?? null);
  };

  const handleCloseDeleteGroupModal = () => {
    if (isDeletingGroup) return;
    setDeletingGroupIdx(null);
    setDeletingGroupName(null);
  };

  const handleConfirmDeleteGroup = async () => {
    if (isDeletingGroup) return;
    if (deletingGroupIdx === null || deletingGroupIdx >= currentGroups.length) {
      setDeletingGroupIdx(null);
      setDeletingGroupName(null);
      return;
    }

    const targetKategori = activeKategori;
    const previousGroups = currentGroups;

    setIsDeletingGroup(true);
    try {
      const updated = previousGroups
        .filter((_, idx) => idx !== deletingGroupIdx)
        .map((g, idx) => ({
          ...g,
          urutan_kelompok: idx + 1,
        }));

      const saved = await commitOptimisticGroups(targetKategori, previousGroups, updated);
      setDeletingGroupIdx(null);
      setDeletingGroupName(null);
      if (!saved) return;

      setMemberActionFeedback({
        title: "Data berhasil dihapus",
        description: "Kelompok berhasil dihapus dari struktur organisasi.",
      });
    } finally {
      setIsDeletingGroup(false);
    }
  };

  const handleMoveGroup = async (groupIdx: number, direction: "up" | "down") => {
    const targetIdx = direction === "up" ? groupIdx - 1 : groupIdx + 1;
    if (targetIdx < 0 || targetIdx >= currentGroups.length) return;

    const targetKategori = activeKategori;
    const previousGroups = currentGroups;
    const updated = [...previousGroups];
    const temp = updated[groupIdx]!;
    updated[groupIdx] = updated[targetIdx]!;
    updated[targetIdx] = temp;

    updated.forEach((g, idx) => {
      g.urutan_kelompok = idx + 1;
    });

    await commitOptimisticGroups(targetKategori, previousGroups, updated);
  };

  // ─── Member Manipulation Handlers ─────────────────────────────────────────

  const handleOpenAddMember = (groupIdx: number) => {
    setEditingGroupIdx(groupIdx);
    setEditingMemberIdx(null);
    setMemberFormData({
      is_bidan: false,
      nama_anggota: "",
      jabatan: "",
      nik: "",
      no_hp: "",
      foto_profil: null,
    });
    setIsMemberModalOpen(true);
  };

  const handleOpenEditMember = (groupIdx: number, memberIdx: number) => {
    const member = currentGroups[groupIdx]?.anggota[memberIdx];
    if (!member) return;

    setEditingGroupIdx(groupIdx);
    setEditingMemberIdx(memberIdx);
    setMemberFormData({
      is_bidan: member.is_bidan,
      nama_anggota: member.nama_anggota,
      jabatan: member.jabatan,
      nik: member.nik || "",
      no_hp: member.no_hp || "",
      foto_profil: member.foto_profil,
    });
    setIsMemberModalOpen(true);
  };

  const handleOpenDeleteMember = (groupIdx: number, memberIdx: number) => {
    const member = currentGroups[groupIdx]?.anggota[memberIdx];
    if (!member) return;

    setDeletingMember({
      groupIdx,
      memberIdx,
      nama: member.nama_anggota,
    });
  };

  const handleCloseDeleteMemberModal = () => {
    if (isDeletingMember) return;
    setDeletingMember(null);
  };

  const handleConfirmDeleteMember = async () => {
    if (isDeletingMember || !deletingMember) return;
    const { groupIdx, memberIdx } = deletingMember;
    const targetKategori = activeKategori;
    const previousGroups = currentGroups;
    const targetGroup = previousGroups[groupIdx];
    if (!targetGroup) {
      setDeletingMember(null);
      return;
    }

    setIsDeletingMember(true);
    try {
      const updated = [...previousGroups];
      const group = {
        ...targetGroup,
        anggota: targetGroup.anggota
          .filter((_, idx) => idx !== memberIdx)
          .map((m, idx) => ({
            ...m,
            urutan_tampil: idx + 1,
          })),
      };
      updated[groupIdx] = group;

      const saved = await commitOptimisticGroups(targetKategori, previousGroups, updated);
      setDeletingMember(null);
      if (!saved) return;

      setMemberActionFeedback({
        title: "Data berhasil dihapus",
        description: "Data anggota berhasil dihapus dari struktur organisasi.",
      });
    } finally {
      setIsDeletingMember(false);
    }
  };

  const handleMoveMember = async (
    groupIdx: number,
    memberIdx: number,
    direction: "up" | "down",
  ) => {
    const group = currentGroups[groupIdx];
    if (!group) return;

    const targetIdx = direction === "up" ? memberIdx - 1 : memberIdx + 1;
    if (targetIdx < 0 || targetIdx >= group.anggota.length) return;

    const targetKategori = activeKategori;
    const previousGroups = currentGroups;
    const updated = [...previousGroups];
    const grp = { ...group };
    const members = [...grp.anggota];
    const temp = members[memberIdx]!;
    members[memberIdx] = members[targetIdx]!;
    members[targetIdx] = temp;

    members.forEach((m, idx) => {
      m.urutan_tampil = idx + 1;
    });
    grp.anggota = members;
    updated[groupIdx] = grp;

    await commitOptimisticGroups(targetKategori, previousGroups, updated);
  };

  const handleCloseMemberModal = () => {
    if (isSavingMember) return;
    setIsMemberModalOpen(false);
  };

  const handleSaveMemberModal = async () => {
    if (isSavingMember || editingGroupIdx === null) return;

    if (memberFormData.is_bidan) {
      if (!memberFormData.jabatan.trim()) {
        alert("Jabatan wajib diisi.");
        return;
      }
    } else {
      if (!memberFormData.nama_anggota.trim() || !memberFormData.jabatan.trim()) {
        alert("Nama anggota dan jabatan wajib diisi.");
        return;
      }
    }

    const updated = [...currentGroups];
    const group = { ...updated[editingGroupIdx]! };
    const members = [...group.anggota];

    const bidanNama = bidanProfile?.nama_bidan || "Bidan Desa Majasari";
    const bidanFoto = bidanProfile?.foto_profil || null;

    const memberToSave: DraftMember = {
      tempId:
        editingMemberIdx !== null
          ? members[editingMemberIdx]!.tempId
          : `mbr-new-${Date.now()}`,
      id: editingMemberIdx !== null ? members[editingMemberIdx]!.id : undefined,
      is_bidan: memberFormData.is_bidan,
      nama_anggota: memberFormData.is_bidan ? bidanNama : memberFormData.nama_anggota.trim(),
      jabatan: memberFormData.jabatan.trim(),
      foto_profil: memberFormData.is_bidan ? bidanFoto : memberFormData.foto_profil,
      nik: memberFormData.is_bidan
        ? bidanProfile?.nik || null
        : memberFormData.nik.trim() || null,
      no_hp: memberFormData.is_bidan
        ? bidanProfile?.no_hp || null
        : memberFormData.no_hp.trim() || null,
      urutan_tampil:
        editingMemberIdx !== null
          ? members[editingMemberIdx]!.urutan_tampil
          : members.length + 1,
    };

    const isEditing = editingMemberIdx !== null;

    if (isEditing) {
      members[editingMemberIdx!] = memberToSave;
    } else {
      members.push(memberToSave);
    }

    group.anggota = members;
    updated[editingGroupIdx] = group;

    const targetKategori = activeKategori;
    const previousGroups = currentGroups;

    setIsSavingMember(true);
    try {
      const saved = await commitOptimisticGroups(targetKategori, previousGroups, updated);
      setIsMemberModalOpen(false);
      if (!saved) return;

      if (isEditing) {
        setMemberActionFeedback({
          title: "Data telah berhasil diperbarui",
          description: "Perubahan data anggota berhasil disimpan ke dalam bagan struktur.",
        });
      } else {
        setMemberActionFeedback({
          title: "Anggota baru telah ditambahkan",
        });
      }
    } finally {
      setIsSavingMember(false);
    }
  };

  // ─── Photo Upload in Modal ────────────────────────────────────────────────

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 1 * 1024 * 1024) {
      alert("Ukuran foto maksimal 1 MB.");
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const data = new FormData();
      data.append("foto_file", file);
      const res = await uploadFotoStrukturAction(data);
      if (res.success && res.url) {
        setMemberFormData((prev) => ({ ...prev, foto_profil: res.url! }));
      } else {
        alert(res.error || "Gagal mengunggah foto.");
      }
    } catch (err) {
      alert(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunggah foto.",
          "bidan/user/struktur-photo",
        )
      );
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const totalMembersCount = useMemo(() => {
    return currentGroups.reduce((acc, g) => acc + g.anggota.length, 0);
  }, [currentGroups]);

  const isAddGroupDisabled = !isLoaded || viewMode !== "builder";
  const addGroupTooltip = !isLoaded
    ? "Menunggu data struktur selesai dimuat"
    : viewMode === "preview"
      ? "Kembali ke Form Builder untuk menambah kelompok"
      : undefined;

  const kategoriBadge = (
    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 whitespace-nowrap">
      {activeKategori}
    </span>
  );

  const headerActions = (
    <>
      {/* View Mode Toggle */}
      <div
        role="group"
        aria-label="Mode tampilan struktur organisasi"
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

      <span className="inline-flex w-full sm:w-auto shrink-0" title={addGroupTooltip}>
        <Button
          type="button"
          variant="default"
          disabled={isAddGroupDisabled}
          title={addGroupTooltip}
          onClick={handleOpenGroupModal}
          className="text-xs h-9 w-full sm:w-auto px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm shrink-0 gap-1"
        >
          <Plus className="h-3.5 w-3.5 stroke-[2]" aria-hidden="true" />
          <span>Tambah Kelompok</span>
        </Button>
      </span>
    </>
  );

  return (
    <div className="space-y-4">
      {/* ── HEADER TERINTEGRASI (MODE SUBMENU) ATAU BARIS KONTROL RINGKAS (MODE TAB DEFAULT) ── */}
      {showMenuHeader ? (
        <MenuHeaderCard
          icon={Network}
          title="Struktur Organisasi"
          titleBadge={kategoriBadge}
          description="Susun bagan dan jabatan struktur organisasi PKD dan FKD desa."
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

      {/* ── NOTIFICATION BANNER (ERROR ONLY) ── */}
      {notification && notification.type === "error" && (
        <div
          role="alert"
          className="flex items-center gap-2.5 px-4 py-3 rounded-2xl text-xs font-medium bg-red-50 text-red-800 border border-red-200 transition-all duration-300"
        >
          <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
          <span>{notification.message}</span>
        </div>
      )}

      {/* ── KONTROL TINGKAT 1: PEMILIHAN LEMBAGA (PKD vs FKD) ── */}
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-3.5 bg-white rounded-2xl border border-gray-100 shadow-xs"
      >
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="text-xs font-bold text-gray-700">Pilih Lembaga:</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setActiveKategori("PKD")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${activeKategori === "PKD"
                ? "bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-500/20"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
            >
              PKD (Poliklinik Kesehatan Desa)
            </button>
            <button
              type="button"
              onClick={() => setActiveKategori("FKD")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all duration-200 ${activeKategori === "FKD"
                ? "bg-emerald-600 text-white shadow-xs ring-2 ring-emerald-500/20"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
            >
              FKD (Forum Kesehatan Desa)
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-500 font-medium">
            Total <strong className="text-gray-800">{currentGroups.length}</strong> kelompok, <strong className="text-gray-800">{totalMembersCount}</strong> pengurus
          </span>
        </div>
      </div>

      {/* ── SKELETON LOADING SAAT MEMUAT DATA STRUKTUR ── */}
      {!isLoaded && (
        <div
          className="space-y-5"
          aria-busy="true"
          aria-label="Memuat struktur organisasi"
        >
          {[0, 1].map((g) => (
            <div
              key={g}
              style={skeletonStaggerStyle(g * 60)}
              className="skeleton-stagger rounded-2xl border border-gray-200/90 bg-white shadow-xs overflow-hidden"
            >
              <div className="flex items-center justify-between p-4 bg-gray-50/80 border-b border-gray-200/70">
                <div className="flex items-center gap-2.5">
                  <div className="h-6 w-6 rounded-lg shimmer-soft" />
                  <div className="space-y-1.5">
                    <div className="h-4 w-36 rounded shimmer-soft" />
                    <div className="h-3 w-28 rounded shimmer-soft" />
                  </div>
                </div>
                <div className="h-8 w-28 rounded-lg shimmer-soft" />
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[0, 1, 2].map((m) => (
                  <div
                    key={m}
                    className="rounded-xl border border-gray-100 p-3 flex items-center gap-3"
                  >
                    <div className="h-11 w-11 rounded-full shimmer-soft shrink-0" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-3/4 rounded shimmer-soft" />
                      <div className="h-3 w-1/2 rounded shimmer-soft" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── VIEW 1: BUILDER MODE ── */}
      {isLoaded && viewMode === "builder" && (
        <div className="space-y-6">
          {currentGroups.length === 0 ? (
            <div
              style={revealStyle(30)}
              className="op-reveal p-12 text-center bg-white rounded-2xl border border-dashed border-gray-200"
            >
              <Users className="h-10 w-10 text-gray-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-gray-800">
                Belum ada kelompok pengurus pada {activeKategori}
              </p>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                Klik tombol &quot;+ Tambah Kelompok Baru&quot; untuk menambahkan tingkatan atau blok kelompok kerja.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={handleOpenGroupModal}
                className="mt-4 text-xs"
              >
                <Plus className="h-4 w-4 mr-1 text-emerald-600" />
                Tambah Kelompok Baru
              </Button>
            </div>
          ) : (
            currentGroups.map((group, groupIdx) => (
              <div
                key={`${activeKategori}-${group.tempId}`}
                style={cardStaggerStyle(groupIdx, { baseDelayMs: 20, stepMs: 55, maxDelayMs: 200 })}
                className="op-reveal bg-white rounded-2xl border border-gray-200/90 shadow-xs overflow-hidden transition-[border-color,box-shadow] duration-200 hover:border-emerald-200"
              >
                {/* Header Blok Kelompok */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-gray-50/80 border-b border-gray-200/70">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-800 text-xs font-bold">
                      {groupIdx + 1}
                    </span>
                    <div>
                      <h4 className="text-sm font-bold text-gray-900 leading-tight">
                        {group.kelompok_pokja}
                      </h4>
                      <p className="text-[11px] text-gray-500">
                        {group.anggota.length} anggota di tingkatan ini
                      </p>
                    </div>
                  </div>

                  {/* Kelompok Controls: Move Up/Down, Add Member, Edit Group, Delete Group */}
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={groupIdx === 0}
                      onClick={() => handleMoveGroup(groupIdx, "up")}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      title="Geser Tingkatan ke Atas"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={groupIdx === currentGroups.length - 1}
                      onClick={() => handleMoveGroup(groupIdx, "down")}
                      className="p-1.5 rounded-lg border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      title="Geser Tingkatan ke Bawah"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <div className="h-4 w-px bg-gray-300 mx-1" />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenAddMember(groupIdx)}
                      className="text-xs h-8 bg-white border-emerald-300 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5 mr-1" />
                      Tambah Anggota
                    </Button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditGroup(groupIdx)}
                      className="p-1.5 rounded-lg text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 transition-colors ml-1 cursor-pointer"
                      title="Edit Nama Kelompok"
                      aria-label="Edit Nama Kelompok"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteGroup(groupIdx)}
                      className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                      title="Hapus Kelompok"
                      aria-label="Hapus Kelompok"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* List Anggota Dalam Kelompok */}
                <div className="p-4">
                  {group.anggota.length === 0 ? (
                    <div className="py-6 text-center border border-dashed border-gray-200 rounded-xl bg-gray-50/50">
                      <p className="text-xs text-gray-500">
                        Belum ada anggota di kelompok ini.
                      </p>
                      <button
                        type="button"
                        onClick={() => handleOpenAddMember(groupIdx)}
                        className="text-xs font-semibold text-emerald-600 hover:underline mt-1 cursor-pointer"
                      >
                        + Tambah Anggota Pertama
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                      {group.anggota.map((member, mIdx) => (
                        <div
                          key={member.tempId}
                          className={getMemberCardColSpan(group.anggota.length, mIdx)}
                        >
                          <div
                            className={`relative flex items-center justify-between gap-3 p-3.5 rounded-xl border transition-all h-[76px] ${member.is_bidan
                              ? "bg-emerald-50/60 border-emerald-200 ring-1 ring-emerald-300/40"
                              : "bg-white border-gray-200/80 hover:border-gray-300 shadow-2xs"
                              }`}
                          >
                            {/* Avatar / Foto */}
                            <div className="relative h-11 w-11 rounded-full overflow-hidden bg-gray-100 border border-gray-200 shrink-0 flex items-center justify-center">
                              {isSafeAvatarSrc(member.foto_profil) ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={member.foto_profil.trim()}
                                  alt={member.nama_anggota}
                                  className="h-full w-full object-cover"
                                />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center bg-gray-50 text-gray-900">
                                  <UserRound className="h-6 w-6 text-gray-900 stroke-[1.5]" />
                                </div>
                              )}
                            </div>

                            {/* Info Anggota: Hanya Nama Lengkap dan Jabatan Struktural */}
                            <div className="flex-1 min-w-0 pr-1">
                              <h5
                                className="text-xs font-bold text-gray-900 truncate leading-snug"
                                title={member.nama_anggota}
                              >
                                {member.nama_anggota}
                              </h5>
                              <div className="flex items-center gap-1.5 min-w-0 mt-0.5">
                                <p
                                  className="text-[11px] font-semibold text-emerald-700 truncate leading-tight"
                                  title={member.jabatan}
                                >
                                  {member.jabatan}
                                </p>
                              </div>
                            </div>

                            {/* Member Actions: Move Up/Down, Edit, Delete */}
                            <div className="flex flex-col items-center gap-1 shrink-0">
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  disabled={mIdx === 0}
                                  onClick={() => handleMoveMember(groupIdx, mIdx, "up")}
                                  className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                                  title="Urutan ke atas"
                                >
                                  <ArrowUp className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  disabled={mIdx === group.anggota.length - 1}
                                  onClick={() => handleMoveMember(groupIdx, mIdx, "down")}
                                  className="p-1 rounded text-gray-400 hover:text-gray-700 disabled:opacity-20 cursor-pointer disabled:cursor-not-allowed"
                                  title="Urutan ke bawah"
                                >
                                  <ArrowDown className="h-3 w-3" />
                                </button>
                              </div>
                              <div className="flex items-center gap-0.5">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditMember(groupIdx, mIdx)}
                                  className="p-1 rounded text-gray-500 hover:text-emerald-600 hover:bg-emerald-50 cursor-pointer"
                                  title="Edit"
                                >
                                  <Edit2 className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleOpenDeleteMember(groupIdx, mIdx)}
                                  className="p-1 rounded text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                  title="Hapus"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ── VIEW 2: LIVE PREVIEW MODE ── */}
      {isLoaded && viewMode === "preview" && (
        <div
          key={`preview-${activeKategori}`}
          style={revealStyle(20)}
          className="op-reveal p-6 bg-gradient-to-br from-emerald-50/30 via-white to-green-50/20 rounded-2xl border border-emerald-100 shadow-sm space-y-8"
        >
          <div className="text-center max-w-xl mx-auto">
            <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 uppercase tracking-wider mb-2">
              Pratinjau Langsung Publik
            </span>
            <h4 className="text-xl font-extrabold text-gray-900">
              {activeKategori === "PKD"
                ? "Struktur Poliklinik Kesehatan Desa (PKD)"
                : "Struktur Forum Kesehatan Desa (FKD)"}
            </h4>
            <p className="text-xs text-gray-500 mt-1">
              {activeKategori === "PKD"
                ? "Diagram pohon klasik kepengurusan PKD Desa Majasari."
                : "Bagan hierarki bertingkat kelompok kerja (Pokja) FKD Desa Majasari."}
            </p>
          </div>

          {currentGroups.length === 0 ? (
            <div className="text-center py-10 text-gray-400 text-xs">
              Belum ada data struktur untuk ditampilkan.
            </div>
          ) : (
            <div className="flex flex-col items-center gap-8">
              {currentGroups.map((group, gIdx) => (
                <div
                  key={group.tempId}
                  style={cardStaggerStyle(gIdx, { baseDelayMs: 40, stepMs: 55, maxDelayMs: 200 })}
                  className="op-reveal w-full flex flex-col items-center"
                >
                  {/* Label Kelompok */}
                  <div className="mb-4">
                    <span className="inline-block px-4 py-1.5 rounded-full text-xs font-bold bg-white border border-emerald-200 text-emerald-800 shadow-xs">
                      {group.kelompok_pokja}
                    </span>
                  </div>

                  {/* Kartu Anggota */}
                  <div className="flex flex-wrap items-center justify-center gap-4">
                    {group.anggota.map((member) => (
                      <div
                        key={member.tempId}
                        className="flex flex-col items-center text-center p-4 rounded-2xl bg-white border border-gray-100 shadow-sm w-48 transition-all hover:border-emerald-300"
                      >
                        <div className="h-16 w-16 rounded-full overflow-hidden border-2 border-emerald-200 shadow-xs mb-2 bg-gray-50 flex items-center justify-center">
                          {isSafeAvatarSrc(member.foto_profil) ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img
                              src={member.foto_profil.trim()}
                              alt={member.nama_anggota}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="h-full w-full flex items-center justify-center bg-gray-50 text-gray-900">
                              <UserRound className="h-8 w-8 text-gray-900 stroke-[1.5]" />
                            </div>
                          )}
                        </div>
                        <h5 className="text-xs font-bold text-gray-900 leading-tight line-clamp-2">
                          {member.nama_anggota}
                        </h5>
                        <span className="inline-block mt-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-800 border border-emerald-100">
                          {member.jabatan}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Garis Penghubung Hierarki Vertikal jika bukan grup terakhir */}
                  {gIdx < currentGroups.length - 1 && (
                    <div className="w-0.5 h-8 bg-emerald-200 mt-6" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ── MODAL TAMBAH / EDIT NAMA KELOMPOK ── */}
      <Modal
        isOpen={isGroupModalOpen}
        onClose={handleCloseGroupModal}
        title={
          isEditingGroup
            ? "Edit Nama Kelompok"
            : "Tambah Kelompok / Tingkatan Baru"
        }
        size="sm"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSavingGroup}
              onClick={handleCloseGroupModal}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={handleSaveGroup}
              disabled={!groupNameInput.trim() || isSavingGroup}
              isLoading={isSavingGroup}
              loadingLabel="Menyimpan..."
            >
              {isEditingGroup ? "Simpan" : "Tambahkan"}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pt-2">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Nama Kelompok / Pokja <span className="text-red-500">*</span>
            </label>
            <Input
              type="text"
              maxLength={100}
              placeholder={
                activeKategori === "PKD"
                  ? "Contoh: Pengurus Inti / Seksi Kesehatan"
                  : "Contoh: Pimpinan Inti / Pokja I - Upaya Kesehatan"
              }
              value={groupNameInput}
              onChange={(e) => {
                setGroupNameInput(e.target.value);
                if (groupModalError) setGroupModalError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleSaveGroup();
                }
              }}
              autoFocus
            />
            {groupModalError && (
              <p role="alert" className="text-xs text-red-600 font-medium mt-1.5">
                {groupModalError}
              </p>
            )}
            <p className="text-[11px] text-gray-400 mt-1">
              {isEditingGroup
                ? "Perubahan nama kelompok akan langsung diperbarui pada seluruh anggota di dalamnya."
                : "Kelompok ini akan menjadi blok visual dalam diagram organisasi."}
            </p>
          </div>
        </div>
      </Modal>

      {/* ── MODAL KONFIRMASI HAPUS KELOMPOK ── */}
      <Modal
        isOpen={deletingGroupIdx !== null}
        onClose={handleCloseDeleteGroupModal}
        title="Konfirmasi Hapus"
        size="max-w-xs"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeletingGroup}
              onClick={handleCloseDeleteGroupModal}
              className="text-xs min-w-16"
            >
              Tidak
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleConfirmDeleteGroup}
              disabled={isDeletingGroup}
              isLoading={isDeletingGroup}
              loadingLabel="Menghapus..."
              className="text-xs min-w-16"
            >
              Ya
            </Button>
          </div>
        }
      >
        <div className="flex flex-col p-0 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">
                Yakin ingin menghapus kelompok ini?
              </p>
              {(deletingGroupName ||
                (deletingGroupIdx !== null && currentGroups[deletingGroupIdx]?.kelompok_pokja)) && (
                <p className="text-xs text-gray-500 mt-0.5">
                  Kelompok:{" "}
                  <span className="font-semibold text-gray-700">
                    {deletingGroupName ??
                      (deletingGroupIdx !== null
                        ? currentGroups[deletingGroupIdx]?.kelompok_pokja
                        : "")}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* ── MODAL KONFIRMASI HAPUS ANGGOTA ── */}
      <Modal
        isOpen={deletingMember !== null}
        onClose={handleCloseDeleteMemberModal}
        title="Konfirmasi Hapus"
        size="max-w-xs"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isDeletingMember}
              onClick={handleCloseDeleteMemberModal}
              className="text-xs min-w-16"
            >
              Tidak
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={handleConfirmDeleteMember}
              disabled={isDeletingMember}
              isLoading={isDeletingMember}
              loadingLabel="Menghapus..."
              className="text-xs min-w-16"
            >
              Ya
            </Button>
          </div>
        }
      >
        <div className="flex flex-col p-0 space-y-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-900">
                Yakin ingin menghapus?
              </p>
              {deletingMember?.nama && (
                <p className="text-xs text-gray-500 mt-0.5">
                  Anggota: <span className="font-semibold text-gray-700">{deletingMember.nama}</span>
                </p>
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* ── MODAL INPUT / EDIT ANGGOTA (REVISI.MD BAGIAN D) ── */}
      <Modal
        isOpen={isMemberModalOpen}
        onClose={handleCloseMemberModal}
        title={
          editingMemberIdx !== null
            ? "Edit Anggota Struktur Organisasi"
            : "Tambah Anggota Struktur Organisasi"
        }
        size="max-w-lg"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSavingMember}
              onClick={handleCloseMemberModal}
            >
              Kembali
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={handleSaveMemberModal}
              disabled={
                isSavingMember ||
                (memberFormData.is_bidan
                  ? !memberFormData.jabatan.trim()
                  : !memberFormData.nama_anggota.trim() || !memberFormData.jabatan.trim())
              }
              isLoading={isSavingMember}
              loadingLabel="Menyimpan..."
            >
              Terapkan
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pt-1">
          {/* Opsi Tautkan dengan Profil Bidan (revisi.md Bagian D) */}
          <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={memberFormData.is_bidan}
                onChange={(e) =>
                  setMemberFormData((prev) => ({
                    ...prev,
                    is_bidan: e.target.checked,
                    // Auto-fill bidan info if checked
                    nama_anggota: e.target.checked
                      ? bidanProfile?.nama_bidan || "Bidan Desa Majasari"
                      : prev.nama_anggota,
                    foto_profil: e.target.checked
                      ? bidanProfile?.foto_profil || null
                      : prev.foto_profil,
                  }))
                }
                className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
              />
              <span className="text-xs font-bold text-emerald-900">
                Tautkan dengan Profil Bidan Desa
              </span>
            </label>

            {memberFormData.is_bidan && (
              <div className="flex items-center gap-3 pt-2 pl-6 animate-in fade-in duration-200">
                <div className="h-10 w-10 rounded-full overflow-hidden bg-white border border-emerald-300 shrink-0">
                  {isSafeAvatarSrc(bidanProfile?.foto_profil) ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={bidanProfile.foto_profil.trim()}
                      alt={bidanProfile.nama_bidan}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="h-full w-full flex items-center justify-center bg-gray-50 text-gray-900">
                      <UserRound className="h-5 w-5 text-gray-900 stroke-[1.5]" />
                    </div>
                  )}
                </div>
                <div>
                  <p className="text-xs font-bold text-gray-900">
                    {bidanProfile?.nama_bidan || "Bidan Desa Majasari"}
                  </p>
                  <p className="text-[11px] text-emerald-700">
                    Tersinkronisasi otomatis dengan Tab Profile Bidan Desa.
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Form Fields Biasa (jika is_bidan = false) */}
          {!memberFormData.is_bidan && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Nama Lengkap Anggota <span className="text-red-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: Siti Rahmawati"
                  value={memberFormData.nama_anggota}
                  onChange={(e) =>
                    setMemberFormData({ ...memberFormData, nama_anggota: e.target.value })
                  }
                  required
                />
              </div>

              {/* Internal Metadata: NIK & No HP (2 Kolom) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    NIK (16 Digit - Internal)
                  </label>
                  <Input
                    type="text"
                    maxLength={16}
                    placeholder="Contoh: 330301..."
                    value={memberFormData.nik}
                    onChange={(e) =>
                      setMemberFormData({ ...memberFormData, nik: e.target.value })
                    }
                  />
                  <span className="text-[10px] text-gray-400 italic">Disembunyikan dari publik</span>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    No. HP / WhatsApp
                  </label>
                  <Input
                    type="tel"
                    maxLength={15}
                    placeholder="Contoh: 08123456789"
                    value={memberFormData.no_hp}
                    onChange={(e) =>
                      setMemberFormData({ ...memberFormData, no_hp: e.target.value })
                    }
                  />
                  <span className="text-[10px] text-gray-400 italic">Arsip koordinasi internal</span>
                </div>
              </div>

              {/* Unggah Foto Profil */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Foto Profil (Opsional, .jpg/.png maks 1 MB)
                </label>
                {isSafeAvatarSrc(memberFormData.foto_profil, { allowPreview: true }) ? (
                  <div className="flex items-center gap-3 p-2 border rounded-xl bg-gray-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={memberFormData.foto_profil.trim()}
                      alt="Foto"
                      className="h-10 w-10 rounded-full object-cover border"
                    />
                    <span className="text-xs text-gray-600 truncate flex-1">
                      Foto profil terpilih
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setMemberFormData((prev) => ({ ...prev, foto_profil: null }))
                      }
                      className="text-gray-400 hover:text-red-600 p-1"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <label className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-gray-200 rounded-xl cursor-pointer hover:border-emerald-400 text-xs text-gray-600">
                    <Upload className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      {isUploadingPhoto ? "Mengunggah..." : "Pilih foto profil pengurus"}
                    </span>
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,image/jpeg,image/png"
                      onChange={handlePhotoUpload}
                      className="hidden"
                      disabled={isUploadingPhoto}
                    />
                  </label>
                )}
              </div>
            </div>
          )}

          {/* Jabatan (Wajib diisi pada kedua opsi) */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Jabatan Struktural <span className="text-red-500">*</span>
            </label>
            <Input
              type="text"
              placeholder={
                memberFormData.is_bidan
                  ? "Contoh: Penanggung Jawab / Pembina / Ketua"
                  : "Contoh: Ketua / Sekretaris / Koordinator Pokja"
              }
              value={memberFormData.jabatan}
              onChange={(e) =>
                setMemberFormData({ ...memberFormData, jabatan: e.target.value })
              }
              required
            />
          </div>

        </div>
      </Modal>

      {/* ── POP-UP NOTIFIKASI BERHASIL EDIT / HAPUS ANGGOTA ── */}
      <Modal
        isOpen={memberActionFeedback !== null}
        onClose={() => setMemberActionFeedback(null)}
        panelAnimationClassName="modal-confirm-pop-in"
        hideCloseButton={true}
        closeOnBackdropClick={false}
        closeOnEsc={false}
        size="max-w-xs"
        className="text-center"
      >
        <div className="flex flex-col items-center justify-center p-0 space-y-3">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100 shadow-sm modal-confirm-icon-in">
            <CheckCircle2 className="h-8 w-8 stroke-[2]" />
          </div>

          <div className="space-y-1">
            <h4
              id="member-action-success-title"
              className="text-base font-bold text-gray-900"
            >
              {memberActionFeedback?.title}
            </h4>
            {memberActionFeedback?.description && (
              <p className="text-xs text-gray-500 leading-relaxed max-w-xs">
                {memberActionFeedback.description}
              </p>
            )}
          </div>

          <div className="pt-2 w-full">
            <Button
              id="member-action-success-close-btn"
              type="button"
              variant="default"
              onClick={() => setMemberActionFeedback(null)}
              className="w-full text-xs h-10 rounded-xl font-semibold shadow-sm"
            >
              Tutup
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
