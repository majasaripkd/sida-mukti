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

export interface QueueDashboardSynchronizationSnapshot extends QueueSynchronizationSnapshot {
  latestCall: QueueCallSignal | null;
  statCards?: QueueOperationalStatCards;
  trendAntrean?: QueueTrendData;
  kluster2StatCards?: KlusterDuaStatCards;
  kluster3StatCards?: KlusterTigaStatCards;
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
