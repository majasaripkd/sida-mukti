import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Rute induk Riwayat Pendaftaran otomatis diarahkan ke submenu default "Antrean Hari Ini".
 */
export default function RiwayatPendaftaranPage() {
  redirect("/meja-pendaftaran/riwayat-pendaftaran/antrean-hari-ini");
}
