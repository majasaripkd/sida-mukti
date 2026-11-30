"use client";

import React from "react";
import {
  UserPlus,
  Upload,
  ArrowUpDown,
  Filter,
  MapPin,
  Users,
  FileDown,
  FileSpreadsheet,
  Home,
  ChevronDown,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { SearchInput } from "@/components/ui/search-input";
import { Button } from "@/components/ui/button";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";

export interface AreaPengelolaanProps {
  domisili?: string;
  onDomisiliChange?: (domisili: string) => void;
  rw: string;
  onRwChange: (rw: string) => void;
  sasaran: string;
  onSasaranChange: (sasaran: string) => void;
  statusKeaktifan: string;
  onStatusKeaktifanChange: (status: string) => void;
  sort: string;
  onSortChange: (sort: string) => void;
  onSearchChange: (query: string) => void;
  onTambahWargaClick?: () => void;
  /** @deprecated Tombol Download Template dipindahkan ke dalam modal Import Data Warga */
  onDownloadTemplateClick?: () => void;
  onImportWargaClick?: () => void;
  onDownloadSasaranClick?: () => void;
  onLaporanClick?: () => void;
  className?: string;
}

export const DOMISILI_FILTER_OPTIONS = [
  { value: "Semua Domisili", label: "Semua Domisili" },
  { value: "Warga Asli", label: "Warga Asli" },
  { value: "Warga Luar", label: "Warga Luar" },
];

export const RW_OPTIONS = [
  { value: "", label: "Semua RW" },
  { value: "01", label: "RW 01" },
  { value: "02", label: "RW 02" },
  { value: "03", label: "RW 03" },
  { value: "04", label: "RW 04" },
  { value: "05", label: "RW 05" },
];

export const SASARAN_OPTIONS = [
  { value: "", label: "Semua Sasaran" },
  { value: "Bayi", label: "Bayi (0–11 bln)" },
  { value: "Balita", label: "Balita (12–59 bln)" },
  { value: "Apras", label: "Apras (60–71 bln)" },
  { value: "Anak", label: "Anak (6–9 thn)" },
  { value: "Remaja", label: "Remaja (10–17 thn)" },
  { value: "Dewasa", label: "Dewasa (18–59 thn)" },
  { value: "Lansia", label: "Lansia (≥ 60 thn)" },
  { value: "Ibu Hamil", label: "Ibu Hamil" },
  { value: "Ibu Nifas", label: "Ibu Nifas" },
  { value: "Ibu Menyusui", label: "Ibu Menyusui" },
];

export const SORT_OPTIONS = [
  { value: "a-z", label: "Nama A-Z" },
  { value: "z-a", label: "Nama Z-A" },
  { value: "baru-lama", label: "Terbaru Ditambahkan" },
  { value: "lama-baru", label: "Terlama Ditambahkan" },
];

export const STATUS_KEAKTIFAN_OPTIONS = [
  { value: "Aktif", label: "Aktif" },
  { value: "Meninggal", label: "Meninggal" },
  { value: "Pindah", label: "Pindah" },
  { value: "Semua", label: "Semua Status" },
];

/**
 * AreaPengelolaan — §4.1, §5.1, §5.2
 *
 * Komponen pengelolaan data warga yang mencakup:
 * 1. Dropdown RW (01–05 canonical, Semua RW)
 * 2. Dropdown Sasaran Individu
 * 3. Sorting (A-Z, Z-A, baru-lama, lama-baru)
 * 4. Filter Status Keaktifan Warga (Aktif [default], Meninggal, Pindah, Semua)
 * 5. Pencarian partial search (nama, NIK, No. KK) dengan debounce 300–500ms
 * 6. Tombol Aksi: Tambah Warga, Import Warga, Download Sasaran, Laporan
 */
export function AreaPengelolaan({
  domisili = "Semua Domisili",
  onDomisiliChange,
  rw,
  onRwChange,
  sasaran,
  onSasaranChange,
  statusKeaktifan,
  onStatusKeaktifanChange,
  sort,
  onSortChange,
  onSearchChange,
  onTambahWargaClick,
  onDownloadTemplateClick: _onDownloadTemplateClick,
  onImportWargaClick,
  onDownloadSasaranClick,
  onLaporanClick,
  className,
}: AreaPengelolaanProps) {
  // Label terpusat simetris untuk tombol pemicu filter (mengacu pada Dashboard Bidan)
  const selectedDomisiliLabel =
    DOMISILI_FILTER_OPTIONS.find((opt) => opt.value === domisili)?.label || domisili;

  const selectedRwLabel =
    RW_OPTIONS.find((opt) => opt.value === rw)?.label || (rw ? `RW ${rw}` : "Semua RW");

  const selectedSasaranLabel =
    SASARAN_OPTIONS.find((opt) => opt.value === sasaran)?.label || "Semua Sasaran";

  const selectedStatusKeaktifanLabel =
    STATUS_KEAKTIFAN_OPTIONS.find((opt) => opt.value === statusKeaktifan)?.label || statusKeaktifan;

  const selectedSortLabel =
    SORT_OPTIONS.find((opt) => opt.value === sort)?.label || "Nama A-Z";

  return (
    <div
      style={revealStyle(OP_REVEAL_DELAY.controls)}
      className={cn(
        "op-reveal flex flex-col space-y-4 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm",
        "transition-[box-shadow,border-color] duration-300 ease-in-out",
        className,
      )}
    >
      {/* ── Top Bar: Search + Quick Action Buttons (§4.1) ── */}
      <div className="flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
        {/* Kolom Pencarian debounced partial search (§4.1, _Global/03.md §6.1, §6.2) */}
        <div className="w-full xl:flex-1 xl:max-w-md 2xl:max-w-lg min-w-0">
          <SearchInput
            id="master-warga-search-input"
            onDebouncedChange={onSearchChange}
            placeholder="Cari nama, NIK, atau No. KK"
            className="h-9 text-xs md:text-xs placeholder:text-xs w-full"
          />
        </div>

        {/* Action Buttons: Tambah Warga, Import Warga, Download Sasaran, Laporan */}
        <div className="grid grid-cols-2 xl:flex xl:items-center gap-2 shrink-0">
          {/* Tambah Warga — Primary pill button (§4.1, _Global/03.md §18.6) */}
          <Button
            type="button"
            id="tambah-warga-btn"
            variant="default"
            size="sm"
            onClick={onTambahWargaClick}
            className="flex items-center justify-center gap-1.5 shadow-sm whitespace-nowrap w-full xl:w-[152px]"
          >
            <UserPlus className="h-4 w-4 stroke-[2]" />
            <span>Tambah Warga</span>
          </Button>

          {/* Import Warga (§4.1) */}
          <Button
            type="button"
            id="import-warga-btn"
            variant="outline"
            size="sm"
            onClick={onImportWargaClick}
            className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap w-full xl:w-[152px]"
          >
            <Upload className="h-4 w-4 stroke-[1.75]" />
            <span>Import Warga</span>
          </Button>

          {/* Download Sasaran — wizard 5 langkah (Sasaran → Status Keaktifan → Domisili → RW → Format) */}
          <Button
            type="button"
            id="download-sasaran-btn"
            variant="outline"
            size="sm"
            onClick={onDownloadSasaranClick}
            className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap w-full xl:w-[152px]"
          >
            <FileDown className="h-4 w-4 stroke-[1.75]" />
            <span>Download Sasaran</span>
          </Button>

          {/* Laporan — wizard 3 langkah (Ekspor Excel Terpadu Kluster 2 & Kluster 3) */}
          <Button
            type="button"
            id="laporan-btn"
            variant="outline"
            size="sm"
            onClick={onLaporanClick}
            className="flex items-center justify-center gap-1.5 text-gray-700 hover:text-green-700 hover:border-green-300 whitespace-nowrap w-full xl:w-[152px]"
          >
            <FileSpreadsheet className="h-4 w-4 stroke-[1.75]" />
            <span>Laporan</span>
          </Button>
        </div>
      </div>

      {/* ── Bottom Bar: Filters & Sorting (§4.1, §5.1, §5.2) ── */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 pt-2 border-t border-gray-100">
        {/* 1. Filter Domisili (di sebelah kiri kotak filter wilayah RW) */}
        <div className="flex flex-col space-y-1 min-w-0">
          <label
            htmlFor="dropdown-domisili"
            className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
          >
            <Home className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>Domisili</span>
          </label>
          <div className="group relative w-full min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                domisili === "Warga Asli" && "border-green-200 bg-green-50/20 text-green-800 font-medium",
              )}
            >
              <span className="truncate">{selectedDomisiliLabel}</span>
            </div>
            <ChevronDown
              className={cn(
                "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                domisili === "Warga Asli" ? "text-green-700" : "text-gray-400",
              )}
            />
            <select
              id="dropdown-domisili"
              value={domisili}
              aria-label="Filter berdasarkan domisili"
              onChange={(e) => onDomisiliChange?.(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {DOMISILI_FILTER_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="text-center font-roboto text-xs"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px", textAlign: "center" }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 2. Dropdown RW (§4.1) */}
        <div className="flex flex-col space-y-1 min-w-0">
          <label
            htmlFor="dropdown-rw"
            className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
          >
            <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>Wilayah RW</span>
          </label>
          <div className="group relative w-full min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
              )}
            >
              <span className="truncate">{selectedRwLabel}</span>
            </div>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 text-gray-400 z-10" />
            <select
              id="dropdown-rw"
              value={rw}
              aria-label="Filter berdasarkan wilayah RW"
              onChange={(e) => onRwChange(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {RW_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="text-center font-roboto text-xs"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px", textAlign: "center" }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3. Dropdown Sasaran Individu (§4.1) */}
        <div className="flex flex-col space-y-1 min-w-0">
          <label
            htmlFor="dropdown-sasaran"
            className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
          >
            <Users className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>Sasaran</span>
          </label>
          <div className="group relative w-full min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
              )}
            >
              <span className="truncate">{selectedSasaranLabel}</span>
            </div>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 text-gray-400 z-10" />
            <select
              id="dropdown-sasaran"
              value={sasaran}
              aria-label="Filter berdasarkan sasaran"
              onChange={(e) => onSasaranChange(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {SASARAN_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="text-center font-roboto text-xs"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px", textAlign: "center" }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 4. Filter Status Keaktifan Warga (§4.1, §5.1, §5.2 default Aktif) */}
        <div className="flex flex-col space-y-1 min-w-0">
          <label
            htmlFor="filter-status-keaktifan"
            className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
          >
            <Filter className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>Status Keaktifan</span>
          </label>
          <div className="group relative w-full min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                statusKeaktifan === "Aktif" && "border-green-200 bg-green-50/20 text-green-800 font-medium",
              )}
            >
              <span className="truncate">{selectedStatusKeaktifanLabel}</span>
            </div>
            <ChevronDown
              className={cn(
                "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 transition-colors z-10",
                statusKeaktifan === "Aktif" ? "text-green-700" : "text-gray-400",
              )}
            />
            <select
              id="filter-status-keaktifan"
              value={statusKeaktifan}
              aria-label="Filter berdasarkan status keaktifan"
              onChange={(e) => onStatusKeaktifanChange(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {STATUS_KEAKTIFAN_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="text-center font-roboto text-xs"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px", textAlign: "center" }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 5. Sorting (§4.1: A-Z, Z-A, baru-lama, lama-baru) */}
        <div className="col-span-2 sm:col-span-1 flex flex-col space-y-1 min-w-0">
          <label
            htmlFor="dropdown-sorting"
            className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
          >
            <ArrowUpDown className="h-3.5 w-3.5 text-gray-400 shrink-0" />
            <span>Urutkan</span>
          </label>
          <div className="group relative w-full min-w-0">
            <div
              className={cn(
                "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
              )}
            >
              <span className="truncate">{selectedSortLabel}</span>
            </div>
            <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 text-gray-400 z-10" />
            <select
              id="dropdown-sorting"
              value={sort}
              aria-label="Urutkan data warga"
              onChange={(e) => onSortChange(e.target.value)}
              style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px" }}
              className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
            >
              {SORT_OPTIONS.map((opt) => (
                <option
                  key={opt.value}
                  value={opt.value}
                  className="text-center font-roboto text-xs"
                  style={{ fontFamily: "var(--font-roboto), Roboto, sans-serif", fontSize: "12px", textAlign: "center" }}
                >
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>
    </div>
  );
}
