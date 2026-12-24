/**
 * Domain Skrining & Dropdown (Berdasarkan Spesifikasi 03.md Section 8, 9, 10)
 *
 * Modul ini menjadi single source of truth untuk terminologi UI, hierarki entitas,
 * dan context scope dari dropdown Skrining K2/K3.
 *
 * ─── §6.1 TERMINOLOGI GUARD ───────────────────────────────────────────────────
 * Istilah-istilah berikut TIDAK BOLEH diperlakukan sebagai sinonim satu sama lain:
 *
 *   - KategoriPelayananSkrining ('K2' | 'K3')
 *       Hanya digunakan sebagai Kategori Pelayanan Skrining.
 *
 *   - StatusUsia ('Bayi' | 'Balita' | 'Apras' | 'Anak' | 'Remaja' | 'Dewasa' | 'Lansia')
 *       Hanya digunakan sebagai Status Usia dan Sasaran Individu berbasis usia.
 *
 *   - StatusMedis ('Ibu Hamil' | 'Ibu Nifas' | 'Ibu Menyusui')
 *       Digunakan sebagai Status Medis dan Sasaran Individu berbasis status medis.
 *
 *   - SasaranGabungan ('Bayi/Balita/Apras' | 'Anak/Remaja' | 'Ibu Nifas/Menyusui' | 'Dewasa/Lansia')
 *       Nama pengelompokan beberapa Sasaran Individu dalam satu Jenis Form Skrining.
 *       BUKAN nilai sasaran_individu.
 *
 *   - JenisFormSkrining ('Form Ibu Hamil' | 'Form Kesehatan Jiwa' | dst.)
 *       Nama form skrining yang dapat dipanggil sistem.
 *       BUKAN K2/K3, BUKAN Status Usia, BUKAN Status Medis.
 * ─────────────────────────────────────────────────────────────────────────────
 */

import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";

// -----------------------------------------------------------------------------
// 1. ENTITAS UTAMA (Section 8.1 & 8.2)
// -----------------------------------------------------------------------------

export type KategoriPelayananSkrining = 'K2' | 'K3';

export type SasaranIndividu =
  | 'Bayi'
  | 'Balita'
  | 'Apras'
  | 'Anak'
  | 'Remaja'
  | 'Dewasa'
  | 'Lansia'
  | 'Ibu Hamil'
  | 'Ibu Nifas'
  | 'Ibu Menyusui';

export const ALL_SASARAN_K2: readonly SasaranIndividu[] = [
  'Bayi',
  'Balita',
  'Apras',
  'Anak',
  'Remaja',
  'Ibu Hamil',
  'Ibu Nifas',
  'Ibu Menyusui',
] as const;

export const ALL_SASARAN_K3: readonly SasaranIndividu[] = [
  'Dewasa',
  'Lansia',
] as const;

// Ibu Hamil merupakan Sasaran Individu tunggal dan bukan Sasaran Gabungan (Section 8.2.3)
export type SasaranGabungan =
  | 'Bayi/Balita/Apras'
  | 'Anak/Remaja'
  | 'Ibu Nifas/Menyusui'
  | 'Dewasa/Lansia';

// Penentuan Jenis Form Skrining berdasarkan mapping & eligibility (Section 8.2.4)
export type JenisFormSkrining =
  | 'Form Bayi/Balita/Apras'
  | 'Form Anak/Remaja'
  | 'Form Ibu Hamil'
  | 'Form Ibu Nifas/Menyusui'
  | 'Form Dewasa/Lansia'
  | 'Form Kesehatan Jiwa'
  | 'Form AKS'
  | 'Form SKILAS';

/**
 * §6.1 — Array nilai Jenis Form Skrining yang valid sebagai `as const` tuple.
 *
 * Digunakan sebagai sumber Zod `.enum()` pada payload validation (§7.1, §7.2, §13).
 * Setiap nilai merepresentasikan Jenis Form Skrining canonical sesuai terminologi §6.1.
 *
 * INVARIANT: Nilai di sini TIDAK BOLEH berisi 'K2' atau 'K3' (§13.4).
 * Jenis Form Skrining adalah terminologi yang berbeda dari Kategori Pelayanan Skrining.
 */
export const JENIS_FORM_SKRINING_VALUES = [
  'Form Bayi/Balita/Apras',
  'Form Anak/Remaja',
  'Form Ibu Hamil',
  'Form Ibu Nifas/Menyusui',
  'Form Dewasa/Lansia',
  'Form Kesehatan Jiwa',
  'Form AKS',
  'Form SKILAS',
] as const satisfies readonly JenisFormSkrining[];

// -----------------------------------------------------------------------------
// 2. MAPPING HIERARKI DATA (Section 8.2)
// -----------------------------------------------------------------------------

/**
 * Mapping Sasaran Gabungan ke kumpulan Sasaran Individu.
 * Ketika pengguna memilih Sasaran Gabungan pada dropdown UI, sistem wajib
 * merender seluruh Sasaran Individu yang terkait dengan pengelompokan tersebut.
 * (Section 9.2)
 */
export const MAPPING_SASARAN_GABUNGAN: Record<SasaranGabungan, SasaranIndividu[]> = {
  'Bayi/Balita/Apras': ['Bayi', 'Balita', 'Apras'],
  'Anak/Remaja': ['Anak', 'Remaja'],
  'Ibu Nifas/Menyusui': ['Ibu Nifas', 'Ibu Menyusui'],
  'Dewasa/Lansia': ['Dewasa', 'Lansia'],
};

/**
 * Mendapatkan daftar Sasaran Individu berdasarkan pilihan pada Dropdown.
 * Jika pengguna memilih Sasaran Gabungan, mengembalikan semua anggota gabungan.
 * Jika pengguna memilih Sasaran Individu (misal: 'Bayi' atau 'Ibu Hamil'),
 * sistem hanya boleh menampilkan/menetapkan satu Sasaran Individu spesifik tersebut.
 * (Section 9.2 & 9.3)
 */
export function resolveSasaranIndividu(
  opsi: SasaranGabungan | SasaranIndividu
): SasaranIndividu[] {
  if (opsi in MAPPING_SASARAN_GABUNGAN) {
    return MAPPING_SASARAN_GABUNGAN[opsi as SasaranGabungan];
  }
  return [opsi as SasaranIndividu];
}

/**
 * Mapping canonical Sasaran Individu ke Jenis Form Skrining (Section 8.2.4)
 */
export const MAPPING_FORM_SKRINING: Record<SasaranIndividu, JenisFormSkrining> = {
  'Bayi': 'Form Bayi/Balita/Apras',
  'Balita': 'Form Bayi/Balita/Apras',
  'Apras': 'Form Bayi/Balita/Apras',
  'Anak': 'Form Anak/Remaja',
  'Remaja': 'Form Anak/Remaja',
  'Dewasa': 'Form Dewasa/Lansia',
  'Lansia': 'Form Dewasa/Lansia',
  'Ibu Hamil': 'Form Ibu Hamil',
  'Ibu Nifas': 'Form Ibu Nifas/Menyusui',
  'Ibu Menyusui': 'Form Ibu Nifas/Menyusui',
};

// -----------------------------------------------------------------------------
// 3. STANDARISASI TERMINOLOGI FIELD UI DAN TEKNIS (Section 8.3)
// -----------------------------------------------------------------------------

/**
 * Mapping canonical field name database (teknis) ke label UI.
 * Label UI wajib menggunakan istilah yang mudah dipahami, sementara database 
 * tetap menggunakan nama field canonical.
 */
export const MAPPING_LABEL_UI: Record<string, string> = {
  no_hp: 'No. HP',
  nama: 'Nama',
  jenis_kelamin: 'Jenis Kelamin',
  tanggal_lahir: 'Tanggal Lahir',
  status_pernikahan: 'Status Pernikahan',
  nama_pasangan: 'Nama Pasangan',
  rt_rw: 'RT/RW',
};

// -----------------------------------------------------------------------------
// 4. CONTEXT SCOPE DROPDOWN & FILTERING KATEGORI (Section 10)
// -----------------------------------------------------------------------------

// Opsi Kategori Pelayanan Skrining K2 (Section 10.2)
const SASARAN_K2_OPTIONS: Array<SasaranGabungan | SasaranIndividu> = [
  'Ibu Hamil',
  'Bayi/Balita/Apras',
  'Anak/Remaja',
  'Ibu Nifas/Menyusui',
];

const JENIS_FORM_K2_OPTIONS: JenisFormSkrining[] = [
  'Form Ibu Hamil',
  'Form Bayi/Balita/Apras',
  'Form Anak/Remaja',
  'Form Ibu Nifas/Menyusui',
];

// Opsi Kategori Pelayanan Skrining K3 (Section 10.3)
const SASARAN_K3_OPTIONS: Array<SasaranGabungan | SasaranIndividu> = [
  'Dewasa/Lansia',
];

const JENIS_FORM_K3_OPTIONS: JenisFormSkrining[] = [
  'Form Dewasa/Lansia',
  'Form Kesehatan Jiwa', // Invariant: tetap merupakan Form K3 (Section 11.3)
  'Form SKILAS',
  'Form AKS',
];

// Daftar semua opsi Sasaran (Gabungan + Tunggal) yang merepresentasikan opsi dropdown UI
const ALL_SASARAN_OPTIONS: Array<SasaranGabungan | SasaranIndividu> = [
  ...SASARAN_K2_OPTIONS,
  ...SASARAN_K3_OPTIONS,
];

// Daftar semua Jenis Form Skrining
const ALL_JENIS_FORM_OPTIONS: JenisFormSkrining[] = Array.from(new Set([
  ...JENIS_FORM_K2_OPTIONS,
  ...JENIS_FORM_K3_OPTIONS,
]));

/**
 * Mendapatkan opsi dropdown untuk Sasaran (Gabungan/Tunggal) berdasarkan
 * konteks Kategori Pelayanan. (Section 10)
 * 
 * Batasan Dampak (Section 10.4): Filtering hanya mengatur cakupan UI tanpa
 * mengubah identitas/nilai asli, dan dilarang menambahkan kata "K2" / "K3".
 * 
 * @param konteks - 'K2', 'K3', atau undefined (belum ditetapkan)
 */
export function getOpsiDropdownSasaran(
  konteks?: KategoriPelayananSkrining
): Array<SasaranGabungan | SasaranIndividu> {
  if (!konteks) {
    // 10.1 Konteks belum ditetapkan -> tampilkan seluruh daftar
    return ALL_SASARAN_OPTIONS;
  }
  if (konteks === 'K2') {
    // 10.2 Konteks K2 -> tampilkan hanya K2
    return SASARAN_K2_OPTIONS;
  }
  if (konteks === 'K3') {
    // 10.3 Konteks K3 -> tampilkan hanya K3
    return SASARAN_K3_OPTIONS;
  }
  return [];
}

/**
 * Mendapatkan opsi dropdown untuk Jenis Form Skrining berdasarkan
 * konteks Kategori Pelayanan. (Section 10)
 * 
 * @param konteks - 'K2', 'K3', atau undefined (belum ditetapkan)
 */
export function getOpsiDropdownJenisForm(
  konteks?: KategoriPelayananSkrining
): JenisFormSkrining[] {
  if (!konteks) {
    // 10.1 Konteks belum ditetapkan
    return ALL_JENIS_FORM_OPTIONS;
  }
  if (konteks === 'K2') {
    // 10.2 Konteks K2 (memasukkan Form Kesehatan Jiwa sbg shared component)
    return JENIS_FORM_K2_OPTIONS;
  }
  if (konteks === 'K3') {
    // 10.3 Konteks K3
    return JENIS_FORM_K3_OPTIONS;
  }
  return [];
}

// -----------------------------------------------------------------------------
// 5. EXCEPTION - FORM KESEHATAN JIWA SEBAGAI SHARED COMPONENT K2 (Section 11)
// -----------------------------------------------------------------------------

/**
 * Memvalidasi apakah Sasaran Individu dapat menggunakan Form Kesehatan Jiwa 
 * dari konteks K2.
 * 
 * Syarat (Section 11.2):
 * - Status Medis/Kondisi Eligibility: Ibu Hamil, Ibu Nifas, atau Ibu Menyusui (sesuai aturan sistem)
 * - Ketentuan usia: >= 18 tahun (usia dalam tahun penuh)
 * - Ketentuan frekuensi pengisian: diverifikasi (biasanya lewat data backend)
 * 
 * Invariant (Section 11.3): Penggunaan dari K2 tidak mengubah klasifikasinya sebagai Form K3.
 * 
 * @param sasaran - Sasaran Individu saat ini
 * @param usiaTahun - Usia dalam tahun penuh
 * @param frekuensiPengisianEligible - Apakah secara frekuensi (berdasarkan backend) masih eligible
 */
export function isEligibleSharedFormKesehatanJiwa(
  sasaran: SasaranIndividu,
  usiaTahun: number,
  frekuensiPengisianEligible: boolean,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): boolean {
  // Dependency UI thd Backend (Section 12.1 & 12.2):
  // Aturan UI tidak boleh menggantikan logika backend. Data, validasi, persistence 
  // mengikuti backend. 'frekuensiPengisianEligible' harus bersumber dari backend.
  const isSasaranRelevan = 
    sasaran === 'Ibu Hamil' || 
    sasaran === 'Ibu Nifas' || 
    sasaran === 'Ibu Menyusui';

  const ambang = getAmbangUsia(aturan);
  if (isSasaranRelevan && usiaTahun >= ambang.dewasaMinTahun && frekuensiPengisianEligible) {
    return true;
  }

  return false;
}

// -----------------------------------------------------------------------------
// 6. HIERARKI DAN ELIGIBILITY KATEGORI PELAYANAN (04.md §1–§4)
// -----------------------------------------------------------------------------

/** Status usia merupakan Sasaran Individu berbasis usia. */
export type StatusUsia =
  | 'Bayi'
  | 'Balita'
  | 'Apras'
  | 'Anak'
  | 'Remaja'
  | 'Dewasa'
  | 'Lansia';

/** Status medis merupakan Sasaran Individu berbasis status medis. */
export type StatusMedis = 'Ibu Hamil' | 'Ibu Nifas' | 'Ibu Menyusui';

export function isStatusMedis(value: unknown): value is StatusMedis {
  return value === 'Ibu Hamil' || value === 'Ibu Nifas' || value === 'Ibu Menyusui';
}

/** Form selalu memiliki satu kategori pemilik, termasuk Form Kesehatan Jiwa. */
export const KATEGORI_FORM_SKRINING: Readonly<
  Record<JenisFormSkrining, KategoriPelayananSkrining>
> = {
  'Form Bayi/Balita/Apras': 'K2',
  'Form Anak/Remaja': 'K2',
  'Form Ibu Hamil': 'K2',
  'Form Ibu Nifas/Menyusui': 'K2',
  'Form Dewasa/Lansia': 'K3',
  'Form Kesehatan Jiwa': 'K3',
  'Form SKILAS': 'K3',
  'Form AKS': 'K3',
};

/** Jenis Form Skrining yang berada di bawah masing-masing kategori. */
export const FORM_PER_KATEGORI: Readonly<
  Record<KategoriPelayananSkrining, readonly JenisFormSkrining[]>
> = {
  K2: [
    'Form Bayi/Balita/Apras',
    'Form Anak/Remaja',
    'Form Ibu Hamil',
    'Form Ibu Nifas/Menyusui',
  ],
  K3: [
    'Form Dewasa/Lansia',
    'Form Kesehatan Jiwa',
    'Form SKILAS',
    'Form AKS',
  ],
};

/** Kategori pelayanan utama warga berdasarkan Sasaran Individu efektif. */
export const KATEGORI_UTAMA_PER_SASARAN: Readonly<
  Record<SasaranIndividu, KategoriPelayananSkrining>
> = {
  'Bayi': 'K2',
  'Balita': 'K2',
  'Apras': 'K2',
  'Anak': 'K2',
  'Remaja': 'K2',
  'Ibu Hamil': 'K2',
  'Ibu Nifas': 'K2',
  'Ibu Menyusui': 'K2',
  'Dewasa': 'K3',
  'Lansia': 'K3',
};

export function getKategoriPelayananUtama(
  sasaranIndividu: SasaranIndividu,
): KategoriPelayananSkrining {
  return KATEGORI_UTAMA_PER_SASARAN[sasaranIndividu];
}

/**
 * Pilihan status medis sah untuk perempuan berusia antara `statusMedisMinTahun` (default 10)
 * hingga `statusMedisMaxTahun` (default 59, mengikuti batas bawah Lansia).
 * Frontend menggunakan hasil ini untuk disable, sedangkan backend
 * memvalidasi ulang menggunakan usia hasil kalkulasi server.
 */
export function canUseStatusMedis(
  jenisKelamin: string,
  usia: number,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): boolean {
  const ambang = getAmbangUsia(aturan);
  return (
    jenisKelamin === 'Perempuan' &&
    usia >= ambang.statusMedisMinTahun &&
    usia <= ambang.statusMedisMaxTahun
  );
}

export interface KonteksEligibilitySkrining {
  /** Derived dari tanggal_lahir di backend, bukan sumber dari frontend. */
  usia: number;
  jenis_kelamin: string;
  status_usia: StatusUsia;
  /** Sasaran Individu efektif setelah override Status Medis yang valid. */
  sasaran_individu: SasaranIndividu;
  status_medis: StatusMedis | null;
}

export interface FormEligible {
  kategori_pelayanan: KategoriPelayananSkrining;
  jenis_form: JenisFormSkrining;
}

function includeForm(forms: FormEligible[], jenisForm: JenisFormSkrining): void {
  if (forms.some((form) => form.jenis_form === jenisForm)) {
    return;
  }

  forms.push({
    kategori_pelayanan: KATEGORI_FORM_SKRINING[jenisForm],
    jenis_form: jenisForm,
  });
}

/**
 * Menentukan seluruh form yang eligible menurut 04.md §4.
 * Nilai status_medis hanya dihormati jika masih valid untuk jenis kelamin dan
 * batas umur, sehingga nilai persistence yang telah stale tidak dapat membuka
 * akses Form Ibu Hamil/Nifas/Menyusui bagi warga laki-laki atau usia 60+.
 */
export function getFormEligible(
  context: KonteksEligibilitySkrining,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): FormEligible[] {
  const forms: FormEligible[] = [];
  const ambang = getAmbangUsia(aturan);
  const statusMedisValid =
    context.status_medis !== null &&
    canUseStatusMedis(context.jenis_kelamin, context.usia, aturan);

  if (statusMedisValid) {
    includeForm(forms, MAPPING_FORM_SKRINING[context.status_medis!]);
  } else if (context.usia < ambang.dewasaMinTahun) {
    if (
      context.status_usia === 'Bayi' ||
      context.status_usia === 'Balita' ||
      context.status_usia === 'Apras' ||
      context.status_usia === 'Anak' ||
      context.status_usia === 'Remaja'
    ) {
      includeForm(forms, MAPPING_FORM_SKRINING[context.status_usia]);
    }
  } else if (
    context.sasaran_individu === 'Dewasa' ||
    context.sasaran_individu === 'Lansia'
  ) {
    // Status medis non-NULL tidak dapat membuka Form Dewasa/Lansia.
    includeForm(forms, 'Form Dewasa/Lansia');
  }

  // Form Kesehatan Jiwa milik K3 dan berlaku mulai batas bawah Dewasa aktif,
  // termasuk Sasaran Individu berbasis Status Medis.
  if (context.usia >= ambang.dewasaMinTahun) {
    includeForm(forms, 'Form Kesehatan Jiwa');
  }

  if (context.usia >= ambang.lansiaMinTahun) {
    includeForm(forms, 'Form SKILAS');
    includeForm(forms, 'Form AKS');
  }

  return forms;
}

export type MejaSkrining = 'KLUSTER_2' | 'KLUSTER_3';

/**
 * Resolves the screening forms that a desk may receive from server-derived
 * resident state. Form names supplied by a browser are never an authority.
 */
export function getFormYangDiizinkanUntukMeja(
  meja: MejaSkrining,
  context: KonteksEligibilitySkrining,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): FormEligible[] {
  const ambang = getAmbangUsia(aturan);
  const formsEligible = getFormEligible(context, aturan);

  if (meja === 'KLUSTER_3') {
    return formsEligible.filter((form) => form.kategori_pelayanan === 'K3');
  }

  const kesehatanJiwaSharedDiizinkan =
    context.usia >= ambang.dewasaMinTahun &&
    (context.sasaran_individu === 'Ibu Hamil' ||
      context.sasaran_individu === 'Ibu Nifas' ||
      context.sasaran_individu === 'Ibu Menyusui');

  return formsEligible.filter(
    (form) =>
      form.kategori_pelayanan === 'K2' ||
      (form.jenis_form === 'Form Kesehatan Jiwa' && kesehatanJiwaSharedDiizinkan),
  );
}

export function isEligibleForForm(
  context: KonteksEligibilitySkrining,
  jenisForm: JenisFormSkrining,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): boolean {
  return getFormEligible(context, aturan).some(
    (form) => form.jenis_form === jenisForm,
  );
}
