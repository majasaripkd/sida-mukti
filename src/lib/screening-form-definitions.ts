/**
 * Definisi Metadata Murni Formulir Skrining (Server & Client Safe — tanpa "use client")
 *
 * Single Source of Truth untuk:
 *   - Komponen edit/detail form skrining (src/components/forms/screening-edit-sections.tsx)
 *   - Tabel horizontal submenu Bidan Hasil Skrining
 *   - Generator Excel .xlsx Multi-Sheet server-side (src/server/hasil-skrining.ts)
 */

import {
  AKS_BAB_OPTIONS,
  AKS_BAK_OPTIONS,
  AKS_MEMBERSIHKAN_DIRI_OPTIONS,
  AKS_PENGGUNAAN_WC_OPTIONS,
  AKS_MAKAN_MINUM_OPTIONS,
  AKS_BERGERAK_OPTIONS,
  AKS_BERJALAN_OPTIONS,
  AKS_BERPAKAIAN_OPTIONS,
  AKS_NAIK_TURUN_TANGGA_OPTIONS,
  AKS_MANDI_OPTIONS,
} from "@/lib/validations/k3-aks";
import {
  IMT_KLASIFIKASI_K3_OPTIONS,
  TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS,
  GULA_DARAH_K3_OPTIONS,
  TES_FUNGSI_INDERA_K3_OPTIONS,
  PUMA_JENIS_KELAMIN_OPTIONS,
  PUMA_USIA_OPTIONS,
  PUMA_MEROKOK_OPTIONS,
  PUMA_YA_TIDAK_OPTIONS,
} from "@/lib/validations/k3-dewasa-lansia";
import {
  INDIKATOR_KEMAMPUAN_OPTIONS,
  INDIKATOR_GEJALA_OPTIONS,
  TES_BISIK_OPTIONS,
} from "@/lib/validations/k3-skilas";
import {
  SESUAI_KURVA_OPTIONS,
  KEK_OPTIONS,
  KONSUMSI_OPTIONS,
} from "@/lib/validations/k2-ibu-hamil";
import {
  IMT_KLASIFIKASI_OPTIONS,
  TEKANAN_DARAH_OPTIONS,
} from "@/lib/validations/k2-anak-remaja";
import type { JenisFormSkrining, KategoriPelayananSkrining, SasaranIndividu } from "@/lib/skrining";
export type FieldType = "text" | "number" | "date" | "radio" | "select" | "textarea";

export interface FieldOption {
  label: string;
  value: string | number | boolean;
}

export interface ScreeningFormFieldDef {
  key: string;
  label: string;
  type: FieldType;
  step?: string;
  suffix?: string;
  placeholder?: string;
  helperText?: string;
  options?: FieldOption[];
  dependsOn?: {
    key: string;
    value: unknown;
  };
  aliasKeys?: string[];
  disabled?: boolean;
  readOnly?: boolean;
}

export interface ScreeningFormSectionDef {
  sectionBadge: string;
  sectionTitle: string;
  description?: string;
  fields: ScreeningFormFieldDef[];
}

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM KESEHATAN JIWA
// -------------------------------------------------------------
const KJ_QUESTIONS = [
  "Apakah Anda sering merasa sakit kepala?",
  "Apakah Anda kehilangan nafsu makan?",
  "Apakah tidur Anda tidak nyenyak?",
  "Apakah Anda mudah merasa takut?",
  "Apakah Anda mengalami gangguan pencernaan?",
  "Apakah Anda merasa sulit berpikir jernih?",
  "Apakah Anda merasa tidak bahagia?",
  "Apakah Anda lebih sering menangis?",
  "Apakah Anda merasa sulit untuk menikmati aktivitas sehari-hari?",
  "Apakah Anda mengalami kesulitan untuk mengambil keputusan?",
  "Apakah aktivitas/tugas sehari-hari Anda terbengkalai?",
  "Apakah Anda merasa tidak mampu berperan dalam kehidupan ini?",
  "Apakah Anda kehilangan minat terhadap banyak hal?",
  "Apakah Anda merasa tidak berharga?",
  "Apakah Anda mempunyai Pikiran Mengakhiri Hidup?",
  "Apakah Anda merasa lelah sepanjang waktu?",
  "Apakah Anda merasa tidak enak di perut?",
  "Apakah Anda mudah lelah?",
];

const SECTIONS_KESEHATAN_JIWA: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        helperText: "Tanggal kunjungan pemeriksaan kesehatan jiwa.",
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Pertanyaan Skrining (SRQ-20 / Gejala Kesehatan Jiwa)",
    description:
      "Tanyakan keluhan atau masalah yang dirasakan sasaran selama 30 hari terakhir. Pilih 'Ya (1)' jika dirasakan, atau 'Tidak (0)' jika tidak dirasakan.",
    fields: KJ_QUESTIONS.map((q, idx) => ({
      key: `q${idx + 1}`,
      label: `${idx + 1}. ${q}`,
      type: "radio" as const,
      options: [
        { label: "Ya (1)", value: 1 },
        { label: "Tidak (0)", value: 0 },
      ],
    })),
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Edukasi dan Rujuk",
    description: "Tindak lanjut edukasi serta rujukan berdasarkan hasil evaluasi skrining jiwa.",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "edukasi_diberikan",
        label: "Tulis Edukasi yang Diberikan",
        type: "textarea",
        placeholder: "Tuliskan materi edukasi yang disampaikan kepada sasaran...",
        dependsOn: { key: "edukasi", value: "Ya" },
        aliasKeys: ["keterangan_edukasi", "deskripsi_edukasi"],
      },
      {
        key: "alasan_edukasi_tidak_diberikan",
        label: "Alasan Mengapa Tidak Diberikan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan alasan mengapa edukasi tidak diberikan...",
        dependsOn: { key: "edukasi", value: "Tidak" },
        aliasKeys: ["keterangan_edukasi", "deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "rujukan_diberikan",
        label: "Tulis Rujukan yang Diberikan",
        type: "textarea",
        placeholder: "Tuliskan fasilitas rujukan / tindakan rujukan yang diberikan...",
        dependsOn: { key: "rujuk", value: "Ya" },
        aliasKeys: ["keterangan_rujuk", "deskripsi_rujuk"],
      },
      {
        key: "alasan_rujukan_tidak_diberikan",
        label: "Alasan Mengapa Tidak Dirujuk",
        type: "textarea",
        placeholder: "Tuliskan alasan jika tidak dirujuk...",
        dependsOn: { key: "rujuk", value: "Tidak" },
        aliasKeys: ["keterangan_rujuk", "deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM SKILAS
// -------------------------------------------------------------
const SECTIONS_SKILAS: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Indikator Skrining SKILAS (Kemampuan Fungsional & Risiko)",
    description: "Evaluasi indikator penurunan kapasitas intrinsik lansia.",
    fields: [
      {
        key: "orientasi_waktu_tempat",
        label: "1. Orientasi waktu dan tempat (tahu hari, tanggal, atau tempat saat ini)",
        type: "radio",
        options: INDIKATOR_KEMAMPUAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "mengulang_ketiga_kata",
        label: "2. Mengulang ketiga kata (ingatan segera)",
        type: "radio",
        options: INDIKATOR_KEMAMPUAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "tes_berdiri_kursi",
        label: "3. Tes Berdiri dari Kursi (tes kekuatan otot tungkai)",
        type: "radio",
        options: INDIKATOR_KEMAMPUAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "tes_melihat",
        label: "4. Tes Melihat (kemampuan melihat objek dalam jarak tertentu)",
        type: "radio",
        options: INDIKATOR_KEMAMPUAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "bb_berkurang_3kg",
        label: "5. BB berkurang >3kg dalam 3 bulan terakhir atau pakaian jadi lebih longgar",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "hilang_nafsu_makan",
        label: "6. Hilang nafsu makan atau kesulitan makan",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "lila_kurang_21cm",
        label: "7. LiLA (Lingkar Lengan Atas) < 21 cm",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "masalah_pada_mata",
        label: "8. Masalah pada mata (sulit lihat jauh/baca, penyakit mata, pengobatan HT/DM)",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "gangguan_pendengaran_tes_bisik",
        label: "9. Gangguan pendengaran, TES BISIK",
        type: "select",
        options: TES_BISIK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "perasaan_sedih_tertekan",
        label: "10. Perasaan sedih, tertekan, atau putus asa",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "sedikit_minat_kesenangan",
        label: "11. Sedikit minat atau kesenangan dalam melakukan sesuatu",
        type: "radio",
        options: INDIKATOR_GEJALA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan atau alasan tidak diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan atau alasan/keterangan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM AKS
// -------------------------------------------------------------
const SECTIONS_AKS: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Barthel Index (Aktivitas Kehidupan Sehari-hari / AKS)",
    description: "Penilaian tingkat kemandirian lansia dalam 10 parameter aktivitas sehari-hari.",
    fields: [
      {
        key: "bab",
        label: "1. Mengendalikan Rangsang BAB (Buang Air Besar)",
        type: "select",
        options: AKS_BAB_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "bak",
        label: "2. Mengendalikan Rangsang BAK (Buang Air Kecil)",
        type: "select",
        options: AKS_BAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "membersihkan_diri",
        label: "3. Membersihkan Diri (cuci muka, menyisir, sikat gigi)",
        type: "select",
        options: AKS_MEMBERSIHKAN_DIRI_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "penggunaan_wc",
        label: "4. Penggunaan WC (keluar masuk, lepas/pakai celana, cebok, menyiram)",
        type: "select",
        options: AKS_PENGGUNAAN_WC_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "makan_minum",
        label: "5. Makan minum (jika makan harus berupa potongan, dianggap dibantu)",
        type: "select",
        options: AKS_MAKAN_MINUM_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "bergerak",
        label: "6. Bergerak dari Kursi Roda ke Tempat Tidur dan Sebaliknya",
        type: "select",
        options: AKS_BERGERAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "berjalan",
        label: "7. Berjalan di Tempat Rata (atau menjalankan kursi roda)",
        type: "select",
        options: AKS_BERJALAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "berpakaian",
        label: "8. Berpakaian (termasuk tali sepatu, mengencangkan sabuk)",
        type: "select",
        options: AKS_BERPAKAIAN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "naik_turun_tangga",
        label: "9. Naik Turun Tangga",
        type: "select",
        options: AKS_NAIK_TURUN_TANGGA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "mandi",
        label: "10. Mandi Mandiri",
        type: "select",
        options: AKS_MANDI_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM DEWASA/LANSIA
// -------------------------------------------------------------
const SECTIONS_DEWASA_LANSIA: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Antropometri (BB, TB, IMT)",
    fields: [
      {
        key: "berat_badan",
        label: "Berat Badan",
        type: "number",
        suffix: "kg",
        step: "any",
      },
      {
        key: "tinggi_badan",
        label: "Tinggi Badan",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "imt",
        label: "Indeks Massa Tubuh (IMT)",
        type: "number",
        step: "0.01",
        helperText: "Dihitung otomatis: BB / (TB/100)²",
      },
      {
        key: "imt_klasifikasi",
        label: "Klasifikasi IMT",
        type: "select",
        options: IMT_KLASIFIKASI_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Pemeriksaan Fisik & Laboratorium Sederhana",
    fields: [
      {
        key: "lingkar_perut",
        label: "Lingkar Perut",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "sistole",
        label: "Tekanan Darah Sistole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "diastole",
        label: "Tekanan Darah Diastole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "tekanan_darah",
        label: "Klasifikasi Tekanan Darah",
        type: "select",
        options: TEKANAN_DARAH_KLASIFIKASI_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "kadar_gula_darah",
        label: "Kadar Gula Darah",
        type: "number",
        suffix: "mg/dL",
        step: "any",
      },
      {
        key: "gula_darah",
        label: "Gula Darah",
        type: "select",
        options: GULA_DARAH_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 4",
    sectionTitle: "Pemeriksaan Indera (Penglihatan & Pendengaran)",
    fields: [
      {
        key: "tes_hitungan_jari_mata_kanan",
        label: "Tes Hitungan Jari Tangan (Mata Kanan)",
        type: "radio",
        options: TES_FUNGSI_INDERA_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "tes_hitungan_jari_mata_kiri",
        label: "Tes Hitungan Jari Tangan (Mata Kiri)",
        type: "radio",
        options: TES_FUNGSI_INDERA_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "tes_berbisik_telinga_kanan",
        label: "Tes Berbisik (Telinga Kanan)",
        type: "radio",
        options: TES_FUNGSI_INDERA_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "tes_berbisik_telinga_kiri",
        label: "Tes Berbisik (Telinga Kiri)",
        type: "radio",
        options: TES_FUNGSI_INDERA_K3_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 5",
    sectionTitle: "Kuesioner PUMA/PPOK (Usia ≥ 40 Tahun)",
    description: "Skrining risiko penyakit paru obstruktif kronis untuk sasaran dewasa/lansia.",
    fields: [
      {
        key: "puma_jenis_kelamin",
        label: "1. Jenis Kelamin (PUMA)",
        type: "select",
        options: PUMA_JENIS_KELAMIN_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_usia",
        label: "2. Kelompok Usia (PUMA)",
        type: "select",
        options: PUMA_USIA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_merokok",
        label: "3. Riwayat Merokok (PUMA)",
        type: "select",
        options: PUMA_MEROKOK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_napas_pendek",
        label: "4. Apakah Anda merasa napas pendek ketika berjalan lebih cepat di jalan datar atau sedikit mendaki?",
        type: "radio",
        options: PUMA_YA_TIDAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_dahak",
        label: "5. Apakah Anda biasanya mengeluarkan dahak dari dada saat tidak sedang flu?",
        type: "radio",
        options: PUMA_YA_TIDAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_batuk",
        label: "6. Apakah Anda biasanya batuk saat tidak sedang flu?",
        type: "radio",
        options: PUMA_YA_TIDAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "puma_spirometri",
        label: "7. Pernahkah dokter/petugas meminta Anda melakukan tes pernapasan (spirometri)?",
        type: "radio",
        options: PUMA_YA_TIDAK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "skor_puma",
        label: "Total Skor PUMA",
        type: "number",
        step: "1",
      },
      {
        key: "puma_kategori",
        label: "Kategori Skor PUMA",
        type: "select",
        options: [
          { label: "<=6 (Risiko Rendah)", value: "<=6" },
          { label: ">6 (Risiko Tinggi / Wajib Rujuk)", value: ">6" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 6",
    sectionTitle: "Skrining Gejala TBC",
    description: "Evaluasi 4 gejala utama TBC. Jika minimal 2 gejala bernilai 'Ya', sasaran wajib rujuk.",
    fields: [
      {
        key: "batuk_terus_menerus",
        label: "1. Batuk terus menerus",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "demam_lebih_2_minggu",
        label: "2. Demam lebih dari ≥2 minggu",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "bb_tidak_naik_atau_turun_2_bulan",
        label: "3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["bb_tidak_naik_turun_2_bulan"],
      },
      {
        key: "kontak_erat_pasien_tbc",
        label: "4. Kontak erat dengan Pasien TBC",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["kontak_erat_tbc"],
      },
    ],
  },
  {
    sectionBadge: "Section 7",
    sectionTitle: "Kontrasepsi / KB (Usia 18-59 Tahun)",
    fields: [
      {
        key: "usia_dewasa_alat_kontrasepsi",
        label: "Usia Dewasa yang menggunakan Alat Kontrasepsi (Pil / Kondom / Lainnya)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 8",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM IBU HAMIL
// -------------------------------------------------------------
const SECTIONS_IBU_HAMIL: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Usia Kehamilan & Waktu Kunjungan",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
      {
        key: "usia_kehamilan",
        label: "Usia Kehamilan (Minggu ke-)",
        type: "number",
        step: "1",
        suffix: "minggu",
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Pemeriksaan Fisik Ibu Hamil",
    fields: [
      {
        key: "berat_badan",
        label: "Berat Badan",
        type: "number",
        suffix: "kg",
        step: "any",
      },
      {
        key: "sesuai_kurva_bb",
        label: "Sesuai Kurva Buku KIA (Berat Badan)",
        type: "radio",
        options: SESUAI_KURVA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "lila",
        label: "Lingkar Lengan Atas (LiLA)",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "kek",
        label: "Kekurangan Energi Kronis (KEK)",
        type: "radio",
        options: KEK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "sistole",
        label: "Tekanan Darah Sistole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "diastole",
        label: "Tekanan Darah Diastole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "sesuai_kurva_sistole_diastole",
        label: "Sesuai Kurva Buku KIA (Tekanan Darah)",
        type: "radio",
        options: SESUAI_KURVA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Skrining Gejala TBC",
    fields: [
      {
        key: "batuk_terus_menerus",
        label: "1. Batuk terus menerus",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "demam_lebih_2_minggu",
        label: "2. Demam lebih dari ≥2 minggu",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "bb_tidak_naik_turun_2_bulan",
        label: "3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["bb_tidak_naik_atau_turun_2_bulan"],
      },
      {
        key: "kontak_erat_tbc",
        label: "4. Kontak erat dengan Pasien TBC",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["kontak_erat_pasien_tbc"],
      },
    ],
  },
  {
    sectionBadge: "Section 4",
    sectionTitle: "Pelayanan Tablet Tambah Darah (TTD) & PMT Bumil KEK",
    fields: [
      {
        key: "ibu_hamil_mendapatkan_ttd",
        label: "Ibu Hamil mendapatkan TTD?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "jumlah_tablet_ttd",
        label: "Jumlah Tablet TTD",
        type: "number",
        step: "1",
        suffix: "tablet",
        dependsOn: { key: "ibu_hamil_mendapatkan_ttd", value: "Ya" },
      },
      {
        key: "ibu_hamil_konsumsi_ttd",
        label: "Ibu Hamil konsumsi TTD?",
        type: "radio",
        options: KONSUMSI_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "ibu_hamil_mendapatkan_pmt",
        label: "Ibu Hamil mendapatkan PMT Bumil KEK?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "komposisi_jumlah_porsi_pmt",
        label: "Komposisi dan Jumlah Porsi PMT",
        type: "textarea",
        placeholder: "Tuliskan komposisi dan jumlah porsi PMT...",
        dependsOn: { key: "ibu_hamil_mendapatkan_pmt", value: "Ya" },
      },
      {
        key: "ibu_hamil_konsumsi_pmt",
        label: "Ibu Hamil konsumsi PMT Bumil KEK?",
        type: "radio",
        options: KONSUMSI_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 5",
    sectionTitle: "Kelas Ibu Hamil",
    fields: [
      {
        key: "mengikuti_kelas_ibu",
        label: "Mengikuti Kelas Ibu Hamil?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 6",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM IBU NIFAS/MENYUSUI
// -------------------------------------------------------------
const SECTIONS_IBU_NIFAS_MENYUSUI: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Pemeriksaan Fisik Ibu Nifas / Menyusui",
    fields: [
      {
        key: "berat_badan",
        label: "Berat Badan",
        type: "number",
        suffix: "kg",
        step: "any",
      },
      {
        key: "sesuai_kurva_bb",
        label: "Sesuai Kurva Buku KIA (Berat Badan)",
        type: "radio",
        options: SESUAI_KURVA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "lila",
        label: "Lingkar Lengan Atas (LiLA)",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "kek",
        label: "Kekurangan Energi Kronis (KEK)",
        type: "radio",
        options: KEK_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "sistole",
        label: "Tekanan Darah Sistole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "diastole",
        label: "Tekanan Darah Diastole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "sesuai_kurva_sistole_diastole",
        label: "Sesuai Kurva Buku KIA (Tekanan Darah)",
        type: "radio",
        options: SESUAI_KURVA_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Skrining Gejala TBC",
    fields: [
      {
        key: "batuk_terus_menerus",
        label: "1. Batuk terus menerus",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "demam_lebih_2_minggu",
        label: "2. Demam lebih dari ≥2 minggu",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "bb_tidak_naik_turun_2_bulan",
        label: "3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["bb_tidak_naik_atau_turun_2_bulan"],
      },
      {
        key: "kontak_erat_tbc",
        label: "4. Kontak erat dengan Pasien TBC",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["kontak_erat_pasien_tbc"],
      },
    ],
  },
  {
    sectionBadge: "Section 4",
    sectionTitle: "Pelayanan Kesehatan Masa Nifas & Menyusui",
    fields: [
      {
        key: "ibu_nifas_dapat_vit_a",
        label: "Ibu mendapatkan Vitamin A?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "jumlah_kapsul_vit_a",
        label: "Jumlah Kapsul Vitamin A",
        type: "number",
        step: "1",
        suffix: "kapsul",
        dependsOn: { key: "ibu_nifas_dapat_vit_a", value: "Ya" },
      },
      {
        key: "konsumsi_vit_a",
        label: "Konsumsi Vitamin A?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "menyusui",
        label: "Menyusui?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "kb_pasca_persalinan",
        label: "Mengikuti KB Pasca Persalinan?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 5",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM BAYI/BALITA/APRAS
// -------------------------------------------------------------
const SECTIONS_BAYI_BALITA_APRAS: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu Kunjungan & Perkembangan",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
      {
        key: "checklist_perkembangan",
        label: "Checklist Perkembangan Buku KIA",
        type: "radio",
        options: [
          { label: "Lengkap", value: "Lengkap" },
          { label: "Tidak Lengkap", value: "Tidak Lengkap" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Pertumbuhan & Antropometri",
    fields: [
      {
        key: "berat_badan",
        label: "Berat Badan Sasaran",
        type: "number",
        suffix: "kg",
        step: "any",
      },
      {
        key: "kesimpulan_penimbangan_bb",
        label: "Kesimpulan Hasil Penimbangan BB sasaran dibandingkan bulan sebelumnya",
        type: "select",
        options: [
          { label: "Berat badan naik (N)", value: "Berat badan naik (N)" },
          { label: "Berat badan tidak naik (T)", value: "Berat badan tidak naik (T)" },
        ],
      },
      {
        key: "kesimpulan_bb_usia",
        label: "Kesimpulan Hasil Pengukuran BB/Usia 0-71 bulan",
        type: "select",
        options: [
          "Berat badan sangat kurang",
          "Berat badan kurang",
          "Berat badan normal",
          "Risiko berat badan lebih",
        ].map((o) => ({ label: o, value: o })),
      },
      {
        key: "panjang_tinggi_badan",
        label: "Panjang/Tinggi Badan Sasaran",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "kesimpulan_pb_tb",
        label: "Kesimpulan Hasil Pengukuran PB/TB usia 0-71 bulan",
        type: "select",
        options: ["Sangat Pendek dan Pendek", "Normal", "Tinggi melebihi normal"].map((o) => ({
          label: o,
          value: o,
        })),
      },
      {
        key: "kesimpulan_bb_pb_tb",
        label: "Kesimpulan Hasil Pengukuran BB/PB atau BB/TB",
        type: "select",
        options: [
          "Gizi Buruk",
          "Gizi Kurang",
          "Gizi Baik",
          "Berisiko Gizi Lebih",
          "Gizi Lebih",
          "Obesitas",
        ].map((o) => ({ label: o, value: o })),
      },
      {
        key: "lingkar_kepala",
        label: "Lingkar Kepala Sasaran",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "kesimpulan_lingkar_kepala",
        label: "Kesimpulan Hasil Pengukuran Lingkar Kepala 0-71 bulan",
        type: "select",
        options: ["Melebihi normal", "Normal", "Kurang dari normal"].map((o) => ({
          label: o,
          value: o,
        })),
      },
      {
        key: "lila",
        label: "LiLA Sasaran",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "hasil_lila",
        label: "Hasil LiLA Sasaran",
        type: "select",
        options: ["Gizi Kurang", "Normal", "Gizi Buruk"].map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Skrining Gejala TBC",
    fields: [
      {
        key: "batuk_terus_menerus",
        label: "1. Batuk terus menerus",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "demam_lebih_2_minggu",
        label: "2. Demam lebih dari ≥2 minggu",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "bb_tidak_naik_turun_2_bulan",
        label: "3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["bb_tidak_naik_atau_turun_2_bulan"],
      },
      {
        key: "kontak_erat_pasien_tbc",
        label: "4. Kontak erat dengan Pasien TBC",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["kontak_erat_tbc"],
      },
    ],
  },
  {
    sectionBadge: "Section 4",
    sectionTitle: "Imunisasi, Vitamin, PMT & Gejala Sakit",
    fields: [
      {
        key: "asi_eksklusif",
        label: "ASI Eksklusif",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "mp_asi",
        label: "MP ASI",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "imunisasi",
        label: "Imunisasi Rutin Lengkap?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "jenis_imunisasi",
        label: "Jenis Imunisasi yang Diberikan",
        type: "text",
        placeholder: "Contoh: BCG, Polio, DPT-HB-Hib...",
        dependsOn: { key: "imunisasi", value: "Ya" },
      },
      {
        key: "vitamin_a",
        label: "Diberikan Vitamin A?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "obat_cacing",
        label: "Obat Cacing",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "mt_pangan_lokal",
        label: "Diberikan Makanan Tambahan (MT) Pangan Lokal?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "porsi_mt_pangan_lokal",
        label: "Porsi MT Pangan Lokal",
        type: "text",
        placeholder: "Contoh: 1 porsi habis...",
        dependsOn: { key: "mt_pangan_lokal", value: "Ya" },
      },
      {
        key: "gejala_sakit",
        label: "Apakah Anak Memiliki Gejala Sakit?",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "deskripsi_gejala_sakit",
        label: "Deskripsi Gejala Sakit",
        type: "textarea",
        placeholder: "Tuliskan keluhan atau gejala sakit anak...",
        dependsOn: { key: "gejala_sakit", value: "Ya" },
      },
    ],
  },
  {
    sectionBadge: "Section 5",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "deskripsi_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["keterangan_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "deskripsi_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["keterangan_rujuk"],
      },
    ],
  },
];

// -------------------------------------------------------------
// DEFINISI SECTION & PERTANYAAN FORM ANAK/REMAJA
// -------------------------------------------------------------
const SECTIONS_ANAK_REMAJA: ScreeningFormSectionDef[] = [
  {
    sectionBadge: "Section 1",
    sectionTitle: "Waktu ke Posyandu",
    fields: [
      {
        key: "waktu_ke_posyandu",
        label: "Waktu ke Posyandu",
        type: "date",
        disabled: true,
        readOnly: true,
        aliasKeys: ["tanggal_kunjungan", "tanggal_pendaftaran", "waktu_daftar"],
      },
    ],
  },
  {
    sectionBadge: "Section 2",
    sectionTitle: "Pertumbuhan & Antropometri",
    fields: [
      {
        key: "berat_badan",
        label: "Berat Badan",
        type: "number",
        suffix: "kg",
        step: "any",
      },
      {
        key: "tinggi_badan",
        label: "Tinggi Badan",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "imt",
        label: "Indeks Massa Tubuh (IMT)",
        type: "number",
        step: "0.01",
      },
      {
        key: "klasifikasi_imt",
        label: "Klasifikasi IMT",
        type: "select",
        options: IMT_KLASIFIKASI_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 3",
    sectionTitle: "Pemeriksaan Fisik & Laboratorium Sederhana",
    fields: [
      {
        key: "lingkar_perut",
        label: "Lingkar Perut",
        type: "number",
        suffix: "cm",
        step: "any",
      },
      {
        key: "sistole",
        label: "Tekanan Darah Sistole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "diastole",
        label: "Tekanan Darah Diastole",
        type: "number",
        suffix: "mmHg",
        step: "1",
      },
      {
        key: "tekanan_darah",
        label: "Tekanan Darah",
        type: "select",
        options: TEKANAN_DARAH_OPTIONS.map((o) => ({ label: o, value: o })),
      },
      {
        key: "kadar_gula_darah",
        label: "Kadar Gula Darah",
        type: "number",
        suffix: "mg/dL",
        step: "any",
      },
      {
        key: "gula_darah",
        label: "Gula Darah",
        type: "select",
        options: TEKANAN_DARAH_OPTIONS.map((o) => ({ label: o, value: o })),
      },
    ],
  },
  {
    sectionBadge: "Section 4",
    sectionTitle: "Pemeriksaan Kadar Hb & Anemia",
    fields: [
      {
        key: "kadar_hb",
        label: "Kadar Hemoglobin (Hb)",
        type: "number",
        suffix: "g/dL",
        step: "any",
      },
      {
        key: "anemia",
        label: "Status Anemia",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 5",
    sectionTitle: "Skrining Gejala TBC",
    fields: [
      {
        key: "batuk_terus_menerus",
        label: "1. Batuk terus menerus",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "demam_lebih_2_minggu",
        label: "2. Demam lebih dari ≥2 minggu",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "bb_tidak_naik_turun_2_bulan",
        label: "3. Berat Badan tidak naik atau turun dalam 2 bulan berturut-turut",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["bb_tidak_naik_atau_turun_2_bulan"],
      },
      {
        key: "kontak_erat_tbc",
        label: "4. Kontak erat dengan Pasien TBC",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
        aliasKeys: ["kontak_erat_pasien_tbc"],
      },
    ],
  },
  {
    sectionBadge: "Section 6",
    sectionTitle: "Kuesioner HEADSSS (Kesehatan Mental & Psikososial Remaja)",
    description: "Evaluasi faktor risiko psikososial remaja.",
    fields: [
      {
        key: "home",
        label: "1. Home (Kondisi Rumah & Hubungan Keluarga)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "education",
        label: "2. Education / Employment (Kondisi Sekolah atau Pekerjaan)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "eating",
        label: "3. Eating (Pola Makan & Masalah Nutrisi)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "activity",
        label: "4. Activity (Aktivitas Sehari-hari, Hobi & Teman Sebaya)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "drugs",
        label: "5. Drugs (Paparan Rokok, Alkohol, atau Obat Terlarang)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "sexuality",
        label: "6. Sexuality (Kesehatan Reproduksi & Hubungan Seksual)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "self_image",
        label: "7. Self-image / Suicide (Citra Diri, Depresi, Ide Bunuh Diri)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "safety",
        label: "8. Safety (Keamanan Lingkungan & Korban Kekerasan/Bullying)",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
    ],
  },
  {
    sectionBadge: "Section 7",
    sectionTitle: "Edukasi dan Rujuk",
    fields: [
      {
        key: "edukasi",
        label: "Edukasi",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_edukasi",
        label: "Keterangan Edukasi",
        type: "textarea",
        placeholder: "Tuliskan edukasi yang diberikan...",
        aliasKeys: ["deskripsi_edukasi"],
      },
      {
        key: "rujuk",
        label: "Rujuk",
        type: "radio",
        options: [
          { label: "Ya", value: "Ya" },
          { label: "Tidak", value: "Tidak" },
        ],
      },
      {
        key: "keterangan_rujuk",
        label: "Keterangan Rujukan",
        type: "textarea",
        placeholder: "Tuliskan rujukan yang diberikan...",
        aliasKeys: ["deskripsi_rujuk"],
      },
    ],
  },
];

// Mapping jenis form canonical ke daftar sections
export const SCREENING_FORM_SECTIONS: Record<string, ScreeningFormSectionDef[]> = {
  "Form Kesehatan Jiwa": SECTIONS_KESEHATAN_JIWA,
  "Form SKILAS": SECTIONS_SKILAS,
  "Form AKS": SECTIONS_AKS,
  "Form Dewasa/Lansia": SECTIONS_DEWASA_LANSIA,
  "Form Ibu Hamil": SECTIONS_IBU_HAMIL,
  "Form Ibu Nifas/Menyusui": SECTIONS_IBU_NIFAS_MENYUSUI,
  "Form Bayi/Balita/Apras": SECTIONS_BAYI_BALITA_APRAS,
  "Form Anak/Remaja": SECTIONS_ANAK_REMAJA,
};

// ─── Metadata Operasional 8 Form untuk Submenu Hasil Skrining & Ekspor Excel ─

export type FrekuensiFormSkrining = "bulanan" | "tahunan";

export interface HasilSkriningFormMeta {
  canonical: JenisFormSkrining;
  label: string;
  fileSlug: string;
  kategori: KategoriPelayananSkrining;
  frekuensi: FrekuensiFormSkrining;
  hasTbcIndicator: boolean;
  /** Pilihan sasaran individu untuk filter kontekstual (hanya relevan jika > 1 item). */
  sasaranOptions: readonly SasaranIndividu[];
  /** Key field utama yang tampil di mode tabel "Ringkas". */
  compactKeys: readonly string[];
  /** Ringkasan kolom tambahan hasil kalkulasi (mis. total_skor/skor) bila ada di payload. */
  summaryExtraFields?: ReadonlyArray<{
    key: string;
    label: string;
    sectionBadge: string;
    sectionTitle: string;
    aliasKeys?: readonly string[];
  }>;
}

export const HASIL_SKRINING_FORMS: readonly HasilSkriningFormMeta[] = [
  {
    canonical: "Form Bayi/Balita/Apras",
    label: "Bayi/Balita/Apras",
    fileSlug: "Bayi-Balita-Apras",
    kategori: "K2",
    frekuensi: "bulanan",
    hasTbcIndicator: true,
    sasaranOptions: ["Bayi", "Balita", "Apras"],
    compactKeys: [
      "checklist_perkembangan",
      "berat_badan",
      "kesimpulan_penimbangan_bb",
      "kesimpulan_bb_usia",
      "panjang_tinggi_badan",
      "kesimpulan_pb_tb",
      "kesimpulan_bb_pb_tb",
      "edukasi",
      "deskripsi_edukasi",
      "rujuk",
      "deskripsi_rujuk",
    ],
  },
  {
    canonical: "Form Anak/Remaja",
    label: "Anak/Remaja",
    fileSlug: "Anak-Remaja",
    kategori: "K2",
    frekuensi: "bulanan",
    hasTbcIndicator: true,
    sasaranOptions: ["Anak", "Remaja"],
    compactKeys: [
      "berat_badan",
      "tinggi_badan",
      "imt",
      "klasifikasi_imt",
      "sistole",
      "diastole",
      "tekanan_darah",
      "kadar_hb",
      "anemia",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
  },
  {
    canonical: "Form Ibu Hamil",
    label: "Ibu Hamil",
    fileSlug: "Ibu-Hamil",
    kategori: "K2",
    frekuensi: "bulanan",
    hasTbcIndicator: true,
    sasaranOptions: ["Ibu Hamil"],
    compactKeys: [
      "usia_kehamilan",
      "berat_badan",
      "sesuai_kurva_bb",
      "lila",
      "kek",
      "sistole",
      "diastole",
      "sesuai_kurva_sistole_diastole",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
  },
  {
    canonical: "Form Ibu Nifas/Menyusui",
    label: "Ibu Nifas/Menyusui",
    fileSlug: "Ibu-Nifas-Menyusui",
    kategori: "K2",
    frekuensi: "bulanan",
    hasTbcIndicator: true,
    sasaranOptions: ["Ibu Nifas", "Ibu Menyusui"],
    compactKeys: [
      "berat_badan",
      "sesuai_kurva_bb",
      "lila",
      "kek",
      "sistole",
      "diastole",
      "ibu_nifas_dapat_vit_a",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
  },
  {
    canonical: "Form Dewasa/Lansia",
    label: "Dewasa/Lansia",
    fileSlug: "Dewasa-Lansia",
    kategori: "K3",
    frekuensi: "bulanan",
    hasTbcIndicator: true,
    sasaranOptions: ["Dewasa", "Lansia"],
    compactKeys: [
      "berat_badan",
      "tinggi_badan",
      "imt",
      "imt_klasifikasi",
      "lingkar_perut",
      "sistole",
      "diastole",
      "tekanan_darah",
      "kadar_gula_darah",
      "gula_darah",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
  },
  {
    canonical: "Form Kesehatan Jiwa",
    label: "Kesehatan Jiwa",
    fileSlug: "Kesehatan-Jiwa",
    kategori: "K3",
    frekuensi: "tahunan",
    hasTbcIndicator: false,
    sasaranOptions: [],
    compactKeys: [
      "skor",
      "label_skor",
      "q15",
      "edukasi",
      "edukasi_diberikan",
      "alasan_edukasi_tidak_diberikan",
      "rujuk",
      "rujukan_diberikan",
      "alasan_rujukan_tidak_diberikan",
    ],
    summaryExtraFields: [
      {
        key: "skor",
        label: "Total Skor Kesehatan Jiwa (SRQ-20)",
        sectionBadge: "Ringkasan",
        sectionTitle: "Ringkasan Skor Kesehatan Jiwa",
        aliasKeys: ["total_skor"],
      },
      {
        key: "label_skor",
        label: "Kategori Skor Kesehatan Jiwa",
        sectionBadge: "Ringkasan",
        sectionTitle: "Ringkasan Skor Kesehatan Jiwa",
      },
    ],
  },
  {
    canonical: "Form SKILAS",
    label: "SKILAS",
    fileSlug: "SKILAS",
    kategori: "K3",
    frekuensi: "tahunan",
    hasTbcIndicator: false,
    sasaranOptions: [],
    compactKeys: [
      "orientasi_waktu_tempat",
      "mengulang_ketiga_kata",
      "tes_berdiri_kursi",
      "bb_berkurang_3kg",
      "gangguan_pendengaran_tes_bisik",
      "perasaan_sedih_tertekan",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
  },
  {
    canonical: "Form AKS",
    label: "AKS",
    fileSlug: "AKS",
    kategori: "K3",
    frekuensi: "tahunan",
    hasTbcIndicator: false,
    sasaranOptions: [],
    compactKeys: [
      "total_skor",
      "tingkat_ketergantungan",
      "edukasi",
      "keterangan_edukasi",
      "rujuk",
      "keterangan_rujuk",
    ],
    summaryExtraFields: [
      {
        key: "total_skor",
        label: "Total Skor AKS (Barthel Index)",
        sectionBadge: "Ringkasan",
        sectionTitle: "Ringkasan Skor AKS",
        aliasKeys: ["skor"],
      },
      {
        key: "tingkat_ketergantungan",
        label: "Tingkat Ketergantungan AKS",
        sectionBadge: "Ringkasan",
        sectionTitle: "Ringkasan Skor AKS",
        aliasKeys: ["kategori_aks"],
      },
    ],
  },
] as const;

export const ANNUAL_SCREENING_FORMS: readonly JenisFormSkrining[] = [
  "Form AKS",
  "Form SKILAS",
  "Form Kesehatan Jiwa",
];

export const MONTHLY_SCREENING_FORMS: readonly JenisFormSkrining[] = [
  "Form Bayi/Balita/Apras",
  "Form Anak/Remaja",
  "Form Ibu Hamil",
  "Form Ibu Nifas/Menyusui",
  "Form Dewasa/Lansia",
];

export function getScreeningFormMeta(formName: string): HasilSkriningFormMeta | undefined {
  return HASIL_SKRINING_FORMS.find((f) => f.canonical === formName);
}

export function isAnnualScreeningForm(formName: string): boolean {
  return ANNUAL_SCREENING_FORMS.includes(formName as JenisFormSkrining);
}

export function isValidScreeningFormName(formName: string): formName is JenisFormSkrining {
  return HASIL_SKRINING_FORMS.some((f) => f.canonical === formName);
}

export interface ScreeningTableColumnDef {
  key: string;
  label: string;
  shortLabel: string;
  sectionBadge: string;
  sectionTitle: string;
  type: FieldType | "summary";
  suffix?: string;
  dependsOn?: {
    key: string;
    value: unknown;
  };
  aliasKeys?: readonly string[];
  options?: FieldOption[];
  isCompact: boolean;
}

/**
 * Menghasilkan label kolom yang rapi untuk tampilan tabel web (header penuh tetap di tooltip & Excel).
 */
function buildShortColumnLabel(key: string, fullLabel: string): string {
  if (/^q\d{1,2}$/i.test(key)) {
    return key.toUpperCase();
  }
  const clean = fullLabel.replace(/^\d+\.\s*/, "").trim();
  if (clean.length <= 28) return clean;
  return clean.slice(0, 26).trimEnd() + "…";
}

/**
 * Menghasilkan daftar kolom terstruktur (flatten dari SCREENING_FORM_SECTIONS)
 * untuk kebutuhan header 2 baris pada tabel web Hasil Skrining dan Excel Ekspor.
 * Field waktu_ke_posyandu dilewati karena sudah ditampilkan di kolom konteks Tgl Kunjungan.
 */
export function getScreeningFormColumns(
  formName: string,
  options?: { includeSummaryExtras?: boolean },
): ScreeningTableColumnDef[] {
  const sections = SCREENING_FORM_SECTIONS[formName] ?? [];
  const meta = getScreeningFormMeta(formName);
  const compactSet = new Set<string>(meta?.compactKeys ?? []);
  const columns: ScreeningTableColumnDef[] = [];
  const seenKeys = new Set<string>();

  for (const section of sections) {
    for (const field of section.fields) {
      if (field.key === "waktu_ke_posyandu") continue;
      if (seenKeys.has(field.key)) continue;
      seenKeys.add(field.key);
      columns.push({
        key: field.key,
        label: field.label,
        shortLabel: buildShortColumnLabel(field.key, field.label),
        sectionBadge: section.sectionBadge,
        sectionTitle: section.sectionTitle,
        type: field.type,
        suffix: field.suffix,
        dependsOn: field.dependsOn,
        aliasKeys: field.aliasKeys,
        options: field.options,
        isCompact: compactSet.has(field.key),
      });
    }
  }

  if (options?.includeSummaryExtras !== false && meta?.summaryExtraFields) {
    const extras: ScreeningTableColumnDef[] = meta.summaryExtraFields
      .filter((ex) => !seenKeys.has(ex.key))
      .map((ex) => ({
        key: ex.key,
        label: ex.label,
        shortLabel: buildShortColumnLabel(ex.key, ex.label),
        sectionBadge: ex.sectionBadge,
        sectionTitle: ex.sectionTitle,
        type: "summary" as const,
        aliasKeys: ex.aliasKeys,
        isCompact: compactSet.has(ex.key),
      }));
    // Tempatkan ringkasan skor di paling awal untuk AKS & Kesehatan Jiwa agar langsung terlihat
    return [...extras, ...columns];
  }

  return columns;
}

/**
 * Mengekstrak nilai mentah field dari payload_jawaban dengan fallback aliasKeys
 * dan nested object jawaban_pertanyaan khusus SRQ-20 (Form Kesehatan Jiwa).
 */
export function extractScreeningFieldValue(
  payload: Record<string, unknown> | null | undefined,
  col: Pick<ScreeningTableColumnDef, "key" | "aliasKeys" | "dependsOn">,
): unknown {
  if (!payload || typeof payload !== "object") return undefined;

  if (col.dependsOn) {
    const parentVal = payload[col.dependsOn.key];
    const matches =
      parentVal === col.dependsOn.value ||
      (typeof col.dependsOn.value === "string" &&
        typeof parentVal === "boolean" &&
        ((col.dependsOn.value === "Ya" && parentVal === true) ||
          (col.dependsOn.value === "Tidak" && parentVal === false)));
    if (!matches) return undefined;
  }

  const direct = payload[col.key];
  if (direct !== undefined && direct !== null && direct !== "") {
    return direct;
  }

  if (col.aliasKeys) {
    for (const ak of col.aliasKeys) {
      const aliasVal = payload[ak];
      if (aliasVal !== undefined && aliasVal !== null && aliasVal !== "") {
        return aliasVal;
      }
    }
  }

  if (/^q\d{1,2}$/i.test(col.key)) {
    const nested = payload.jawaban_pertanyaan;
    if (nested && typeof nested === "object" && !Array.isArray(nested)) {
      const nestedVal = (nested as Record<string, unknown>)[col.key];
      if (nestedVal !== undefined && nestedVal !== null && nestedVal !== "") {
        return nestedVal;
      }
    }
  }

  return undefined;
}

/**
 * Memformat nilai jawaban skrining menjadi teks tampilan yang rapi untuk tabel web & Excel.
 */
export function formatScreeningFieldValue(
  val: unknown,
  col?: Pick<ScreeningTableColumnDef, "type" | "suffix" | "options">,
): string {
  if (val === undefined || val === null || val === "") return "-";
  if (typeof val === "boolean") return val ? "Ya" : "Tidak";
  if (Array.isArray(val)) {
    if (val.length === 0) return "-";
    return val
      .map((v) => (typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)))
      .join(", ");
  }
  if (typeof val === "object") {
    return JSON.stringify(val);
  }

  if (col?.options && col.options.length > 0) {
    const matched = col.options.find(
      (opt) => opt.value === val || String(opt.value) === String(val),
    );
    if (matched) return matched.label;
  }

  if (col?.type === "date") {
    const s = String(val);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  }

  const text = String(val);
  if (col?.suffix && !text.endsWith(col.suffix)) {
    return `${text} ${col.suffix}`;
  }
  return text;
}