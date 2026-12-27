export const queueCategories = ["KLUSTER_2", "KLUSTER_3"] as const;

export type QueueCategory = (typeof queueCategories)[number];

export const publicDisplayScopes = [
  "KLUSTER_2",
  "KLUSTER_3",
  "KLUSTER_2_AND_3"
] as const;

export type PublicDisplayScope = (typeof publicDisplayScopes)[number];

export type QueueStatus =
  | "MENUNGGU"
  | "DIPANGGIL"
  | "SEDANG_DIPERIKSA"
  | "SELESAI"
  | "DILEWATI";

export type QueueChangeType =
  | "DIBUAT"
  | "DIPANGGIL"
  | "DIPANGGIL_ULANG"
  | "STATUS_BERUBAH"
  | "SELESAI"
  | "DILEWATI"
  | "RESET_HARIAN";

export type PublicDisplayConnectionState =
  | "Disconnected"
  | "Pairing"
  | "Connected"
  | "Reconnecting"
  | "Expired"
  | "Unpaired";

export interface QueueCategorySnapshot {
  activeQueueNumber: number | null;
  /** ID antrean aktif (DIPANGGIL / SEDANG_DIPERIKSA) di kluster ini. null jika tidak ada. */
  activeQueueId?: string | null;
  category: QueueCategory;
  formattedActiveQueueNumber?: string | null;
  totalQueue: number;
  waitingQueue: number;
  status?: QueueStatus | string | null;
}

/**
 * Full current-state reconciliation payload. `version` is a decimal string
 * so it preserves PostgreSQL BigInt values over JSON without precision loss.
 */
export interface QueueSynchronizationSnapshot {
  categories: QueueCategorySnapshot[];
  generatedAt: string;
  version: string;
  latestCall?: QueueCallSignal | null;
  recentCalls?: QueueCallSignal[];
  isAudioMasterEnabled?: boolean;
  isTvAudioEnabled?: boolean;
}

/**
 * A read-only signal for client-side call playback. It is derived from the
 * committed queue event stream; client playback never acknowledges or changes
 * this event.
 */
export interface QueueCallSignal {
  category: QueueCategory;
  queueNumber: number;
  version: string;
}

export interface QueueOperationalStatCards {
  antreanTerakhirDialokasikan: {
    nomorAntrean: string | null;
    kluster2: string | null;
    kluster3: string | null;
  };
  totalPendaftaranHariIni: {
    total: number;
    kluster2: number;
    kluster3: number;
  };
  sisaAntrean: {
    total: number;
    kluster2: number;
    kluster3: number;
  };
  antreanSelesai: {
    total: number;
    kluster2: number;
    kluster3: number;
  };
}

export interface QueueTrendPoint {
  label: string;
  total: number;
  k2Total: number;
  k3Total: number;
  sasaranK2: Record<string, number>;
  sasaranK3: Record<string, number>;
}

export interface QueueTrendData {
  hourlyToday: QueueTrendPoint[];
  dailyLast7Days: QueueTrendPoint[];
  monthlyThisYear: QueueTrendPoint[];
}

export interface KlusterDuaStatCards {
  totalAntrean: number;
  sisaAntrean: number;
  wajibDirujuk: number;
  skriningTbcPositif: number;
}

export interface KlusterTigaStatCards {
  totalAntrean: number;
  sisaAntrean: number;
  wajibDirujuk: number;
  skriningTbcPositif: number;
}

export interface KlusterQueueStatusDistribution {
  menunggu: number;
  dipanggilAtauDiperiksa: number;
  selesai: number;
  dilewati: number;
}

export interface KlusterQueueServiceTimes {
  rataRataTungguMenit: number | null;
  jumlahSampelTunggu: number;
  rataRataDurasiSkriningMenit: number | null;
  jumlahSampelDurasi: number;
}

export interface KlusterActiveSessionInfo {
  queueId: string;
  nomorAntrean: string;
  namaWarga: string;
  sasaranIndividu: string;
  status: "DIPANGGIL" | "SEDANG_DIPERIKSA";
  waktuDipanggil: string | null;
}

export interface KlusterWaitingPreview {
  queueId: string;
  nomorAntrean: string;
  namaWarga: string;
  sasaranIndividu: string;
  waktuDaftar: string | null;
}

export type KlusterFollowUpSource = "MANUAL" | "OTOMATIS" | "KEDUANYA";

export interface KlusterFollowUpItem {
  wargaId: number;
  nomorAntrean: string;
  namaWarga: string;
  sasaranIndividu: string;
  rujukManual: boolean;
  rujukOtomatis: boolean;
  tbcPositif: boolean;
  sumberRujukan: KlusterFollowUpSource | null;
  formTerkait: string[];
}

export interface KlusterRwSummaryItem {
  rw: string;
  total: number;
}

export interface KlusterOperationalSummary {
  sesiAktif: KlusterActiveSessionInfo | null;
  pratinjauMenunggu: KlusterWaitingPreview | null;
  distribusiStatus: KlusterQueueStatusDistribution;
  waktuLayanan: KlusterQueueServiceTimes;
  daftarTindakLanjut: KlusterFollowUpItem[];
  totalTindakLanjut: number;
  totalRujukManual: number;
  totalRujukOtomatis: number;
  totalTbcPositif: number;
  sebaranRwHariIni: KlusterRwSummaryItem[];
}

export interface KlusterDuaInsights {
  risikoGiziKia: {
    ibuHamilKek: number;
    ibuHamilKurvaBbTidakSesuai: number;
    ibuHamilKurvaTdTidakSesuai: number;
    balitaBbUsiaBermasalah: number;
    balitaBbPbTbBermasalah: number;
    anakRemajaAnemia: number;
    anakRemajaImtTidakNormal: number;
  };
  cakupanLayanan: {
    bayiBalitaAprasDiperiksa: number;
    imunisasi: number;
    vitaminA: number;
    obatCacing: number;
    mtPanganLokal: number;
    asiEksklusif: number;
    ibuHamilDiperiksa: number;
    bumilDapatTtd: number;
    bumilKonsumsiTtdSetiapHari: number;
    bumilDapatPmt: number;
    bumilKonsumsiPmtSetiapHari: number;
    ibuNifasMenyusuiDiperiksa: number;
    kbPascaPersalinan: number;
  };
  pengingatKesehatanJiwa: {
    totalEligibleHadir: number;
    sudahSkriningTahunIni: number;
    belumSkriningTahunIni: number;
  };
}

export interface KlusterTigaInsights {
  cakupanForm: {
    totalWargaHadir: number;
    totalDewasaEligibleHadir: number;
    totalLansiaEligibleHadir: number;
    dewasaLansiaTerisi: number;
    kesehatanJiwaTerisi: number;
    skilasTerisi: number;
    aksTerisi: number;
  };
  faktorRisikoPtm: {
    tekananDarahTinggi: number;
    gulaDarahTinggi: number;
    imtTidakNormal: number;
    imtObesitas: number;
    skorPumaLebihDari6: number;
  };
  fungsiLansia: {
    aksTotal: number;
    aksMandiri: number;
    aksRingan: number;
    aksSedang: number;
    aksBerat: number;
    aksTotalKetergantungan: number;
    aksWajibRujuk: number;
    skilasTotal: number;
    skilasAdaRisiko: number;
    skilasLilaKurang21: number;
    skilasGangguanDengar: number;
  };
  kesehatanJiwa: {
    sudahSkriningHariIni: number;
    perluTindakLanjut: number;
    pikiranMengakhiriHidup: number;
  };
}

export interface PublicDisplayAudioStatusSummary {
  connectedCount: number;
  readyCount: number;
  blockedCount: number;
  unknownCount: number;
  checkedAt: string;
}

export interface QueueDashboardSynchronizationSnapshot extends QueueSynchronizationSnapshot {
  latestCall: QueueCallSignal | null;
  statCards?: QueueOperationalStatCards;
  trendAntrean?: QueueTrendData;
  kluster2StatCards?: KlusterDuaStatCards;
  kluster3StatCards?: KlusterTigaStatCards;
  kluster2Operational?: KlusterOperationalSummary;
  kluster3Operational?: KlusterOperationalSummary;
  kluster2Insights?: KlusterDuaInsights;
  kluster3Insights?: KlusterTigaInsights;
  publicDisplayAudioStatus?: PublicDisplayAudioStatusSummary;
}

export interface PublicDisplayPairing {
  displayId: string;
  expiresAt: string | null;
  scope: PublicDisplayScope;
}

export interface CreatedPublicDisplayPairing extends PublicDisplayPairing {
  credential: string;
}

export interface PublicDisplayPairingStatus extends PublicDisplayPairing {
  pairedAt: string | null;
  status: "PAIRING" | "CONNECTED" | "DISCONNECTED" | "EXPIRED";
}
