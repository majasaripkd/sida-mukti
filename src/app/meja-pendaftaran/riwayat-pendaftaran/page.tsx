import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Riwayat Pendaftaran otomatis diarahkan ke submenu default "Data Pendaftaran".
 */
export default function RiwayatPendaftaranPage() {
  redirect("/meja-pendaftaran/riwayat-pendaftaran/data-pendaftaran");
}
