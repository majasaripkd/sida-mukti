"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatToDMY } from "@/components/ui/datepicker-dmy";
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
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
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
  hitungImtK3,
  klasifikasiImtK3,
  klasifikasiTekananDarahK3,
  hitungSkorPumaK3,
  getKategoriPumaK3,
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

// Format tanggal ISO string ke format YYYY-MM-DD untuk input date HTML
function formatDateForDateInput(val: unknown): string {
  if (!val) return "";
  if (typeof val === "string") {
    if (val.length >= 10 && val.includes("-")) {
      return val.slice(0, 10);
    }
  }
  if (val instanceof Date && !isNaN(val.getTime())) {
    return val.toISOString().slice(0, 10);
  }
  return "";
}

// Normalisasi pengecekan boolean/nilai aktif
function isOptionSelected(currentVal: unknown, optVal: unknown): boolean {
  if (currentVal === optVal) return true;
  if (typeof optVal === "number") {
    return Number(currentVal) === optVal;
  }
  if (typeof optVal === "boolean") {
    if (optVal === true) return currentVal === true || currentVal === "Ya" || currentVal === 1;
    if (optVal === false) return currentVal === false || currentVal === "Tidak" || currentVal === 0;
  }
  if (typeof optVal === "string") {
    if (currentVal === true && optVal === "Ya") return true;
    if (currentVal === false && optVal === "Tidak") return true;
    return String(currentVal ?? "") === optVal;
  }
  return false;
}

export interface ScreeningEditSectionsProps {
  formName: string;
  formFields: Record<string, unknown>;
  onFieldChange?: (key: string, value: unknown, extraUpdates?: Record<string, unknown>) => void;
  lockedKeys?: Set<string>;
  readOnly?: boolean;
}

export function ScreeningEditSections({
  formName,
  formFields,
  onFieldChange,
  lockedKeys = new Set(),
  readOnly = false,
}: ScreeningEditSectionsProps) {
  const sections = SCREENING_FORM_SECTIONS[formName];

  // Helper untuk melakukan kalkulasi / sinkronisasi otomatis antar field
  const handleValueChange = (
    key: string,
    val: unknown,
    fieldDef?: ScreeningFormFieldDef
  ) => {
    if (
      readOnly ||
      !onFieldChange ||
      Boolean(fieldDef?.disabled) ||
      Boolean(fieldDef?.readOnly) ||
      lockedKeys.has(key) ||
      key === "waktu_ke_posyandu"
    ) {
      return;
    }
    const extraUpdates: Record<string, unknown> = {};

    // 1. Sinkronisasi alias jika field memiliki aliasKeys
    if (fieldDef?.aliasKeys) {
      for (const alias of fieldDef.aliasKeys) {
        extraUpdates[alias] = val;
      }
    }

    // 2. Sinkronisasi Form Kesehatan Jiwa
    if (formName === "Form Kesehatan Jiwa") {
      if (key.startsWith("q")) {
        const nextAnswers: Record<string, number> = {
          ...((formFields.jawaban_pertanyaan as Record<string, number>) || {}),
        };
        for (let i = 1; i <= 18; i++) {
          const qk = `q${i}`;
          if (qk === key) {
            nextAnswers[qk] = val as number;
          } else {
            nextAnswers[qk] = Number(formFields[qk] ?? 0);
          }
        }
        let totalYa = 0;
        for (let i = 1; i <= 18; i++) {
          if (nextAnswers[`q${i}`] === 1) totalYa++;
        }
        const isQ15Ya = nextAnswers["q15"] === 1;
        let labelSkor = `<=5`;
        if (totalYa >= 6) {
          labelSkor = `>=6`;
        } else if (isQ15Ya) {
          labelSkor = `<=5 (Kritis)`;
        }
        extraUpdates.skor = totalYa;
        extraUpdates.label_skor = labelSkor;
        extraUpdates.jawaban_pertanyaan = nextAnswers;
      }
    }

    // 3. Sinkronisasi Form Dewasa/Lansia (IMT & Tekanan Darah)
    if (formName === "Form Dewasa/Lansia") {
      if (key === "berat_badan" || key === "tinggi_badan") {
        const bb = key === "berat_badan" ? Number(val) : Number(formFields.berat_badan);
        const tb = key === "tinggi_badan" ? Number(val) : Number(formFields.tinggi_badan);
        if (bb > 1 && tb > 20) {
          const imt = hitungImtK3(bb, tb);
          if (imt !== null) {
            extraUpdates.imt = imt;
            extraUpdates.imt_klasifikasi = klasifikasiImtK3(imt);
          }
        }
      }

      if (key.startsWith("puma_")) {
        const pumaParams = {
          jenisKelamin: (formFields.puma_jenis_kelamin || formFields.jenis_kelamin) as string | null,
          usia: (formFields.puma_usia || formFields.usia) as number | string | null,
          merokok: (key === "puma_merokok" ? val : formFields.puma_merokok) as string | null,
          napasPendek: (key === "puma_napas_pendek" ? val : formFields.puma_napas_pendek) as string | null,
          dahak: (key === "puma_dahak" ? val : formFields.puma_dahak) as string | null,
          batuk: (key === "puma_batuk" ? val : formFields.puma_batuk) as string | null,
          spirometri: (key === "puma_spirometri" ? val : formFields.puma_spirometri) as string | null,
        };
        const skorPuma = hitungSkorPumaK3(pumaParams);
        if (skorPuma !== null) {
          extraUpdates.skor_puma = skorPuma;
          extraUpdates.puma_kategori = getKategoriPumaK3(skorPuma);
        }
      }
    }

    // 4. Sinkronisasi Form AKS
    if (formName === "Form AKS") {
      const updatedMock = { ...formFields, [key]: val };
      const totalSkor = hitungTotalSkorAks(updatedMock);
      if (totalSkor !== null) {
        extraUpdates.total_skor = totalSkor;
        const tingkat = hitungTingkatKetergantunganAks(totalSkor);
        if (tingkat) {
          extraUpdates.tingkat_ketergantungan = tingkat;
        }
      }
    }

    // 5. Sinkronisasi Form Ibu Hamil / Nifas (LiLA -> KEK)
    if (formName === "Form Ibu Hamil" || formName === "Form Ibu Nifas/Menyusui") {
      if (key === "lila") {
        const lilaNum = Number(val);
        if (!isNaN(lilaNum) && lilaNum > 0) {
          extraUpdates.kek = lilaNum < 23.5 ? "< 23.5 cm" : "≥ 23.5 cm";
        }
      }
    }

    onFieldChange?.(key, val, extraUpdates);
  };

  if (!sections) {
    // Fallback jika nama form tidak cocok secara spesifik
    return (
      <div className="space-y-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 space-y-3">
          <h4 className="text-xs font-bold text-gray-800 uppercase tracking-wider">
            Parameter Skrining
          </h4>
          {Object.entries(formFields).map(([key, val]) => {
            if (lockedKeys.has(key)) return null;
            return (
              <div
                key={key}
                className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between py-1.5 border-b border-gray-50 last:border-none"
              >
                <label htmlFor={`field-${key}`} className="text-xs font-medium text-gray-700 sm:w-1/2">
                  {key.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}
                </label>
                <div className="sm:w-1/2">
                  <Input
                    id={`field-${key}`}
                    type="text"
                    disabled={readOnly}
                    readOnly={readOnly}
                    value={val === null || val === undefined || val === "" ? (readOnly ? "-" : "") : String(val)}
                    onChange={(e) => {
                      if (readOnly) return;
                      onFieldChange?.(key, e.target.value);
                    }}
                    className={`h-8 !text-xs md:!text-xs font-sans ${readOnly ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      {sections.map((section, secIdx) => {
        return (
          <div
            key={secIdx}
            className="rounded-xl border border-gray-200 bg-white shadow-xs overflow-hidden"
          >
            {/* Header Section dengan Badge Section (Opsi 1: Hanya Badge [Section X], teks judul dihilangkan agar ramping & hemat ruang) */}
            <div className="bg-gradient-to-r from-gray-50 to-gray-100/60 px-3.5 py-1.5 sm:px-4 sm:py-2 border-b border-gray-100 flex items-center justify-between">
              <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 ring-1 ring-emerald-600/20">
                {section.sectionBadge}
              </span>
            </div>

            {section.description && (
              <div className="bg-emerald-50/40 px-3.5 py-1.5 sm:px-4 sm:py-2 border-b border-gray-100 text-[10px] text-gray-600 leading-relaxed">
                {section.description}
              </div>
            )}

            {/* Daftar Pertanyaan & Kolom Isian */}
            <div className="p-3.5 sm:p-4 space-y-3.5 divide-y divide-gray-100">
              {section.fields.map((field) => {
                // Evaluasi ketergantungan (dependsOn)
                if (field.dependsOn) {
                  const parentVal = formFields[field.dependsOn.key];
                  if (parentVal !== field.dependsOn.value) {
                    return null;
                  }
                }

                let currentVal = formFields[field.key];
                if ((currentVal === undefined || currentVal === null || currentVal === "") && field.aliasKeys) {
                  for (const ak of field.aliasKeys) {
                    if (formFields[ak] !== undefined && formFields[ak] !== null && formFields[ak] !== "") {
                      currentVal = formFields[ak];
                      break;
                    }
                  }
                }

                const isFieldDisabled =
                  readOnly ||
                  Boolean(field.disabled) ||
                  Boolean(field.readOnly) ||
                  lockedKeys.has(field.key) ||
                  field.key === "waktu_ke_posyandu";

                return (
                  <div key={field.key} className="pt-3.5 first:pt-0">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      {/* Label Pertanyaan Lengkap */}
                      <div className="sm:w-7/12 pr-2">
                        <label
                          htmlFor={`field-${field.key}`}
                          className="text-xs font-medium text-gray-800 block leading-relaxed"
                        >
                          {field.label}
                        </label>
                        {field.helperText && (
                          <p className="text-[10px] text-gray-500 mt-0.5 leading-normal">
                            {field.helperText}
                          </p>
                        )}
                      </div>

                      {/* Kolom Isian Sesuai Tipe Input */}
                      <div className="sm:w-5/12">
                        {/* 1. Tipe Input Radio / Choice Buttons */}
                        {field.type === "radio" && field.options && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {field.options.map((opt, optIdx) => {
                              const isSelected = isOptionSelected(currentVal, opt.value);
                              return (
                                <button
                                  key={optIdx}
                                  type="button"
                                  disabled={isFieldDisabled}
                                  onClick={() => !isFieldDisabled && handleValueChange(field.key, opt.value, field)}
                                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold font-sans transition-all border ${isSelected
                                    ? opt.value === 1 || opt.value === "Ya" || opt.value === "Lengkap" || opt.value === "Setiap Hari"
                                      ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                      : "bg-gray-800 text-white border-gray-800 shadow-xs"
                                    : isFieldDisabled
                                      ? "bg-gray-50 text-gray-400 border-gray-200 opacity-60 cursor-not-allowed"
                                      : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100 hover:border-gray-300"
                                    }`}
                                >
                                  {opt.label}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* 2. Tipe Input Dropdown Select */}
                        {field.type === "select" && field.options && (
                          isFieldDisabled ? (
                            <div className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-medium text-gray-900 min-h-[32px] flex items-center font-sans">
                              {field.options.find((opt) => String(opt.value) === String(currentVal))?.label ||
                                (currentVal !== null && currentVal !== undefined && currentVal !== ""
                                  ? String(currentVal)
                                  : "-")}
                            </div>
                          ) : (
                            <select
                              id={`field-${field.key}`}
                              value={currentVal === null || currentVal === undefined ? "" : String(currentVal)}
                              onChange={(e) => handleValueChange(field.key, e.target.value, field)}
                              className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-800 shadow-xs focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 leading-normal font-sans"
                            >
                              <option value="">-- Pilih Opsi --</option>
                              {field.options.map((opt, optIdx) => (
                                <option key={optIdx} value={String(opt.value)}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          )
                        )}

                        {/* 3. Tipe Input Number */}
                        {field.type === "number" && (
                          <div className="relative flex items-center">
                            <Input
                              id={`field-${field.key}`}
                              type={isFieldDisabled ? "text" : "number"}
                              disabled={isFieldDisabled}
                              readOnly={isFieldDisabled}
                              step={field.step || "any"}
                              value={
                                currentVal === null || currentVal === undefined || currentVal === ""
                                  ? isFieldDisabled ? "-" : ""
                                  : String(currentVal)
                              }
                              onChange={(e) => {
                                if (isFieldDisabled) return;
                                const v = e.target.value;
                                handleValueChange(
                                  field.key,
                                  v === "" ? null : Number(v),
                                  field
                                );
                              }}
                              className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""} ${field.suffix ? "pr-12" : ""}`}
                              placeholder={field.placeholder || "0"}
                            />
                            {field.suffix && (
                              <span className="absolute right-2.5 text-xs font-medium text-gray-400 pointer-events-none font-sans">
                                {field.suffix}
                              </span>
                            )}
                          </div>
                        )}

                        {/* 4. Tipe Input Date */}
                        {field.type === "date" && (
                          <Input
                            id={`field-${field.key}`}
                            type={readOnly ? "text" : "date"}
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              readOnly
                                ? currentVal ? formatToDMY(String(currentVal)) : "-"
                                : formatDateForDateInput(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed opacity-90" : ""}`}
                          />
                        )}

                        {/* 5. Tipe Input Textarea */}
                        {field.type === "textarea" && (
                          <Textarea
                            id={`field-${field.key}`}
                            rows={2}
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              currentVal === null || currentVal === undefined || currentVal === ""
                                ? isFieldDisabled ? "-" : ""
                                : String(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            placeholder={field.placeholder || "Tuliskan keterangan..."}
                            className={`min-h-[64px] !text-xs md:!text-xs font-sans ${isFieldDisabled ? "resize-none bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : "resize-y"}`}
                          />
                        )}

                        {/* 6. Tipe Input Text Biasa */}
                        {field.type === "text" && (
                          <Input
                            id={`field-${field.key}`}
                            type="text"
                            disabled={isFieldDisabled}
                            readOnly={isFieldDisabled}
                            value={
                              currentVal === null || currentVal === undefined || currentVal === ""
                                ? isFieldDisabled ? "-" : ""
                                : String(currentVal)
                            }
                            onChange={(e) => {
                              if (isFieldDisabled) return;
                              handleValueChange(field.key, e.target.value, field);
                            }}
                            placeholder={field.placeholder}
                            className={`h-8 !text-xs md:!text-xs font-sans ${isFieldDisabled ? "bg-gray-50 text-gray-900 border-gray-200 cursor-not-allowed" : ""}`}
                          />
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
