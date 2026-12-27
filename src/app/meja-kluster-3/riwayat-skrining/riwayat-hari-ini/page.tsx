import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const revalidate = 0;

/**
 * Redirect aman dari rute lama Riwayat Hari Ini K3 ke Data Riwayat K3 dengan filter periode Hari Ini.
 */
export default function RiwayatHariIniKluster3RedirectPage() {
  redirect("/meja-kluster-3/riwayat-skrining/data-riwayat?periode=HARI_INI");
}
