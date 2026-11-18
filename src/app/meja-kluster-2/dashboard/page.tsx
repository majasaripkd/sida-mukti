import { KlusterDuaDashboardSync } from "@/components/queue/kluster-dua-dashboard-sync";

const notifikasiReferensiAntrean: Record<string, string> = {
  "akses-form-ditolak": "Akses form skrining ditolak untuk meja ini.",
  "antrean-tidak-aktif": "Form skrining hanya dapat dibuka untuk antrean berstatus Dipanggil atau Sedang Diperiksa.",
  "referensi-tidak-valid": "Referensi antrean tidak valid atau tidak ditemukan untuk meja ini.",
  "referensi-tidak-tersedia": "Silahkan pilih warga melalui tombol Panggil Warga di Dashboard.",
};

export default async function MejaKluster2DashboardPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ notifikasi?: string | string[] }> }>) {
  const { notifikasi } = await searchParams;
  const pesanNotifikasi =
    typeof notifikasi === "string" ? notifikasiReferensiAntrean[notifikasi] : undefined;

  return <KlusterDuaDashboardSync pesanNotifikasi={pesanNotifikasi} />;
}