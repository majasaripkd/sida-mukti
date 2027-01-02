'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Search,
  ArrowUpDown,
  CheckCircle2,
  User,
  FileDown,
  Check,
  Download,
  MessageSquare,
  ArrowLeft,
  Lock,
  Home,
  MapPin,
  ChevronDown,
  RotateCcw,
  X
} from 'lucide-react';
import type { WargaBelumSkriningItem } from '@/server/bidan-dashboard';
import { useWilayahOptions } from '@/hooks/use-wilayah-options';
import {
  buildRtFilterOptions,
  formatRwLabel,
  matchesRtRwFilter,
  normalizeKodeWilayah,
  sortKodeWilayah,
  type WilayahOptionsPayload,
} from '@/lib/wilayah-config';
import { CardGrid } from '@/components/ui/card-grid';
import { DataCard } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { OP_REVEAL_DELAY, revealStyle } from '@/components/ui/stagger';
import { isMobileOrTabletDevice } from '@/lib/pdf';
import { cn, formatJenisKelamin } from '@/lib/utils';
import {
  generateHtmlDokumenPdf,
  generatePdfBinary,
  formatFilenameWargaBelumSkrining,
  formatFilenameWargaBelumSkriningSemuaRw,
  formatSubjudulRwWargaBelumSkrining,
  resolveRwFromJadwalPosyandu,
  unduhDokumenPdfLokal,
  sanitizeNik,
  formatJenisKelaminPdf,
  type DokumenPdfPosyandu,
  type UkuranKertasPdf,
  type NilaiRwValid
} from '@/lib/pdf';

interface BidanUnscreenedCitizensProps {
  daftarWarga: WargaBelumSkriningItem[];
  daftarRw: string[];
  wilayahOptions?: WilayahOptionsPayload | null;
  namaBidan?: string;
  /** Kontrol state eksternal opsional untuk modal ekspor PDF (mis. dipicu dari MenuHeaderCard). */
  isExportModalOpen?: boolean;
  /** Callback saat status buka/tutup modal ekspor PDF berubah. */
  onExportModalOpenChange?: (open: boolean) => void;
  /** Sembunyikan tombol Ekspor PDF bawaan jika pemicu sudah dirender di header halaman. */
  hideExportButton?: boolean;
}

type SortOption = 'A-Z' | 'Z-A' | 'Baru-Lama' | 'Lama-Baru';

const SORT_LABELS: Record<SortOption, string> = {
  'A-Z': 'Nama A-Z',
  'Z-A': 'Nama Z-A',
  'Baru-Lama': 'Terbaru Ditambahkan',
  'Lama-Baru': 'Terlama Ditambahkan'
};

const PAGE_CHUNK_SIZE = 16;
const MODAL_DOMISILI_OPTIONS = ['Semua Domisili', 'Warga Asli', 'Warga Luar'] as const;
const MODAL_UKURAN_OPTIONS: UkuranKertasPdf[] = ['A4', 'A5'];

export function BidanUnscreenedCitizens({
  daftarWarga,
  daftarRw,
  wilayahOptions: initialWilayahOptions,
  namaBidan,
  isExportModalOpen: controlledExportModalOpen,
  onExportModalOpenChange,
  hideExportButton = false
}: Readonly<BidanUnscreenedCitizensProps>) {
  const { wilayah: fetchedWilayahOptions } = useWilayahOptions({
    initialData: initialWilayahOptions ?? undefined,
  });
  const activeWilayahOptions = fetchedWilayahOptions || initialWilayahOptions;

  // State untuk kontrol (§11)
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedDomisili, setSelectedDomisili] = useState<string>('Semua Domisili');
  const [selectedRw, setSelectedRw] = useState<string>('SEMUA');
  const [selectedRt, setSelectedRt] = useState<string>('');
  const [selectedSort, setSelectedSort] = useState<SortOption>('A-Z');

  // State untuk Modal Ekspor PDF Baru (mendukung mode terkontrol & mandiri)
  const [internalExportModalOpen, setInternalExportModalOpen] = useState(false);
  const isControlledExportModal = typeof controlledExportModalOpen === 'boolean';
  const isExportModalOpen = isControlledExportModal
    ? controlledExportModalOpen
    : internalExportModalOpen;
  const setExportModalOpen = useCallback(
    (open: boolean) => {
      if (!isControlledExportModal) {
        setInternalExportModalOpen(open);
      }
      onExportModalOpenChange?.(open);
    },
    [isControlledExportModal, onExportModalOpenChange]
  );
  const [selectedModalDomisili, setSelectedModalDomisili] = useState<string | null>(null);
  const [selectedModalRw, setSelectedModalRw] = useState<string | null>(null);
  const [selectedModalUkuran, setSelectedModalUkuran] = useState<UkuranKertasPdf | null>(null);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  // Lock body scroll saat modal ekspor terbuka
  useEffect(() => {
    if (isExportModalOpen) {
      const orig = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = orig;
      };
    }
  }, [isExportModalOpen]);

  // State untuk Infinite Scroll (§13.1)
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_CHUNK_SIZE);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);

  // Debounce 350ms untuk kolom pencarian (§11.1)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Reset pagination saat filter / search / sort berubah
  useEffect(() => {
    setVisibleCount(PAGE_CHUNK_SIZE);
  }, [debouncedSearch, selectedDomisili, selectedRw, selectedRt, selectedSort]);

  // Daftar pilihan RW dinamis dari server (tanpa filter ulang hardcode 01–05)
  const rwList = useMemo(() => {
    const codeSet = new Set<string>();
    if (daftarRw && daftarRw.length > 0) {
      daftarRw.forEach((rw) => {
        const code = normalizeKodeWilayah(rw);
        if (code) codeSet.add(code);
      });
    }
    activeWilayahOptions.active_rw_codes.forEach((code) => codeSet.add(code));
    if (codeSet.size === 0) {
      return ['RW 01', 'RW 02', 'RW 03', 'RW 04', 'RW 05'];
    }
    return sortKodeWilayah(codeSet).map((code) => formatRwLabel(code));
  }, [daftarRw, activeWilayahOptions]);

  const rtFilterOptions = useMemo(
    () =>
      buildRtFilterOptions(activeWilayahOptions, selectedRw, {
        allValue: '',
        allLabel: 'Semua RT',
      }),
    [activeWilayahOptions, selectedRw],
  );

  const modalRwOptions = useMemo(() => ['Semua RW', ...rwList], [rwList]);

  // Jaga selectedRw & selectedRt agar tetap valid saat daftar wilayah diperbarui
  useEffect(() => {
    if (selectedRw !== 'SEMUA' && !rwList.includes(selectedRw)) {
      setSelectedRw('SEMUA');
      setSelectedRt('');
      return;
    }
    if (selectedRt && !rtFilterOptions.some((opt) => opt.value === selectedRt)) {
      setSelectedRt('');
    }
  }, [selectedRw, selectedRt, rwList, rtFilterOptions]);

  // Filtering & Sorting untuk tampilan dashboard (§11.1, §11.2, §11.3)
  const filteredAndSortedWarga = useMemo(() => {
    let result = [...daftarWarga];

    // 1. Filter Domisili (Semua Domisili / Warga Asli / Warga Luar)
    if (selectedDomisili && selectedDomisili !== 'Semua Domisili') {
      result = result.filter((w) => (w.domisili || 'Warga Asli') === selectedDomisili);
    }

    // 2. Filter RW & RT secara presisi (bukan pencocokan substring longgar)
    if (selectedRw !== 'SEMUA' || selectedRt) {
      result = result.filter((w) =>
        matchesRtRwFilter(w.rt_rw, selectedRw, selectedRt),
      );
    }

    // 3. Prefix Search (starts with, case-insensitive) nama / NIK / no_kk (§11.1)
    if (debouncedSearch) {
      const q = debouncedSearch.toLowerCase();
      result = result.filter(
        (w) =>
          w.nama.toLowerCase().startsWith(q) ||
          w.nik.toLowerCase().startsWith(q) ||
          Boolean(w.no_kk && w.no_kk.toLowerCase().startsWith(q))
      );
    }

    // 4. Sorting deterministik (§11.3)
    result.sort((a, b) => {
      if (selectedSort === 'A-Z') {
        return a.nama.localeCompare(b.nama, 'id') || a.id - b.id;
      }
      if (selectedSort === 'Z-A') {
        return b.nama.localeCompare(a.nama, 'id') || b.id - a.id;
      }
      if (selectedSort === 'Baru-Lama') {
        const timeDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        return timeDiff !== 0 ? timeDiff : b.id - a.id;
      }
      if (selectedSort === 'Lama-Baru') {
        const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return timeDiff !== 0 ? timeDiff : a.id - b.id;
      }
      return a.id - b.id;
    });

    return result;
  }, [daftarWarga, debouncedSearch, selectedDomisili, selectedRw, selectedRt, selectedSort]);

  // Visible items untuk infinite scroll (§13.1)
  const visibleWarga = useMemo(() => {
    return filteredAndSortedWarga.slice(0, visibleCount);
  }, [filteredAndSortedWarga, visibleCount]);

  const hasMore = visibleCount < filteredAndSortedWarga.length;

  const handleLoadMore = useCallback(() => {
    if (hasMore && !isLoadingMore) {
      setIsLoadingMore(true);
      setTimeout(() => {
        setVisibleCount((prev) => Math.min(prev + PAGE_CHUNK_SIZE, filteredAndSortedWarga.length));
        setIsLoadingMore(false);
      }, 150);
    }
  }, [hasMore, isLoadingMore, filteredAndSortedWarga.length]);

  // ─── LOGIKA POP-UP CARD EKSPOR PDF ──────────────────────────────────────────

  // Toggle pilihan Domisili (Langkah 1)
  const handleToggleDomisili = (dom: string) => {
    if (selectedModalDomisili === dom) {
      // Toggle off / deselect
      setSelectedModalDomisili(null);
      setSelectedModalRw(null); // Opsi tahap berikutnya otomatis kembali ke nonaktif / terkunci
      setSelectedModalUkuran(null);
    } else {
      setSelectedModalDomisili(dom);
    }
  };

  // Toggle pilihan RW (Langkah 2)
  const handleToggleRw = (rw: string) => {
    if (!selectedModalDomisili) return; // Hanya bisa dipilih setelah domisili dipilih
    if (selectedModalRw === rw) {
      // Toggle off / deselect
      setSelectedModalRw(null);
      setSelectedModalUkuran(null); // Opsi tahap berikutnya otomatis kembali ke nonaktif / terkunci
    } else {
      setSelectedModalRw(rw);
    }
  };

  // Toggle pilihan Ukuran Kertas (Langkah 3)
  const handleToggleUkuran = (ukuran: UkuranKertasPdf) => {
    if (!selectedModalDomisili || !selectedModalRw) return; // Hanya bisa dipilih setelah domisili dan wilayah RW dipilih
    if (selectedModalUkuran === ukuran) {
      // Toggle off / deselect
      setSelectedModalUkuran(null);
    } else {
      setSelectedModalUkuran(ukuran);
    }
  };

  // Tutup modal dan reset seluruh pilihan (Langkah 4 - Tombol Kembali)
  const handleCloseModal = () => {
    setExportModalOpen(false);
    setSelectedModalDomisili(null);
    setSelectedModalRw(null);
    setSelectedModalUkuran(null);
  };

  // Status filter/pencarian aktif & aksi reset
  const hasActiveSearch = searchTerm.trim().length > 0;
  const hasActiveFilter =
    selectedDomisili !== 'Semua Domisili' ||
    selectedRw !== 'SEMUA' ||
    selectedRt !== '';
  const isFilteredOrSearched = debouncedSearch.length > 0 || hasActiveFilter;
  const showResetFilter = hasActiveSearch || isFilteredOrSearched;
  const formattedTotalCount = daftarWarga.length.toLocaleString('id-ID');
  const formattedFilteredCount = filteredAndSortedWarga.length.toLocaleString('id-ID');
  const countLabel = isFilteredOrSearched
    ? `${formattedFilteredCount} dari ${formattedTotalCount} warga`
    : `${formattedTotalCount} warga`;

  const handleResetFilters = useCallback(() => {
    setSearchTerm('');
    setDebouncedSearch('');
    setSelectedDomisili('Semua Domisili');
    setSelectedRw('SEMUA');
    setSelectedRt('');
  }, []);

  // Status ketersediaan tombol aksi ekspor (Wajib pilih Domisili, RW dan ukuran kertas secara berurutan)
  const isExportEnabled = Boolean(selectedModalDomisili && selectedModalRw && selectedModalUkuran);

  // Generator Dokumen PDF Terisolasi Berdasarkan Pilihan Modal
  const buildExportDocument = (domisili: string, rw: string, ukuran: UkuranKertasPdf) => {
    const isSemuaRw = !rw || rw === 'SEMUA' || rw === 'Semua RW';
    const isSemuaDomisili = !domisili || domisili === 'SEMUA' || domisili === 'Semua Domisili';
    const currentYear = new Intl.DateTimeFormat('id-ID', {
      year: 'numeric',
      timeZone: 'Asia/Jakarta'
    }).format(new Date());

    let filename: string;
    let subjudulRw: string;

    if (isSemuaRw) {
      filename = formatFilenameWargaBelumSkriningSemuaRw(currentYear);
      subjudulRw = formatSubjudulRwWargaBelumSkrining('SEMUA');
    } else {
      let rwVal: NilaiRwValid = '01';
      try {
        const rwDigits = rw.replace(/\D/g, '').padStart(2, '0');
        rwVal = resolveRwFromJadwalPosyandu(rwDigits);
      } catch {
        rwVal = '01';
      }
      filename = formatFilenameWargaBelumSkrining(rwVal, currentYear);
      subjudulRw = formatSubjudulRwWargaBelumSkrining(rw);
    }

    if (!isSemuaDomisili) {
      subjudulRw = `${subjudulRw} • ${domisili}`;
    }

    // Filter data warga khusus untuk Domisili dan RW yang dipilih di modal
    let wargaList = [...daftarWarga];
    if (!isSemuaDomisili) {
      wargaList = wargaList.filter((w) => (w.domisili || 'Warga Asli') === domisili);
    }
    if (!isSemuaRw) {
      wargaList = wargaList.filter((w) => matchesRtRwFilter(w.rt_rw, rw, null));
    }

    // Urutkan data secara deterministik mengikuti urutan aktif
    wargaList.sort((a, b) => {
      if (selectedSort === 'A-Z') {
        return a.nama.localeCompare(b.nama, 'id') || a.id - b.id;
      }
      if (selectedSort === 'Z-A') {
        return b.nama.localeCompare(a.nama, 'id') || b.id - a.id;
      }
      if (selectedSort === 'Baru-Lama') {
        const timeDiff = new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        return timeDiff !== 0 ? timeDiff : b.id - a.id;
      }
      if (selectedSort === 'Lama-Baru') {
        const timeDiff = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return timeDiff !== 0 ? timeDiff : a.id - b.id;
      }
      return a.id - b.id;
    });

    const doc: DokumenPdfPosyandu = {
      ukuran_kertas: ukuran,
      judul_dokumen: 'DAFTAR WARGA BELUM MELAKUKAN SKRINING',
      subjudul: subjudulRw,
      layout: 'warga_belum_skrining',
      isi_utama: {
        tipe: 'tabel',
        headers: ['No', 'NIK', 'Nama', 'Jenis Kelamin', 'RT/RW', 'Domisili', 'No. KK'],
        rows: wargaList.map((w, idx) => [
          idx + 1,
          sanitizeNik(w.nik),
          w.nama,
          formatJenisKelaminPdf(w.jenis_kelamin),
          w.rt_rw,
          w.domisili || 'Warga Asli',
          w.no_kk || '-'
        ]),
        alignCols: ['center', 'center', 'center', 'center', 'center', 'center', 'center']
      },
      nama_bidan: namaBidan || 'Bidan Desa Sida Mukti',
      waktu_ekspor: new Date()
    };

    const html = generateHtmlDokumenPdf(doc);
    const pdfBytes = generatePdfBinary(doc);
    return { doc, filename, html, pdfBytes };
  };

  // Eksekusi aksi Unduh PDF secara instan
  const handleUnduhAction = () => {
    if (!selectedModalDomisili || !selectedModalRw || !selectedModalUkuran) return;
    const { filename, pdfBytes } = buildExportDocument(selectedModalDomisili, selectedModalRw, selectedModalUkuran);
    unduhDokumenPdfLokal({ filename, data: pdfBytes });
  };

  // Eksekusi aksi WhatsApp secara instan dengan melampirkan berkas PDF langsung tanpa teks pesan
  const handleWhatsAppAction = async () => {
    if (!selectedModalDomisili || !selectedModalRw || !selectedModalUkuran) return;
    const { filename, pdfBytes } = buildExportDocument(selectedModalDomisili, selectedModalRw, selectedModalUkuran);

    try {
      const pdfBlob = new Blob([pdfBytes as unknown as BlobPart], { type: 'application/pdf' });
      const pdfFile = new File([pdfBlob], filename, { type: 'application/pdf' });

      // Gunakan Web Share API jika browser mendukung berbagi berkas PDF langsung ke WhatsApp
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [pdfFile] })
      ) {
        // Lampirkan HANYA berkas PDF tanpa teks pesan apapun
        await navigator.share({
          files: [pdfFile]
        });
        return;
      }
    } catch (err: unknown) {
      // Jika pengguna membatalkan dialog share (AbortError), hentikan tanpa error
      if (err instanceof Error && err.name === 'AbortError') {
        return;
      }
    }

    // Fallback jika Web Share API tidak didukung pada browser:
    // Buka aplikasi WhatsApp di mobile/tablet atau WhatsApp Web di desktop.
    if (isMobileOrTabletDevice()) {
      window.location.href = 'whatsapp://send';
    } else if (typeof window.open === 'function') {
      window.open('https://web.whatsapp.com', '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <section aria-label="Daftar Warga Belum Melakukan Skrining" className="space-y-4">
      {/* ─── KARTU KONTROL PENCARIAN & FILTER (§11 & §17.4) ─── */}
      {daftarWarga.length > 0 && (
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal flex flex-col gap-3.5 rounded-2xl border border-gray-100/90 bg-white p-4 shadow-sm"
        >
          {/* Baris 1: Kolom Pencarian + Indikator Jumlah Kontekstual + Reset Filter (kondisional) */}
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
            <div className="relative w-full min-w-0 sm:flex-1">
              <Search
                size={16}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                id="search-warga-input"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari nama, NIK, No. KK"
                className="h-9 w-full rounded-lg border border-gray-200 bg-background pl-9 pr-9 text-xs text-foreground placeholder:text-xs placeholder:text-muted-foreground focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all [&::-webkit-search-cancel-button]:hidden"
              />
              {searchTerm.length > 0 && (
                <button
                  type="button"
                  id="search-warga-clear-btn"
                  onClick={() => setSearchTerm('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 flex h-5 w-5 items-center justify-center rounded-full text-muted-foreground transition-all hover:bg-gray-100 hover:text-foreground active:scale-90 focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <X size={13} aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 sm:justify-end sm:shrink-0">
              <span
                data-testid="indikator-jumlah-warga"
                className="inline-flex h-9 items-center rounded-lg border border-gray-200/80 bg-muted/60 px-3 text-xs font-semibold text-gray-700 tabular-nums whitespace-nowrap"
              >
                {countLabel}
              </span>

              {showResetFilter && (
                <Button
                  type="button"
                  id="btn-reset-filter-warga-belum-skrining"
                  variant="outline"
                  size="sm"
                  onClick={handleResetFilters}
                  className="h-9 rounded-lg border-gray-200 px-3 text-xs font-medium text-gray-700 hover:border-green-300 hover:bg-green-50/40 hover:text-green-800 whitespace-nowrap gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Reset filter</span>
                </Button>
              )}

              {!hideExportButton && (
                <div
                  id="ekspor-pdf-wrapper"
                  data-testid="pemicu-ekspor-pdf-root"
                  className="w-full sm:w-auto shrink-0"
                >
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    onClick={() => setExportModalOpen(true)}
                    className="flex items-center justify-center gap-2 font-medium shadow-sm transition-all cursor-pointer h-9 w-full sm:w-auto rounded-lg px-3.5 text-xs sm:text-xs whitespace-nowrap"
                    data-testid="tombol-ekspor-pdf"
                    aria-haspopup="dialog"
                    aria-expanded={isExportModalOpen}
                  >
                    <FileDown className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Ekspor PDF</span>
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Baris 2: 4 Filter & Urutkan (Domisili → Wilayah RW → Wilayah RT → Urutkan) */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-3 border-t border-gray-100">
            {/* 1. Filter Dropdown Domisili */}
            <div className="col-span-2 sm:col-span-1 flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="filter-domisili-select"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Home
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    selectedDomisili !== 'Semua Domisili' ? 'text-green-700' : 'text-gray-400',
                  )}
                  aria-hidden="true"
                />
                <span>Domisili</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    'flex items-center justify-between gap-1 min-h-9 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-roboto font-medium text-gray-800 pointer-events-none transition-all duration-200 ease-in-out',
                    'group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20',
                    selectedDomisili !== 'Semua Domisili' && 'border-green-200 bg-green-50/20 text-green-800',
                  )}
                >
                  <span className="hidden xl:block w-3.5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 text-center leading-tight whitespace-normal">
                    {selectedDomisili}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      'shrink-0 transition-colors',
                      selectedDomisili !== 'Semua Domisili' ? 'text-green-700' : 'text-gray-400',
                    )}
                    aria-hidden="true"
                  />
                </div>
                <select
                  id="filter-domisili-select"
                  value={selectedDomisili}
                  aria-label="Filter berdasarkan domisili"
                  onChange={(e) => setSelectedDomisili(e.target.value)}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  <option value="Semua Domisili" className="text-center font-roboto text-xs">Semua Domisili</option>
                  <option value="Warga Asli" className="text-center font-roboto text-xs">Warga Asli</option>
                  <option value="Warga Luar" className="text-center font-roboto text-xs">Warga Luar</option>
                </select>
              </div>
            </div>

            {/* 2. Filter Dropdown Wilayah RW */}
            <div className="col-span-1 flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="filter-rw-select"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    selectedRw !== 'SEMUA' ? 'text-green-700' : 'text-gray-400',
                  )}
                  aria-hidden="true"
                />
                <span>Wilayah RW</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    'flex items-center justify-between gap-1 min-h-9 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-roboto font-medium text-gray-800 pointer-events-none transition-all duration-200 ease-in-out',
                    'group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20',
                    selectedRw !== 'SEMUA' && 'border-green-200 bg-green-50/20 text-green-800',
                  )}
                >
                  <span className="hidden xl:block w-3.5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 text-center leading-tight whitespace-normal">
                    {selectedRw === 'SEMUA' ? 'Semua RW' : selectedRw}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      'shrink-0 transition-colors',
                      selectedRw !== 'SEMUA' ? 'text-green-700' : 'text-gray-400',
                    )}
                    aria-hidden="true"
                  />
                </div>
                <select
                  id="filter-rw-select"
                  value={selectedRw}
                  aria-label="Filter berdasarkan RW"
                  onChange={(e) => {
                    const nextRw = e.target.value;
                    setSelectedRw(nextRw);
                    if (selectedRt) {
                      const validRts = buildRtFilterOptions(activeWilayahOptions, nextRw);
                      if (!validRts.some((opt) => opt.value === selectedRt)) {
                        setSelectedRt('');
                      }
                    }
                  }}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  <option value="SEMUA" className="text-center font-roboto text-xs">Semua RW</option>
                  {rwList.map((rw) => (
                    <option key={rw} value={rw} className="text-center font-roboto text-xs">
                      {rw}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Filter Dropdown Wilayah RT (Berjenjang mengikuti RW) */}
            <div className="col-span-1 flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="filter-rt-select"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin
                  className={cn(
                    'h-3.5 w-3.5 shrink-0',
                    selectedRt !== '' ? 'text-green-700' : 'text-gray-400',
                  )}
                  aria-hidden="true"
                />
                <span>Wilayah RT</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    'flex items-center justify-between gap-1 min-h-9 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-roboto font-medium text-gray-800 pointer-events-none transition-all duration-200 ease-in-out',
                    'group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20',
                    selectedRt !== '' && 'border-green-200 bg-green-50/20 text-green-800',
                  )}
                >
                  <span className="hidden xl:block w-3.5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 text-center leading-tight whitespace-normal">
                    {selectedRt ? `RT ${selectedRt}` : 'Semua RT'}
                  </span>
                  <ChevronDown
                    size={14}
                    className={cn(
                      'shrink-0 transition-colors',
                      selectedRt !== '' ? 'text-green-700' : 'text-gray-400',
                    )}
                    aria-hidden="true"
                  />
                </div>
                <select
                  id="filter-rt-select"
                  value={selectedRt}
                  aria-label="Filter berdasarkan RT"
                  onChange={(e) => setSelectedRt(e.target.value)}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtFilterOptions.map((opt) => (
                    <option key={opt.value} value={opt.value} className="text-center font-roboto text-xs">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 4. Filter Urutkan */}
            <div className="col-span-2 sm:col-span-1 flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="sort-warga-select"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-gray-400" aria-hidden="true" />
                <span>Urutkan</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    'flex items-center justify-between gap-1 min-h-9 w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-roboto font-medium text-gray-800 pointer-events-none transition-all duration-200 ease-in-out',
                    'group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20',
                  )}
                >
                  <span className="hidden xl:block w-3.5 shrink-0" aria-hidden="true" />
                  <span className="flex-1 text-center leading-tight whitespace-normal">
                    {SORT_LABELS[selectedSort]}
                  </span>
                  <ChevronDown
                    size={14}
                    className="shrink-0 text-gray-400"
                    aria-hidden="true"
                  />
                </div>
                <select
                  id="sort-warga-select"
                  value={selectedSort}
                  aria-label="Urutkan data warga"
                  onChange={(e) => setSelectedSort(e.target.value as SortOption)}
                  style={{ fontFamily: 'var(--font-roboto), Roboto, sans-serif', fontSize: '12px' }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  <option value="A-Z" className="text-center font-roboto text-xs">Nama A-Z</option>
                  <option value="Z-A" className="text-center font-roboto text-xs">Nama Z-A</option>
                  <option value="Baru-Lama" className="text-center font-roboto text-xs">Terbaru Ditambahkan</option>
                  <option value="Lama-Baru" className="text-center font-roboto text-xs">Terlama Ditambahkan</option>
                </select>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL POP-UP CARD EKSPOR PDF DENGAN BACKDROP BLUR ─── */}
      {isMounted && isExportModalOpen && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-ekspor-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          {/* Backdrop Blur */}
          <div
            className="fixed inset-0 bg-slate-900/50 backdrop-blur-md transition-opacity duration-200"
            aria-hidden="true"
          />

          {/* Pop-up Card */}
          <div className="relative z-50 w-full max-w-lg rounded-2xl bg-card border border-border/80 shadow-2xl p-6 sm:p-7 space-y-6 text-card-foreground animate-in fade-in zoom-in-95 duration-200">
            {/* Header */}
            <div className="border-b border-border pb-4">
              <h3 id="modal-ekspor-title" className="text-base sm:text-lg font-bold text-foreground">
                Ekspor Dokumen PDF
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Daftar Warga Belum Melakukan Skrining Kesehatan
              </p>
            </div>

            {/* Body: Sequential Steps */}
            <div className="space-y-5">
              {/* Langkah 1: Pilihan Domisili */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold dark:bg-emerald-950 dark:text-emerald-300">
                      1
                    </span>
                    <span>Pilih Domisili</span>
                  </label>
                  {selectedModalDomisili && (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      Terpilih: {selectedModalDomisili}
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {MODAL_DOMISILI_OPTIONS.map((dom) => {
                    const isSelected = selectedModalDomisili === dom;
                    return (
                      <button
                        key={dom}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        onClick={() => handleToggleDomisili(dom)}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-200 cursor-pointer select-none',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1',
                          isSelected
                            ? 'bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 active:scale-95'
                            : 'bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-200/80 hover:text-slate-900 active:scale-95 dark:bg-muted dark:text-slate-200 dark:border-border'
                        )}
                      >
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                        )}
                        <span>{dom}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Langkah 2: Pilihan Wilayah RW */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold transition-colors',
                        selectedModalDomisili
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      2
                    </span>
                    <span className={!selectedModalDomisili ? 'text-muted-foreground' : 'text-foreground'}>
                      Pilih Wilayah RW
                    </span>
                  </label>
                  {!selectedModalDomisili ? (
                    <span className="text-[11px] text-muted-foreground italic flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      Pilih domisili terlebih dahulu
                    </span>
                  ) : selectedModalRw ? (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      Terpilih: {selectedModalRw}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {modalRwOptions.map((rw) => {
                    const isSelected = selectedModalRw === rw;
                    const isDisabled = !selectedModalDomisili;
                    return (
                      <button
                        key={rw}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        disabled={isDisabled}
                        onClick={() => handleToggleRw(rw)}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-200 select-none',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1',
                          isDisabled &&
                          'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-muted/40 text-slate-400 border border-dashed border-slate-300 dark:border-border/40 pointer-events-none',
                          !isDisabled &&
                          isSelected &&
                          'bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 active:scale-95 cursor-pointer',
                          !isDisabled &&
                          !isSelected &&
                          'bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-200/80 hover:text-slate-900 active:scale-95 cursor-pointer dark:bg-muted dark:text-slate-200 dark:border-border'
                        )}
                      >
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                        )}
                        <span>{rw}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Langkah 3: Pilihan Ukuran Kertas */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-2">
                    <span
                      className={cn(
                        'flex h-5 w-5 items-center justify-center rounded-full text-xs font-bold transition-colors',
                        selectedModalRw
                          ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      3
                    </span>
                    <span className={!selectedModalRw ? 'text-muted-foreground' : 'text-foreground'}>
                      Pilih Ukuran Kertas
                    </span>
                  </label>
                  {!selectedModalRw ? (
                    <span className="text-[11px] text-muted-foreground italic flex items-center gap-1">
                      <Lock className="w-3 h-3 shrink-0" />
                      Pilih RW terlebih dahulu
                    </span>
                  ) : selectedModalUkuran ? (
                    <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                      Terpilih: {selectedModalUkuran}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  {MODAL_UKURAN_OPTIONS.map((ukuran) => {
                    const isSelected = selectedModalUkuran === ukuran;
                    const isDisabled = !selectedModalRw;
                    return (
                      <button
                        key={ukuran}
                        type="button"
                        role="checkbox"
                        aria-checked={isSelected}
                        disabled={isDisabled}
                        onClick={() => handleToggleUkuran(ukuran)}
                        className={cn(
                          'inline-flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 text-xs sm:text-sm font-semibold transition-all duration-200 select-none',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-1',
                          isDisabled &&
                          'opacity-40 cursor-not-allowed bg-slate-100 dark:bg-muted/40 text-slate-400 border border-dashed border-slate-300 dark:border-border/40 pointer-events-none',
                          !isDisabled &&
                          isSelected &&
                          'bg-emerald-600 text-white border border-emerald-600 shadow-xs hover:bg-emerald-700 active:scale-95 cursor-pointer',
                          !isDisabled &&
                          !isSelected &&
                          'bg-slate-100 text-slate-700 border border-slate-200/90 hover:bg-slate-200/80 hover:text-slate-900 active:scale-95 cursor-pointer dark:bg-muted dark:text-slate-200 dark:border-border'
                        )}
                      >
                        {isSelected && (
                          <Check className="w-3.5 h-3.5 stroke-[2.5] shrink-0" aria-hidden="true" />
                        )}
                        <span>{ukuran}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Langkah 4: Pilihan Aksi (Kembali, WhatsApp, Unduh PDF bersebelahan) */}
            <div className="pt-4 border-t border-border flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleCloseModal}
                className="w-full sm:w-auto flex items-center justify-center gap-1.5 border-input text-foreground hover:bg-muted font-medium text-xs sm:text-sm cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 shrink-0" />
                <span>Kembali</span>
              </Button>

              <div className="flex items-center gap-2.5 w-full sm:w-auto">
                <Button
                  type="button"
                  disabled={!isExportEnabled}
                  onClick={handleWhatsAppAction}
                  className={cn(
                    'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all',
                    'bg-[#25D366] hover:bg-[#20ba59] text-white',
                    !isExportEnabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : 'cursor-pointer'
                  )}
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>WhatsApp</span>
                </Button>
                <Button
                  type="button"
                  disabled={!isExportEnabled}
                  onClick={handleUnduhAction}
                  className={cn(
                    'flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 text-xs sm:text-sm font-semibold shadow-xs transition-all',
                    'bg-emerald-600 hover:bg-emerald-700 text-white',
                    !isExportEnabled ? 'opacity-40 cursor-not-allowed pointer-events-none' : 'cursor-pointer'
                  )}
                >
                  <Download className="w-4 h-4 shrink-0" />
                  <span>Unduh PDF</span>
                </Button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ─── CARD VIEW / ZERO-STATE (§10, §12, §16.3, & §17.5) ─── */}
      {daftarWarga.length === 0 ? (
        /* ZERO-STATE: Semua Warga Telah Skrining (§12, §16.3, & §17.5) */
        <div
          id="zero-state-all-screened"
          style={revealStyle(255)}
          className="op-reveal flex flex-col items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50/50 p-12 text-center shadow-xs"
        >
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 mb-3">
            <CheckCircle2 size={36} />
          </div>
          <h3 className="text-lg font-bold text-emerald-800">
            Semua warga telah melakukan skrining
          </h3>
          <p className="text-xs text-emerald-700/80 mt-1 max-w-md">
            Seluruh sasaran warga aktif telah menyelesaikan proses skrining kesehatan. Tidak ada warga yang belum skrining pada periode ini.
          </p>
        </div>
      ) : filteredAndSortedWarga.length === 0 ? (
        /* Zero state untuk hasil filter pencarian tidak ditemukan */
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal flex flex-col items-center justify-center rounded-xl border border-border bg-card p-10 text-center text-muted-foreground shadow-xs"
        >
          <User size={36} className="text-muted-foreground/50 mb-2" />
          <p className="text-sm font-medium text-foreground">
            Tidak ada data warga yang sesuai
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Coba sesuaikan kata kunci pencarian atau pilihan filter domisili dan RW Anda.
          </p>
          <Button
            type="button"
            id="btn-reset-filter-empty-state"
            variant="outline"
            size="sm"
            onClick={handleResetFilters}
            className="mt-4 h-9 rounded-lg border-gray-200 px-3.5 text-xs font-medium text-gray-700 hover:border-green-300 hover:bg-green-50/40 hover:text-green-800 gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Reset filter</span>
          </Button>
        </div>
      ) : (
        /* Responsive Card View Grid & Infinite Scroll (_Global/03.md §13.1, §13.2, §14.1, §15.1, §15.3, §21.1) */
        <div id="warga-card-grid">
          <CardGrid
            onLoadMore={handleLoadMore}
            isLoading={isLoadingMore}
            hasMore={hasMore}
            baseDelayMs={245}
            batchSize={16}
            className="w-full"
          >
            {visibleWarga.map((warga) => (
              <DataCard
                key={warga.id}
                entityType="warga"
                fields={[
                  { key: 'id', label: 'ID', value: warga.id, slot: 'id' },
                  { key: 'nama', label: 'Nama', value: warga.nama, slot: 'nama' },
                  {
                    key: 'nik',
                    label: 'NIK',
                    value: warga.nik,
                    slot: 'nik',
                    isNikSementara: warga.isNikSementara
                  },
                  {
                    key: 'jenis_kelamin',
                    label: 'Jenis Kelamin',
                    value: formatJenisKelamin(warga.jenis_kelamin),
                    slot: 'jenis_kelamin'
                  },
                  { key: 'rt_rw', label: 'RT/RW', value: warga.rt_rw, slot: 'rt_rw' }
                ]}
              />
            ))}
          </CardGrid>
        </div>
      )}
    </section>
  );
}
