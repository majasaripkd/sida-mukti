import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Riwayat Hari Ini K2 ke Data Riwayat K2 dengan filter periode Hari Ini.
 */
export default function RiwayatHariIniKluster2RedirectPage() {
  redirect("/meja-kluster-2/riwayat-skrining/data-riwayat?periode=HARI_INI");
}
