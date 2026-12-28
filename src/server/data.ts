import "server-only";

import prisma from "@/lib/prisma";

/**
 * Returns only the credential fields needed by the Auth.js credentials
 * provider. Callers must validate the email before invoking this query.
 */
export async function findModuleAccountByEmail(email: string) {
  return prisma.akun_modul.findUnique({
    where: { email_modul: email },
    select: {
      nama_modul: true,
      email_modul: true,
      password: true
    }
  });
}

export {
  getBidanDashboardSnapshot,
  hitungStatistikDashboardBidan,
  type BidanDashboardSnapshot,
  type BidanDashboardStatistik,
  type InputStatistikDashboardBidan,
} from "@/server/bidan-dashboard";

export {
  getNamaBidanAktif,
  getJadwalPosyanduRwById,
  resolveCanonicalPdfFilenameForJadwalId,
} from "@/server/pdf";

export {
  getWargaById,
  getWargaByExactName,
  listWarga,
  listWargaPaginated,
  getJumlahSasaranIndividu,
  checkNikUniqueness,
  validasiKeunikanNikBatch,
  parseAndValidateImportExcel,
  executeImportWarga,
  invalidateSasaranCache,
  type WargaWithDerived,
  type ListWargaFilter,
  type PaginatedWargaResult,
  type JumlahSasaranIndividu,
  type FilterJumlahSasaran,
  type HasilJumlahSasaranIndividu,
} from "@/server/warga";

export {
  createKader,
  getKaderById,
  listKader,
  updateKader,
  updateStatusKeaktifanKader,
  softDeleteKader,
  deleteKader,
  checkNikKaderUniqueness,
  saveUploadedFotoKader,
  getActiveKaderOrganogram,
  type KaderWithDerived,
  type ListKaderFilter,
  type KaderOrganogramItem,
} from "@/server/kader";

export {
  getFormasiAktif,
  getFormasiAcuanTerakhir,
  isHariIniJakarta,
  getArsipFormasi,
  getArsipFormasiGrouped,
  getPilihanKaderPengganti,
  hitungRekomendasiRolling,
  eksekusiRollingTugas,
  simpanRevisiRolling,
  type PenugasanKaderItem,
  type RekomendasiRollingItem,
  type HasilRekomendasiRolling,
  type ArsipSumberFilter,
  type ArsipSumberFormasi,
  type ArsipStatusKader,
  type ArsipFormasiQueryParams,
  type ArsipFormasiSlotItem,
  type ArsipFormasiGroup,
  type ArsipFormasiGroupedResult,
} from "@/server/penugasan";

export {
  listAkunModul,
  ubahSandi,
  type UbahSandiResult,
} from "@/server/account";

export {
  getBidanProfile,
  type BidanWithDerived,
} from "@/server/bidan-profile";

export {
  getLogAktivitasPaginated,
  recordLogAktivitas,
  cleanupLogAktivitas,
  type LogAktivitasItem,
  type GetLogAktivitasFilter,
  type PaginatedLogResult,
  type KategoriFilterOption,
} from "@/server/log-aktivitas";

export {
  getRegistrationQueues,
  getRegistrationArchiveQueues,
  getDeskQueues,
  getQueueTrendData,
  getQueueSynchronizationSnapshot,
  getQueueDashboardSynchronizationSnapshot,
  getStatusAntreanTerkini,
  allocateQueueReceipt,
  confirmQueueReceipt,
  type QueueReceiptAllocation,
  type ConfirmedQueueRegistration,
  type QueueDeskEntry,
} from "@/server/queue";

export {
  panggilUlangAntrean,
  type PanggilUlangInput,
} from "@/server/pendaftaran";

export {
  getStrukturOrganisasiList,
  getStrukturOrganisasiGrouped,
  saveStrukturOrganisasiBatch,
  createStrukturAnggota,
  updateStrukturAnggota,
  deleteStrukturAnggota,
  type StrukturOrganisasiItem,
  type KelompokOrganisasiGroup,
} from "@/server/struktur-organisasi";

