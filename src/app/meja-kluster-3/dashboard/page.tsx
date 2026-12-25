import { KlusterTigaDashboardSync } from "@/components/queue/kluster-tiga-dashboard-sync";
import type { KodeNotifikasiReferensiAntrean } from "@/server/actions";

const notifikasiReferensiAntrean: Record<KodeNotifikasiReferensiAntrean, string> = {
  "akses-form-ditolak":
    "Akun yang sedang digunakan belum sesuai dengan meja pelayanan ini. Silakan periksa kembali akun login Anda atau masuk menggunakan akun meja yang tepat.",
  "antrean-tidak-aktif":
    "Form skrining belum dapat dibuka karena antrean warga ini belum aktif atau pemeriksaannya sudah selesai. Silakan pilih warga melalui menu Antrean lalu tekan tombol Panggil Warga atau Lanjutkan Skrining.",
  "referensi-tidak-valid":
    "Data antrean yang dipilih tidak ditemukan untuk meja pelayanan hari ini, mungkin karena sudah berganti hari atau berasal dari meja lain. Silakan pilih warga melalui menu Antrean.",
  "referensi-tidak-tersedia":
    "Belum ada antrean warga yang sedang aktif di meja ini. Silakan pilih warga melalui menu Antrean lalu tekan tombol Panggil Warga terlebih dahulu.",
  "sasaran-tidak-memenuhi-syarat":
    "Data warga mengalami perubahan setelah pendaftaran sehingga jenis form skrining tidak lagi sesuai di meja ini. Silakan periksa kembali data warga atau arahkan ke meja pelayanan yang sesuai.",
  "gangguan-sementara":
    "Terjadi gangguan koneksi sementara saat memuat form skrining. Silakan tunggu beberapa saat lalu coba buka kembali melalui tombol Lanjutkan Skrining di menu Antrean.",
};

export default async function MejaKluster3DashboardPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ notifikasi?: string | string[] }> }>) {
  const { notifikasi } = await searchParams;
  const pesanNotifikasi =
    typeof notifikasi === "string" &&
    Object.prototype.hasOwnProperty.call(notifikasiReferensiAntrean, notifikasi)
      ? notifikasiReferensiAntrean[notifikasi as KodeNotifikasiReferensiAntrean]
      : undefined;

  return <KlusterTigaDashboardSync pesanNotifikasi={pesanNotifikasi} />;
}